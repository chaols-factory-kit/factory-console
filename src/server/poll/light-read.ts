import type { GoneEntry, PollResponse, Task } from "../../shared/model.ts";
import type { TraceIndex } from "../local/traces.ts";
import { readQueueInput, type QueueInput } from "../line/queue.ts";
import { assembleTasks, type LineContext } from "../routes/read.ts";
import type { IssueRef, PullInfo, ReadSource, SpecFile, TimelineEvent } from "../source/types.ts";
import { STATIONS } from "../../shared/model.ts";
import { OUTER_LABEL } from "../../shared/outer-loop.ts";
import type { Memo } from "./memo.ts";
import { slimClosed } from "./slim.ts";

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// 一輪最多讀幾筆消失的任務。其餘下一輪再讀（它們還在用戶端的 open 裡）。
export const GONE_PER_ROUND = 20;

type Gaps = PollResponse["gaps"];

function readSpecs(reader: ReadSource, memo: Memo | undefined, gaps: Gaps): Promise<SpecFile[]> {
  return (async () => {
    try {
      const files = reader.listSpecFilesLight
        ? await reader.listSpecFilesLight(memo?.knownSpecs() ?? new Map())
        : await reader.listSpecFiles();
      memo?.rememberSpecs(files);
      return files;
    } catch (e) {
      gaps.push({ key: "specs", reason: message(e) });
      return [];
    }
  })();
}

function readTraces(line: LineContext, gaps: Gaps): TraceIndex {
  try {
    return line.traces();
  } catch (e) {
    gaps.push({ key: "traces", reason: message(e) });
    return { get: () => [] };
  }
}

// 已關掉的任務幾乎不變，整理結果暫存。失效條件：updated_at、state、動作紀錄、派工紀錄、PR、規格、
// 快取時間、有沒有在跑。拿不準就不暫存（memo 沒給、seed 模式）。
function closedWrap(
  line: LineContext,
  now: string,
  memo: Memo | undefined,
  specs: SpecFile[],
  traces: TraceIndex,
): Parameters<typeof assembleTasks>[6] {
  if (!memo) return undefined;
  const records = line.dispatchRecords();
  const running = line.runningTasks?.() ?? new Set<number>();
  const specKey = specs.map((s) => s.sha).join(",");
  return (issue, matched, build) => {
    // 外迴圈任務不暫存：要不要廠主做事看狀態檔，不在下面的指紋裡。
    if (issue.state !== "closed" || issue.labels.includes(OUTER_LABEL)) return build();
    const fingerprint = JSON.stringify([
      issue.state,
      STATIONS.map((s) => traces.get(issue.number, s)),
      records[issue.number] ?? null,
      matched,
      specKey,
      running.has(issue.number),
    ]);
    return memo.closedTask(issue.number, issue.updated_at, now, fingerprint, build);
  };
}

// specs：呼叫端自己給規格來源（通知輕量讀取用，不向 GitHub 讀規格）。
// skipPullBackfill：不補讀「時間線提到、不在開著清單裡」的 PR（通知輕量讀取用）。
// 開著、帶 fac-evidence 的任務例外：PR 可能已經合併，不補讀的話看起來像沒有 PR，會通知廠主去看證據。
export interface LightReadOptions {
  specs?: () => Promise<SpecFile[]>;
  skipPullBackfill?: boolean;
  // 用戶端讀到哪（ISO 時間）。帶了就把那之後關掉的任務放進 gone，就算用戶端沒看過它開著。
  closedSince?: string;
}

// 起點往前多留這麼久，容許筆電與 GitHub 的時鐘差。
export const CLOSED_SINCE_SLACK_MS = 5 * 60_000;

// closed_at 不早於起點的已關任務。來源沒有 listTasksSince（預覽）就讀全部再篩。
async function listClosedSince(reader: ReadSource, closedSince: string): Promise<IssueRef[]> {
  const from = Date.parse(closedSince) - CLOSED_SINCE_SLACK_MS;
  const list = reader.listTasksSince ? await reader.listTasksSince(new Date(from).toISOString()) : await reader.listTasks();
  return list.filter((i) => i.state === "closed" && Date.parse(i.closed_at ?? "") >= from);
}

// 合併佇列讀不到是一個缺口：清單照樣回，任務上帶 queue_check。
function queueGap(queue: QueueInput | undefined, gaps: Gaps): void {
  if (queue?.state.status === "unreadable") gaps.push({ key: "queue", reason: queue.state.reason });
}

// 輪詢用的輕量讀取，只讀開著的。不讀關係。
// 開著的任務清單、開著的 PR 清單、時間線讀不到就丟例外（整次失敗，不看哪些消失）；規格與動作紀錄各自成敗，進 gaps。
// open：用戶端說它手上算開著的編號（已去重）。不在開著清單裡的最多讀 GONE_PER_ROUND 筆，結果放進 gone。
// 讀那一筆失敗：不進 gone，gaps 加 { key: "gone" }，用戶端下一輪還會帶它。
// memo 沒給就每一項都直接讀（seed 模式讀檔，不暫存）。
export async function lightRead(
  reader: ReadSource,
  line: LineContext,
  now: string,
  memo?: Memo,
  open: readonly number[] = [],
  opts: LightReadOptions = {},
): Promise<Pick<PollResponse, "tasks" | "gone" | "gaps">> {
  const gaps: Gaps = [];
  const specsP = opts.specs ? opts.specs() : readSpecs(reader, memo, gaps);
  const closedSinceP =
    opts.closedSince === undefined
      ? Promise.resolve([])
      : listClosedSince(reader, opts.closedSince).catch((e: unknown) => {
          gaps.push({ key: "gone", reason: message(e) });
          return [];
        });

  // 沒有開著版本的來源（seed）讀全部，反正是讀檔。
  const pullsP: Promise<PullInfo[]> =
    reader.listOpenPullsLight && memo ? reader.listOpenPullsLight(memo.forRead(now)) : reader.listPulls();
  const timelinesP = reader.listOpenTasks().then(async (issues) => ({
    issues,
    timelines: await Promise.all(
      issues.map((i) =>
        memo ? memo.timeline(i.number, i.updated_at, now, () => reader.getTimeline(i.number)) : reader.getTimeline(i.number),
      ),
    ),
  }));

  // 都先等，免得其中一邊失敗時另一邊成了沒人接的 rejection。
  const [read, openPulls, specs] = await Promise.all([timelinesP, pullsP, specsP]);
  const traces = readTraces(line, gaps);
  const wrap = closedWrap(line, now, memo, specs, traces);

  // 開著的任務對應的 PR 若已合併或已關，開著的清單看不到它，站位卻要用它：
  // 補時間線裡提到、不在開著清單裡的 PR，各讀一次（memo 擋住暖的那幾輪）。
  const pulls: PullInfo[] = [...openPulls];
  const have = new Set(pulls.map((p) => p.number));
  const readPull = (n: number): Promise<PullInfo | undefined> =>
    memo ? memo.pullByNumber(n, now, () => reader.getPull(n)) : reader.getPull(n);
  const missing = (timeline: TimelineEvent[]): number[] => [
    ...new Set(timeline.flatMap((e) => (e.type === "cross-referenced" && !have.has(e.pull_number) ? [e.pull_number] : []))),
  ];
  // 同一個 PR 只讀一次；同時有人在等它的話，等到它進了 pulls 才往下。
  const reading = new Map<number, Promise<unknown>>();
  const addPulls = async (nums: number[]): Promise<void> => {
    await Promise.all(
      nums
        .filter((n) => !have.has(n))
        .map((n) => {
          let p = reading.get(n);
          if (!p) {
            p = readPull(n).then((pull) => {
              if (pull) pulls.push(pull);
            });
            reading.set(n, p);
          }
          return p;
        }),
    );
  };
  const backfill = opts.skipPullBackfill
    ? read.timelines.filter((_, k) => read.issues[k]?.labels.includes("fac-evidence"))
    : read.timelines;
  await addPulls([...new Set(backfill.flatMap(missing))]);

  const queue = await readQueueInput(reader, read.issues, pulls);
  queueGap(queue, gaps);
  const tasks: Task[] = assembleTasks(read.issues, read.timelines, pulls, specs, line, traces, wrap, queue);

  const present = new Set(read.issues.map((i) => i.number));
  const vanished = [...new Set(open)]
    .filter((n) => Number.isSafeInteger(n) && n > 0 && !present.has(n))
    .sort((a, b) => a - b)
    .slice(0, GONE_PER_ROUND);

  type Read = GoneEntry | { reopened: Task } | { failed: string };
  // 清單裡沒有的一筆：讀時間線、補 PR、組出來。
  const readGone = async (issue: IssueRef): Promise<Read> => {
    const number = issue.number;
    const timeline = memo
      ? await memo.timeline(number, issue.updated_at, now, () => reader.getTimeline(number))
      : await reader.getTimeline(number);
    // 開著的清單裡配得上的，加上時間線提到的、不在開著清單裡的 PR（已合併或已關）。
    await addPulls(missing(timeline));
    const [task] = assembleTasks([issue], [timeline], pulls, specs, line, traces, undefined, queue);
    if (!task) return { failed: "讀不到" };
    // 清單讀的那一刻之後才重新打開：照開著的放，下一輪它會在清單裡。
    if (issue.state === "open") return { reopened: task };
    return { number, result: "closed", task: slimClosed([task])[0] as Task };
  };
  const guarded = async (number: number, read1: () => Promise<Read>): Promise<Read> => {
    try {
      return await read1();
    } catch (e) {
      gaps.push({ key: "gone", reason: `#${number}：${message(e)}` });
      return { failed: message(e) };
    }
  };

  // 開著的清單裡有的、這一輪上面讀過的，不再讀一次。
  const skip = new Set([...present, ...vanished]);
  const closedSince = (await closedSinceP).filter((i) => !skip.has(i.number));

  const gone: GoneEntry[] = [];
  const results = await Promise.all([
    ...vanished.map((number) =>
      guarded(number, async () => {
        const r = await reader.getTask(number);
        if (r.kind === "deleted") return { number, result: "deleted" };
        if (r.kind === "moved") return { number, result: "moved" };
        return readGone(r.issue);
      }),
    ),
    ...closedSince.map((issue) => guarded(issue.number, () => readGone(issue))),
  ]);
  for (const r of results) {
    if ("reopened" in r) tasks.push(r.reopened);
    else if ("number" in r) gone.push(r);
  }

  return { tasks, gone, gaps };
}

// 過渡用：沒帶 open 參數的 /api/poll 仍讀全部（第 2 塊拿掉）。已關的送瘦的版本，gone 是空的。
export async function lightReadAll(
  reader: ReadSource,
  line: LineContext,
  now: string,
  memo?: Memo,
): Promise<Pick<PollResponse, "tasks" | "gone" | "gaps">> {
  const gaps: Gaps = [];
  const specsP = readSpecs(reader, memo, gaps);

  const pullsP = reader.listPullsLight && memo ? reader.listPullsLight(memo.forRead(now)) : reader.listPulls();
  const timelinesP = reader.listTasks().then(async (issues) => ({
    issues,
    timelines: await Promise.all(
      issues.map((i) =>
        memo ? memo.timeline(i.number, i.updated_at, now, () => reader.getTimeline(i.number)) : reader.getTimeline(i.number),
      ),
    ),
  }));

  const [read, pulls, specs] = await Promise.all([timelinesP, pullsP, specsP]);
  const traces = readTraces(line, gaps);
  const wrap = closedWrap(line, now, memo, specs, traces);

  const queue = await readQueueInput(reader, read.issues, pulls);
  queueGap(queue, gaps);
  const tasks: Task[] = slimClosed(assembleTasks(read.issues, read.timelines, pulls, specs, line, traces, wrap, queue));
  return { tasks, gone: [], gaps };
}
