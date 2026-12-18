import type { Hono } from "hono";
import type { LoadKey, Task, TaskLoadEvent } from "../../shared/model.ts";
import type { Source } from "../config.ts";
import { readQueueInput } from "../line/queue.ts";
import type { IssueRef, OnProgress, ReadSource } from "../source/types.ts";
import { SEED_CACHE_AT, queueReader, seedCacheNumber, toTask, type LineContext } from "./read.ts";

// 一項失敗或找不到之後丟這個，讓其他項停手。事件已經送出，不再有第二個。
const STOP = Symbol("stop");

type TaskLoadKey = Extract<LoadKey, "tasks" | "pulls" | "specs" | "timeline">;
const FAIL_KEYS: readonly TaskLoadKey[] = ["tasks", "pulls", "specs", "timeline"];

// 預覽用的慢速上限。見 specs/task-load-progress/design.md 6.2。
export const SEED_TASK_SLOW_MAX_MS = 5000;
export const SIM_TASK_FAIL = "預覽模擬的讀取失敗";

// 只認純整數，夾在 0 到上限。其他值當作沒有。
export function seedSlowMs(raw: string | undefined): number {
  if (raw === undefined || !/^-?\d+$/.test(raw)) return 0;
  return Math.min(SEED_TASK_SLOW_MAX_MS, Math.max(0, Number(raw)));
}

function seedFailKey(raw: string | undefined): TaskLoadKey | undefined {
  return FAIL_KEYS.find((k) => k === raw);
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// 開一筆任務頁時的讀取。一行一個 TaskLoadEvent。格式同 /api/load。
export function registerTaskLoadRoutes(
  app: Hono,
  opts: { reader: ReadSource | undefined; line: LineContext | undefined; source?: Source },
): void {
  app.get("/api/tasks/:number/load", (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("任務編號不合法", 400);
    const { reader, line } = opts;
    if (!reader || !line) return c.text("找不到", 404);
    const number = Number(c.req.param("number"));

    // 預覽造慢與失敗的開關。只有 seed 模式才讀，github 模式連看都不看。
    const seed = opts.source === "seed";
    const slowMs = seed ? seedSlowMs(c.req.query("seed-task-slow")) : 0;
    const failKey = seed ? seedFailKey(c.req.query("seed-task-fail")) : undefined;
    const seedCache = seedCacheNumber(opts.source, c.req.query("seed-cache"));
    const queueSource = queueReader(reader, opts.source, c.req.query("seed-fail"));

    const enc = new TextEncoder();
    let stopped = false;
    let controller: ReadableStreamDefaultController<Uint8Array>;

    const emit = (e: TaskLoadEvent): void => {
      if (!stopped) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    };

    // 一項。讀回來才送 done；丟例外就送 fail、其他項停手。
    async function stage<T>(key: TaskLoadKey, read: () => Promise<T>, total: (r: T) => number | null): Promise<T> {
      emit({ type: "run", key });
      let result: T;
      try {
        if (slowMs > 0) await sleep(slowMs);
        if (failKey === key) throw new Error(SIM_TASK_FAIL);
        result = await read();
      } catch (e) {
        if (e !== STOP && !stopped) emit({ type: "fail", key, reason: message(e) });
        stopped = true;
        throw STOP;
      }
      if (stopped) throw STOP;
      emit({ type: "done", key, total: total(result) });
      return result;
    }

    // pulls、specs 的進度。慢速情境下改送自己的幾段，讓進度條分好幾段；平常照讀取來源回報。
    async function withCount<T>(key: TaskLoadKey, read: (p: OnProgress | undefined) => Promise<T>): Promise<T> {
      if (slowMs <= 0) return read((done, total) => emit({ type: "count", key, done, total }));
      emit({ type: "count", key, done: 0, total: 2 });
      await sleep(slowMs);
      emit({ type: "count", key, done: 1, total: 2 });
      const r = await read(undefined);
      emit({ type: "count", key, done: 2, total: 2 });
      return r;
    }

    async function run(): Promise<void> {
      const tasksP = stage(
        "tasks",
        async () => {
          const all = await reader!.listTasks();
          const found = all.find((i) => i.number === number);
          if (!found) {
            // 找不到不是失敗：送 not-found，其餘項停手。
            emit({ type: "not-found" });
            stopped = true;
            throw STOP;
          }
          return { all, found };
        },
        (r) => r.all.length,
      );
      const pullsP = stage("pulls", () => withCount("pulls", (p) => reader!.listPulls(p)), (r) => r.length);
      const specsP = stage("specs", () => withCount("specs", (p) => reader!.listSpecFiles(p)), (r) => r.length);
      // 先接起來，免得早失敗的那一項在等別項時變成沒處理的 rejection。
      for (const p of [tasksP, pullsP, specsP]) p.catch(() => {});

      const [{ found }, pulls, specs] = await Promise.all([tasksP, pullsP, specsP]);
      const issue: IssueRef = found;

      // 三項都完成才開始。合併佇列算在這一項裡。
      const tl = await stage(
        "timeline",
        async () => {
          emit({ type: "count", key: "timeline", done: 0, total: 1 });
          const timeline = await reader!.getTimeline(number);
          const queue = await readQueueInput(queueSource, [issue], pulls);
          emit({ type: "count", key: "timeline", done: 1, total: 1 });
          return { timeline, queue };
        },
        () => 1,
      );

      let task: Task;
      try {
        task = toTask(issue, tl.timeline, pulls, specs, line!, line!.traces(), tl.queue);
        if (number === seedCache) task = { ...task, cached_at: SEED_CACHE_AT };
      } catch (e) {
        emit({ type: "fail", key: "timeline", reason: message(e) });
        return;
      }
      emit({ type: "task", task });
    }

    const stream = new ReadableStream<Uint8Array>({
      start(ctl) {
        controller = ctl;
        run()
          .catch((e: unknown) => {
            if (e !== STOP) emit({ type: "fail", key: "timeline", reason: message(e) });
          })
          .finally(() => {
            stopped = true;
            try {
              ctl.close();
            } catch {
              // 對方已經取消
            }
          });
      },
      cancel() {
        stopped = true;
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  });
}
