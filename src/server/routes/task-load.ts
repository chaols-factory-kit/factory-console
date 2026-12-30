import type { Hono } from "hono";
import type {
  LoadKey,
  Task,
  TaskLoadEvent,
  TaskNeighbor,
  TaskRawRelations,
  TaskRelationsRead,
} from "../../shared/model.ts";
import type { Source } from "../config.ts";
import { matchPulls } from "../line/pull.ts";
import { readQueueInput } from "../line/queue.ts";
import { withSeedRevealed } from "../poll/overlay.ts";
import type { OnProgress, PullInfo, ReadSource } from "../source/types.ts";
import { SEED_CACHE_AT, lineFor, queueReader, seedCacheNumber, toTask, type LineContext } from "./read.ts";

// 一項失敗或找不到之後丟這個，讓其他項停手。事件已經送出，不再有第二個。
const STOP = Symbol("stop");

type TaskLoadKey = Extract<LoadKey, "tasks" | "pulls" | "specs" | "timeline" | "relations">;
const FAIL_KEYS: readonly TaskLoadKey[] = ["tasks", "pulls", "specs", "timeline", "relations"];

// 別筆卡片要的編號：父任務、子任務、等的、被等的，去重，不含自己以外的重複。
function relatedNumbers(raw: TaskRawRelations): number[] {
  const all = [...(raw.parent === undefined ? [] : [raw.parent]), ...raw.sub_issues, ...raw.blocked_by, ...raw.blocking];
  return [...new Set(all)];
}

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

export const SEED_QUEUED_MINUTES = 5;

// 預覽 ?seed-action=queued：按下去被擋下之後重讀這一筆，看到它已經在合併佇列裡（specs/merging-line）。
// 這一筆開著的 PR 排第 1 位，排進去是現在減 5 分鐘。只有 seed 模式叫它。佇列沒開或讀不到就照原樣。
function seedQueued(reader: ReadSource, number: number, pulls: PullInfo[], now: string): ReadSource {
  if (typeof reader.getMergeQueue !== "function") return reader;
  const mine = matchPulls(number, pulls).filter((p) => p.state === "open").map((p) => p.number);
  const enqueued_at = new Date(Date.parse(now) - SEED_QUEUED_MINUTES * 60_000).toISOString();
  return {
    ...reader,
    async getMergeQueue() {
      const state = await reader.getMergeQueue();
      if (state.status !== "ok") return state;
      const others = state.entries.filter((e) => !mine.includes(e.pull));
      return { ...state, entries: [...others, ...mine.map((pull) => ({ pull, position: 1, state: "QUEUED", enqueued_at }))] };
    },
  };
}

// 開一筆任務頁時的讀取。一行一個 TaskLoadEvent。格式同 /api/load。
export function registerTaskLoadRoutes(
  app: Hono,
  opts: { reader: ReadSource | undefined; line: LineContext | undefined; source?: Source; now?: () => string },
): void {
  app.get("/api/tasks/:number/load", (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("任務編號不合法", 400);
    const { line } = opts;
    if (!opts.reader || !line) return c.text("找不到", 404);
    const number = Number(c.req.param("number"));

    // 預覽造慢與失敗的開關。只有 seed 模式才讀，github 模式連看都不看。
    const seed = opts.source === "seed";
    // 預覽：重讀放出來的藏著的任務，單筆也要讀得到。
    const reader = seed ? withSeedRevealed(opts.reader) : opts.reader;
    const slowMs = seed ? seedSlowMs(c.req.query("seed-task-slow")) : 0;
    const failKey = seed ? seedFailKey(c.req.query("seed-task-fail")) : undefined;
    const seedCache = seedCacheNumber(opts.source, c.req.query("seed-cache"));
    const queueSource = queueReader(reader, opts.source, c.req.query("seed-fail"));
    const queuedNow = seed && c.req.query("seed-action") === "queued";

    // 時間線或關係讀線上失敗、退回快取時，記下較早的那個時間（ISO）。
    let staleAt: string | undefined;
    const onStale = (iso: string): void => {
      if (staleAt === undefined || Date.parse(iso) < Date.parse(staleAt)) staleAt = iso;
    };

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

    // 關係項。失敗只送這一項的 fail，其餘照常，task 事件的關係標成失敗。
    async function relationsStage(): Promise<TaskRelationsRead> {
      emit({ type: "run", key: "relations" });
      let read: TaskRelationsRead;
      try {
        if (slowMs > 0) await sleep(slowMs);
        if (failKey === "relations") throw new Error(SIM_TASK_FAIL);
        const [rel, blocking] = await Promise.all([reader!.getRelations(number, { fresh: true, onStale }), reader!.getBlocking(number)]);
        read = {
          status: "ok",
          raw: {
            ...(rel.parent !== undefined ? { parent: rel.parent } : {}),
            sub_issues: rel.sub_issues,
            blocked_by: rel.blocked_by,
            mentioned_by: rel.mentioned_by,
            blocking,
          },
        };
      } catch (e) {
        if (stopped) throw STOP;
        const reason = message(e);
        emit({ type: "fail", key: "relations", reason });
        return { status: "unreadable", reason };
      }
      if (stopped) throw STOP;
      emit({ type: "done", key: "relations", total: relatedNumbers(read.raw).length });
      return read;
    }

    async function run(): Promise<void> {
      const tasksP = stage(
        "tasks",
        async () => {
          const r = await reader!.getTask(number);
          if (r.kind !== "found") {
            // 找不到不是失敗：送 not-found，其餘項停手。
            emit({ type: "not-found" });
            stopped = true;
            throw STOP;
          }
          return r.issue;
        },
        () => 1,
      );
      const pullsP = stage("pulls", () => withCount("pulls", () => reader!.listPullsForTask(number)), (r) => r.length);
      // 來源沒有單份讀法，維持讀全部規格檔案（見 specs/task-direct-open/design.md 第 11 節）。
      const specsP = stage("specs", () => withCount("specs", (p) => reader!.listSpecFiles(p)), (r) => r.length);
      const relationsP = relationsStage();
      // 先接起來，免得早失敗的那一項在等別項時變成沒處理的 rejection。
      for (const p of [tasksP, pullsP, specsP, relationsP]) p.catch(() => {});

      const [issue, pulls, specs, relations] = await Promise.all([tasksP, pullsP, specsP, relationsP]);

      // 三項都完成才開始。合併佇列算在這一項裡。
      const tl = await stage(
        "timeline",
        async () => {
          emit({ type: "count", key: "timeline", done: 0, total: 1 });
          const timeline = await reader!.getTimeline(number, { fresh: true, onStale });
          const source = queuedNow ? seedQueued(queueSource, number, pulls, opts.now?.() ?? new Date().toISOString()) : queueSource;
          const queue = await readQueueInput(source, [issue], pulls);
          emit({ type: "count", key: "timeline", done: 1, total: 1 });
          return { timeline, queue };
        },
        () => 1,
      );

      let task: Task;
      try {
        task = toTask(issue, tl.timeline, pulls, specs, lineFor(line!, opts.source, c.req.query("seed-fail")), line!.traces(), tl.queue);
        if (staleAt !== undefined) task = { ...task, cached_at: staleAt };
        if (number === seedCache) task = { ...task, cached_at: SEED_CACHE_AT };
      } catch (e) {
        emit({ type: "fail", key: "timeline", reason: message(e) });
        return;
      }
      emit({ type: "task", task, relations, neighbors: await readNeighbors(relations) });
    }

    // 別筆卡片的最小資料。只有父任務讀一次 getTask；其餘只帶編號。讀不到就只帶編號，不擋 task。
    async function readNeighbors(rel: TaskRelationsRead): Promise<TaskNeighbor[]> {
      if (rel.status !== "ok") return [];
      const out: TaskNeighbor[] = relatedNumbers(rel.raw).map((n) => ({ number: n }));
      const parent = rel.raw.parent;
      if (parent === undefined || parent === number) return out;
      try {
        const r = await reader!.getTask(parent);
        if (r.kind === "found") {
          const at = out.findIndex((n) => n.number === parent);
          out[at] = { number: parent, title: r.issue.title, state: r.issue.state };
        }
      } catch {
        // 只帶編號
      }
      return out;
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
