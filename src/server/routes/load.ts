import type { Hono } from "hono";
import type { Box, Console, LoadEvent, LoadKey, RelationsResponse, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import type { Source } from "../config.ts";
import type { TraceIndex } from "../local/traces.ts";
import { slimClosed } from "../poll/slim.ts";
import type { IssueRef, OnProgress, PullInfo, ReadSource, SpecFile } from "../source/types.ts";
import { readQueueInput, type QueueInput } from "../line/queue.ts";
import { LOAD_TIMING_PATH } from "../monitor-log/record.ts";
import type { MonitorLogWriter } from "../monitor-log/writer.ts";
import { failSeedQueue } from "../source/seed.ts";
import { createNotifyContext } from "../notify/context.ts";
import { assembleTasks, lineFor, readRelations, readTimelines, type LineContext } from "./read.ts";
import { filterDecision, seedDecision } from "./seedDecision.ts";

// 擋住進入的某一類失敗後丟這個，讓其他類停手。事件已經送出，不再有第二個。
const STOP = Symbol("stop");

// 預覽用的失敗開關只認清單裡的值，其他值丟掉。
// 前端 useLoad.ts 的 SEED_FAIL_VALUES 與 contract.json 的登記要同一組，有測試守。
// tasks 只讓整座工廠的任務清單讀取失敗，單筆讀取不看它。
export const SEED_FAIL_KEYS = ["specs", "traces", "relations-no-credential", "relations", "relations-once", "queue", "pull-detail", "account", "tasks"] as const;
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

// 預覽情境 seed-queue-slow：只放慢合併佇列的讀取（毫秒），看得到「還沒讀到」。見 specs/load-queue-late/design.md B。
export const SEED_QUEUE_SLOW_MAX = 60_000;

export function seedQueueSlowMs(raw: string | undefined): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return 0;
  return Math.min(Number(raw), SEED_QUEUE_SLOW_MAX);
}

// 預覽情境 seed-closed-relations：開站的關聯不帶已關任務，已完成頁要補讀。見 specs/list-loading/design.md 6.1。
function withoutClosed(body: RelationsResponse, issues: IssueRef[]): RelationsResponse {
  const closed = new Set(issues.filter((i) => i.state !== "open").map((i) => i.number));
  return { ...body, relations: Object.fromEntries(Object.entries(body.relations).filter(([n]) => !closed.has(Number(n)))) };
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
    // 預覽情境 seed-credential=ok：預覽永遠沒有憑證，頭像的紅點蓋住其他點。只改畫面上的顯示，
    // 動作路由照舊問 server 手上有沒有憑證。只有 seed 模式才讀，github 模式連看都不看。
    const fakeCredential = opts.source === "seed" && c.req.query("seed-credential") === "ok";
    // 預覽情境 seed-closed-relations。只有 seed 模式才讀，只認 missing、fail。
    const cutClosed = opts.source === "seed" && ["missing", "fail"].includes(c.req.query("seed-closed-relations") ?? "");
    // 預覽情境 seed-queue-slow。只有 seed 模式才讀。
    const queueSlowMs = opts.source === "seed" ? seedQueueSlowMs(c.req.query("seed-queue-slow")) : 0;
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

    // 用時行：ready 組好（或組任務丟例外）、合併佇列也讀完之後寫一次。沒有寫入器就不寫；寫入器自己吞掉失敗。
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
        if (fakeCredential) info = { ...info, has_credential: true };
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
      const issuesP = stage("tasks", async () => (simulated.has("tasks") ? simFail() : keepIssues(await reader.listTasks())), (r) => r.length);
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

      // 合併佇列不擋進入：任務與 PR 都到了就開始讀，ready 不等它。見 specs/load-queue-late/design.md B。
      // queue_ms 只量 readQueueInput 自己讀了多久，不含等任務與 PR 的時間。
      const queueSource = simulated.has("queue") ? failSeedQueue(reader) : reader;
      // 沒有讀佇列的能力：沒有東西可以等，不寫「還沒讀到」。
      const hasQueue = typeof queueSource.getMergeQueue === "function";
      const queueP = Promise.all([issuesP, pullsP]).then(async ([issues, pulls]): Promise<QueueInput | undefined> => {
        emit({ type: "run", key: "queue" });
        if (queueSlowMs > 0) await new Promise((r) => setTimeout(r, queueSlowMs));
        const start = performance.now();
        try {
          return await readQueueInput(queueSource, issues, pulls);
        } catch (e) {
          return { state: { status: "unreadable", reason: message(e) }, trails: new Map(), now: Date.now() };
        } finally {
          queueMs = elapsedMs(start);
        }
      });

      // 組任務的工作排成一條：一次只跑一個，開始跑的時候才讀當下的規格、動作紀錄、佇列，後送的清單不會比先送的舊。
      let chain: Promise<unknown> = Promise.resolve();
      const inLine = (job: () => Promise<void>): Promise<void> => {
        const next = chain.then(job);
        chain = next.catch(() => {});
        return next;
      };
      let queueRead: { input: QueueInput | undefined } | undefined; // 佇列讀回來才有
      let listStarted = false; // ready 那一份已經排進去
      let readySent = false;
      let listHasLate = false; // 送出去的清單是在規格與動作紀錄都結束之後組的
      let listHasQueue = false; // 送出去的清單帶到佇列的結果

      const emitQueueLine = (input: QueueInput | undefined): void => {
        const state = input?.state;
        if (state?.status === "unreadable") emit({ type: "fail", key: "queue", reason: state.reason });
        else emit({ type: "done", key: "queue", total: state?.status === "ok" ? state.entries.length : 0 });
      };

      // 第一次組要等擋住進入的四類。之後的 sendTasks 都在 ready 之後才會跑，用同一批資料。
      let base: { issues: IssueRef[]; timelines: Timeline[]; pulls: PullInfo[] } | undefined;
      const assemble = async (): Promise<Task[]> => {
        const { issues, timelines, pulls } = base!;
        const specs = late.specs?.ok ? late.specs.v : [];
        const traces: TraceIndex = late.traces?.ok ? late.traces.v : { get: () => [] };
        const queue: QueueInput | undefined = queueRead
          ? queueRead.input
          : hasQueue
            ? { state: { status: "pending" }, trails: new Map(), now: Date.now() }
            : undefined;
        const assembled = filterBoard(
          assembleTasks(issues, timelines, pulls, specs, lineFor(line, opts.source, c.req.query("seed-fail")), traces, undefined, queue),
          board,
        );
        return slimClosed(await shapeDecision(assembled));
      };
      // 組一次並送出。壞的是組任務清單，標在 tasks，原因照原文。
      const sendList = async (toEvent: (tasks: Task[]) => LoadEvent): Promise<boolean> => {
        const hasLate = late.specs !== undefined && late.traces !== undefined;
        const hasResult = queueRead !== undefined || !hasQueue;
        try {
          emit(toEvent(await assemble()));
        } catch (e) {
          emit({ type: "fail", key: "tasks", reason: message(e) });
          return false;
        }
        listHasLate = hasLate;
        listHasQueue = hasResult;
        return true;
      };

      // 佇列讀完：上一份清單沒帶到結果，就先送 tasks 再送那一行的 done 或 fail。
      const queueDone = queueP.then((input) => {
        queueRead = { input };
        // 清單還沒開始組：ready 會帶到結果，那一行現在就結束。
        if (!listStarted) return emitQueueLine(input);
        return inLine(async () => {
          if (readySent && !listHasQueue) await sendList((tasks) => ({ type: "tasks", tasks }));
          emitQueueLine(input);
        });
      });
      // 走過的路先失敗時沒人等它，不能變成沒處理的 rejection。
      queueDone.catch(() => {});

      // 擋住進入的四類都 done 才送 ready。
      const [{ relationsP }, { issues, timelines }, pulls] = await Promise.all([afterTasks, readTimelineBatches(reader), pullsP]);
      base = { issues, timelines, pulls };
      let assembleMs = 0;
      listStarted = true;
      await inLine(async () => {
        const start = performance.now();
        readySent = await sendList((tasks) => ({ type: "ready", info, tasks }));
        assembleMs = elapsedMs(start);
      });
      const timingDone = queueDone.then(() => writeTiming(assembleMs));
      if (!readySent) {
        await timingDone;
        return;
      }

      // ready 時規格或動作紀錄還沒結束：兩類都結束後，至少一類成功，就再組一次。已經有清單帶到就不送。
      // 與關係同時進行，不互等。
      const completeP = listHasLate
        ? Promise.resolve()
        : Promise.all([specsP, tracesP]).then(([s, t]) =>
            inLine(async () => {
              if (listHasLate || (!s.ok && !t.ok)) return;
              await sendList((tasks) => ({ type: "tasks", tasks }));
            }),
          );

      // 關係整份讀失敗：送 relations 的 fail，不關串流，其餘照常。
      const relationsDone = relationsP.then(
        (body) => {
          emit({ type: "done", key: "relations", total: issues.length });
          emit({ type: "relations", body: cutClosed ? withoutClosed(body, issues) : body });
        },
        (e: unknown) => emit({ type: "fail", key: "relations", reason: message(e) }),
      );
      // 串流等合併佇列那一份送完才關。
      await Promise.all([completeP, relationsDone, timingDone]);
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
