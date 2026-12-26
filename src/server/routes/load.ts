import type { Hono } from "hono";
import type { Box, Console, LoadEvent, LoadKey, RelationsResponse, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import type { Source } from "../config.ts";
import type { TraceIndex } from "../local/traces.ts";
import { slimClosed } from "../poll/slim.ts";
import type { IssueRef, OnProgress, ReadSource, SpecFile } from "../source/types.ts";
import { readQueueInput } from "../line/queue.ts";
import { LOAD_TIMING_PATH } from "../monitor-log/record.ts";
import type { MonitorLogWriter } from "../monitor-log/writer.ts";
import { failSeedQueue } from "../source/seed.ts";
import { createNotifyContext } from "../notify/context.ts";
import { assembleTasks, lineFor, readRelations, readTimelines, type LineContext } from "./read.ts";
import { filterDecision, seedDecision } from "./seedDecision.ts";

// 擋住進入的某一類失敗後丟這個，讓其他類停手。事件已經送出，不再有第二個。
const STOP = Symbol("stop");

// 預覽用的失敗開關只認這三個值，其他值丟掉。
// 前端 useLoad.ts 的 SEED_FAIL_VALUES 與 contract.json 的登記要同一組，有測試守。
export const SEED_FAIL_KEYS = ["specs", "traces", "relations-no-credential", "relations", "relations-once", "queue", "pull-detail", "account"] as const;
type SeedFailKey = (typeof SEED_FAIL_KEYS)[number];

function seedFailKeys(raw: string | undefined): Set<SeedFailKey> {
  const out = new Set<SeedFailKey>();
  for (const v of (raw ?? "").split(",")) {
    const key = SEED_FAIL_KEYS.find((k) => k === v);
    if (key !== undefined) out.add(key);
  }
  return out;
}

// 訊息寫死，不含路徑與憑證。
const simFail = (): never => {
  throw new Error("預覽模擬的讀取失敗");
};

// 預覽情境 seed-board：只認這兩個值。見 specs/pipeline-map-empty-width/design.md 6.1。
// 下帶四框是這一側寫死的一份，測試比對它與 layout.ts 的 CELLS 一致。
export const BOTTOM_BOXES: readonly Box[] = ["待補充", "待裁決", "不處理", "異常"];

function seedBoard(raw: string | undefined): "empty" | "bottom-empty" | undefined {
  return raw === "empty" || raw === "bottom-empty" ? raw : undefined;
}

// 開著的任務依情境拿掉一部分，關掉的留著。
function filterBoard(tasks: Task[], mode: "empty" | "bottom-empty" | undefined): Task[] {
  if (mode === undefined) return tasks;
  return tasks.filter((t) => {
    if (t.state !== "open") return true;
    if (mode === "empty") return false;
    return t.place === null || !BOTTOM_BOXES.includes(t.place.box);
  });
}

// 預覽情境 seed-load-slow：每一類讀取前各等這麼久（毫秒）。整數，夾在 0 到上限；不是整數就當沒有。
// 見 specs/task-direct-open/design.md。
export const SEED_LOAD_SLOW_MAX = 5000;

export function seedLoadSlowMs(raw: string | undefined): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return 0;
  return Math.min(Number(raw), SEED_LOAD_SLOW_MAX);
}

type Timeline = Awaited<ReturnType<ReadSource["getTimeline"]>>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// 非負整數毫秒。
const elapsedMs = (start: number): number => Math.max(0, Math.round(performance.now() - start));

// 打開控制台那一次的讀取。一行一個 LoadEvent。順序與規則見 specs/console-loading/design.md 6.1。
export function registerLoadRoutes(
  app: Hono,
  opts: {
    reader: ReadSource | undefined;
    line: LineContext | undefined;
    consoleInfo: () => Console;
    source?: Source;
    monitorLog?: MonitorLogWriter;
  },
): void {
  app.get("/api/load", (c) => {
    // 預覽造失敗的開關。只有 seed 模式才讀，github 模式連看都不看。見 specs/home-load-failed/design.md 6.3。
    const simulated = opts.source === "seed" ? seedFailKeys(c.req.query("seed-fail")) : new Set<SeedFailKey>();
    // 預覽情境「沒有任何重大」。只有 seed 模式才讀，只認 no-major。見 specs/task-severity/design.md B2。
    const noMajor = opts.source === "seed" && c.req.query("seed-severity") === "no-major";
    // 預覽情境 seed-board。只有 seed 模式才讀。
    const board = opts.source === "seed" ? seedBoard(c.req.query("seed-board")) : undefined;
    // 預覽情境 seed-decision。只有 seed 模式才讀，github 模式連看都不看。
    const decision = opts.source === "seed" ? seedDecision(c.req.query("seed-decision")) : undefined;
    // 預覽情境 seed-load-slow。只有 seed 模式才讀，github 模式連看都不看。
    const slowMs = opts.source === "seed" ? seedLoadSlowMs(c.req.query("seed-load-slow")) : 0;
    const slowWait = (): Promise<void> => (slowMs > 0 ? new Promise((r) => setTimeout(r, slowMs)) : Promise.resolve());
    const enc = new TextEncoder();
    let stopped = false;
    let controller: ReadableStreamDefaultController<Uint8Array>;

    const emit = (e: LoadEvent): void => {
      if (!stopped) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    };

    // 擋住進入的一類。真的讀回來才送 done；丟例外就送 fail、其他類停手。
    async function stage<T>(key: LoadKey, read: () => Promise<T> | T, total: (r: T) => number | null): Promise<T> {
      emit({ type: "run", key });
      let result: T;
      try {
        await slowWait();
        result = await read();
      } catch (e) {
        emit({ type: "fail", key, reason: message(e) });
        stopped = true;
        throw STOP;
      }
      if (stopped) throw STOP;
      emit({ type: "done", key, total: total(result) });
      return result;
    }

    // 不擋進入的一類。丟例外就送那一類的 fail，不關串流、不讓其他類停手。
    async function lateStage<T>(
      key: LoadKey,
      read: () => Promise<T> | T,
      total: (r: T) => number | null,
    ): Promise<{ ok: true; v: T } | { ok: false }> {
      emit({ type: "run", key });
      try {
        await slowWait();
        const v = await read();
        emit({ type: "done", key, total: total(v) });
        return { ok: true, v };
      } catch (e) {
        emit({ type: "fail", key, reason: message(e) });
        return { ok: false };
      }
    }

    const counter =
      (key: LoadKey): OnProgress =>
      (done, total) =>
        emit({ type: "count", key, done, total });

    // 用時行：ready 之後（或組任務丟例外時）寫一次。沒有寫入器就不寫；寫入器自己吞掉失敗。
    // 只有時間、固定路徑、狀態碼與兩個毫秒數，沒有任務內容。
    let queueMs = 0;
    const writeTiming = (assembleMs: number): void => {
      opts.monitorLog?.write({
        t: new Date().toISOString(),
        path: LOAD_TIMING_PATH,
        status: 200,
        kind: "",
        queue_ms: queueMs,
        assemble_ms: assembleMs,
      });
    };

    async function run(): Promise<void> {
      const { reader, line } = opts;
      // seed-decision：用設定與主任務判誰是親自決定，再照模式拿掉。沒帶就原樣回。
      const shapeDecision = async (tasks: Task[]): Promise<Task[]> =>
        decision === undefined
          ? tasks
          : filterDecision(tasks, decision, await createNotifyContext(reader).handling(tasks, new Date().toISOString()));
      emit({ type: "run", key: "console" });
      let info: Console;
      try {
        info = opts.consoleInfo();
      } catch (e) {
        emit({ type: "fail", key: "console", reason: message(e) });
        return;
      }
      emit({ type: "done", key: "console", total: null, repo: info.repo });

      if (!reader || !line) {
        emit({ type: "run", key: "tasks" });
        emit({ type: "fail", key: "tasks", reason: "找不到讀取來源" });
        return;
      }

      const keepIssues = (all: IssueRef[]): IssueRef[] =>
        noMajor ? all.filter((i) => deriveSeverity(i.labels).level !== "major") : all;
      const issuesP = stage("tasks", async () => keepIssues(await reader.listTasks()), (r) => r.length);
      const pullsP = stage("pulls", () => reader.listPulls(counter("pulls")), (r) => r.length);
      // 不擋進入的兩類：丟例外只送那一類的 fail，不關串流。結果記在 late 裡，ready 時看有沒有讀完。
      const late: { specs?: { ok: true; v: SpecFile[] } | { ok: false }; traces?: { ok: true; v: TraceIndex } | { ok: false } } = {};
      const specsP = lateStage(
        "specs",
        () => (simulated.has("specs") ? simFail() : reader.listSpecFiles(counter("specs"))),
        (r) => r.length,
      ).then((r) => {
        late.specs = r;
        return r;
      });
      const tracesP = lateStage("traces", () => (simulated.has("traces") ? simFail() : line.traces()), () => null).then((r) => {
        late.traces = r;
        return r;
      });

      // 走過的路分兩批：開著的一讀回來就開始讀，不等完整清單；完整清單回來後只讀還沒讀的已關任務。
      // 兩批共用一個計數：total 先是開著的數，完整清單回來後換成完整清單的數。見 specs/load-open-first/design.md 6.2。
      let tlDone = 0;
      let tlTotal = 0;
      let tlLast = "";
      // timeline 的 run 與 count 等 tasks done 之後才送，順序跟修前一樣；讀取本身不等。
      let tlRan = false;
      const tlRun = (): void => {
        if (tlRan) return;
        tlRan = true;
        emit({ type: "run", key: "timeline" });
      };
      const tlCount = (): void => {
        if (!tlRan) return;
        const key = `${tlDone}/${tlTotal}`;
        if (key === tlLast) return;
        tlLast = key;
        emit({ type: "count", key: "timeline", done: tlDone, total: tlTotal });
      };
      const tlBatch = (): OnProgress => {
        let prev = 0;
        return (d) => {
          tlDone += d - prev;
          prev = d;
          tlCount();
        };
      };
      const tlFail = (e: unknown): never => {
        tlRun();
        emit({ type: "fail", key: "timeline", reason: message(e) });
        stopped = true;
        throw STOP;
      };
      async function readTimelineBatches(reader: ReadSource): Promise<{ issues: IssueRef[]; timelines: Timeline[] }> {
        const openP = (async () => {
          await slowWait();
          const open = keepIssues(await reader.listOpenTasks());
          tlTotal = open.length;
          tlCount();
          return { open, timelines: await readTimelines(reader, open, tlBatch()) };
        })().catch(tlFail);
        // 完整清單還沒回來時開著那批可能先失敗。先接一個空的，真正的處理在下面的 await。
        openP.catch(() => {});
        const issues = await issuesP;
        tlRun();
        if (tlTotal > 0) tlCount();
        const first = await openP;
        if (stopped) throw STOP;
        const have = new Map<number, Timeline>(first.open.map((o, k) => [o.number, first.timelines[k] ?? []]));
        tlTotal = issues.length;
        tlCount();
        const rest = issues.filter((i) => !have.has(i.number));
        // 預覽情境 seed-load-slow：這一類從 run 到 done 照樣慢。只有 seed 模式 slowMs 才大於 0。
        await slowWait();
        const restTimelines = await readTimelines(reader, rest, tlBatch()).catch(tlFail);
        rest.forEach((i, k) => have.set(i.number, restTimelines[k] ?? []));
        if (stopped) throw STOP;
        emit({ type: "done", key: "timeline", total: issues.length });
        return { issues, timelines: issues.map((i) => have.get(i.number) ?? []) };
      }

      // tasks 完成後，relations 開始。relations 不擋進入。
      const afterTasks = issuesP.then(async (issues) => {
        emit({ type: "run", key: "relations" });
        // 預覽情境「整份關係沒有憑證」：不讀，直接是 no-credential 的那一種。只有 seed 模式才會進來。
        const relationsP: Promise<RelationsResponse> = simulated.has("relations-no-credential")
          ? Promise.resolve({ status: "no-credential", relations: {} })
          : simulated.has("relations") || simulated.has("relations-once")
            ? Promise.reject(new Error("預覽模擬的讀取失敗"))
            : slowWait().then(() => readRelations(reader, issues, counter("relations")));
        // timeline 還在讀的時候 relationsP 若已失敗，Node 會當成沒處理的 rejection 讓 server 結束。
        // 先接一個空的，真正的處理仍在下面的 relationsDone。
        relationsP.catch(() => {});
        return { relationsP };
      });

      // 合併佇列：任務與 PR 都到了就開始，不等走過的路。佇列讀不到不擋進入：readQueueInput 自己把失敗記成 unreadable。
      // queue_ms 只量 readQueueInput 自己讀了多久，不含等任務與 PR 的時間。
      const queueP =Promise.all([issuesP, pullsP]).then(async ([issues, pulls]) => {
        const start = performance.now();
        try {
          return await readQueueInput(simulated.has("queue") ? failSeedQueue(reader) : reader, issues, pulls);
        } finally {
          queueMs = elapsedMs(start);
        }
      });
      // 走過的路先失敗時 queueP 沒人等，不能變成沒處理的 rejection。
      queueP.catch(() => {});

      // 擋住進入的四類都 done 才送 ready。
      const [{ relationsP }, { issues, timelines }, pulls, queue] = await Promise.all([afterTasks, readTimelineBatches(reader), pullsP, queueP]);
      const noTraces: TraceIndex = { get: () => [] };
      // 兩類各自決定：成功就用讀到的，失敗或還沒結束就用空的。
      const readySpecs = late.specs?.ok ? late.specs.v : [];
      const readyTraces = late.traces?.ok ? late.traces.v : noTraces;
      // ready 送出時兩類都已結束：ready 本身就是用成功的那幾類組的那一次，不再組。
      const bothSettled = late.specs !== undefined && late.traces !== undefined;
      const assembleStart = performance.now();
      try {
        const assembled = filterBoard(
          assembleTasks(issues, timelines, pulls, readySpecs, lineFor(line, opts.source, c.req.query("seed-fail")), readyTraces, undefined, queue),
          board,
        );
        const tasks = slimClosed(await shapeDecision(assembled));
        emit({ type: "ready", info, tasks });
      } catch (e) {
        emit({ type: "fail", key: "tasks", reason: message(e) });
        writeTiming(elapsedMs(assembleStart));
        return;
      }
      writeTiming(elapsedMs(assembleStart));

      // ready 時還有一類沒結束：兩類都結束後，至少一類成功，就用成功的那幾類再組一次，送一次 tasks 事件。
      // 與關係同時進行，不互等。
      const completeP = bothSettled
        ? Promise.resolve()
        : Promise.all([specsP, tracesP]).then(async ([s, t]) => {
              if (!s.ok && !t.ok) return;
              try {
                const assembled = filterBoard(
                  assembleTasks(issues, timelines, pulls, s.ok ? s.v : [], lineFor(line, opts.source, c.req.query("seed-fail")), t.ok ? t.v : noTraces, undefined, queue),
                  board,
                );
                emit({ type: "tasks", tasks: slimClosed(await shapeDecision(assembled)) });
              } catch (e) {
                // 壞的是組任務清單，標在 tasks，原因照原文。
                emit({ type: "fail", key: "tasks", reason: message(e) });
              }
            });

      // 關係整份讀失敗：送 relations 的 fail，不關串流，其餘照常。
      const relationsDone = relationsP.then(
        (body) => {
          emit({ type: "done", key: "relations", total: issues.length });
          emit({ type: "relations", body });
        },
        (e: unknown) => emit({ type: "fail", key: "relations", reason: message(e) }),
      );
      await Promise.all([completeP, relationsDone]);
    }

    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
        run()
          .catch((e: unknown) => {
            if (e !== STOP) {
              // 沒有預期到的例外：沒有哪一類可以掛，照 tasks 的 fail 送，原因原文。
              emit({ type: "fail", key: "tasks", reason: message(e) });
            }
          })
          .finally(() => {
            stopped = true;
            try {
              c.close();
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
