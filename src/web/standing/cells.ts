import type { Box, StandingRuns, Station, Task } from "../../shared/model.ts";
import { compareWaiting, countByHandling, type HandlingCtx, NO_HANDLING_CTX, taskHandling } from "../../shared/handling.ts";
import { HIGH_FACTOR } from "../../shared/trace-rules.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { classifyQueued, countsOf } from "../map/classify.ts";
import { tasksInBox, waitingTasks } from "../map/PipelineMap.tsx";

// 狀態五張卡的筆數與下段清單。純函式：不讀時鐘，時間一律用呼叫的人給的 now。
// 異常三個縮寫的字串只寫在這一支；意思寫在 CONTEXT.md，前端不放。

export type CellKey = "waiting" | "major" | "running" | "queued" | "anomaly";

export const MULTI_LABEL = "多狀態";
export const MULTI_PR = "多PR";
export const OFF_TABLE = "例外";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function parse(at: string | null | undefined): number {
  return at === null || at === undefined ? Number.NaN : Date.parse(at);
}

// ---- 卡：每張卡的全部筆數，與排好序的下段清單（status-cards-kpi 6.1）----

export interface CardItem {
  number: number;
  title: string | null;
  pill: string;
  alert: boolean;
  href: string;
  // 只有待決定卡的項目可能是 true：這一筆是自動決定，要畫標記。
  auto?: boolean;
  // 只有重大與重要卡的項目有這一格：膠囊要畫的圖示。null 是沒有位置，不畫。
  mark?: CardMark;
}
export type CardMark = { kind: "box"; box: Box } | { kind: "decide" } | null;
export interface Card {
  key: CellKey;
  label: string;
  count: number;
  items: CardItem[];
  // 只有進行中卡可能是 true：runs 是 null 或 ok 是 false。
  failed: boolean;
  // 只有進行中卡可能有值：同時最多幾個工人。讀不到是 null，卡上只寫 n。
  max: number | null;
  // 只有待派工卡可能有值：等待中筆數，與產線圖的 counts.waiting 同源。
  blocked: number;
  // 只有待派工卡可能是 true：擋住關係還沒讀，畫面不寫 blocked。
  blockedPending: boolean;
  // 只有待決定卡有：親自決定、待開工、自動決定各幾筆，合計等於 count。
  handling?: { owner: number; parked: number; auto: number };
  // 筆數下方補充行要的數字，只有該張卡有值（status-card-lines 6.1）。
  // 重大與重要卡：重大、重要各幾筆，相加等於 count。
  severity?: { major: number; important: number };
  // 進行中卡：比平常久的筆數，與下段警示同源。讀取失敗是 null。
  slow?: number | null;
  // 待派工卡：讀不到擋住者的筆數。
  blockedUnknown?: number;
  // 只有待派工卡有值：待派工（free）的筆數，其他卡是 0。count 是它加等待中。
  queuedFree: number;
  // 異常卡：三個原因各幾筆。一筆可以同時算兩個，總和可大於 count。
  anomalyReasons?: { multi: number; pr: number; off: number };
}

// 膠囊的時間長度：持續時間，不是時間戳。小於 0 當 0，只寫一個單位，無條件捨去。
export function shortSpan(ms: number): string {
  const v = Math.max(0, ms);
  if (v >= DAY) return `${Math.floor(v / DAY)}天`;
  if (v >= HOUR) return `${Math.floor(v / HOUR)}時`;
  return `${Math.floor(v / MINUTE)}分`;
}

// 時間早的在前；讀不懂或沒有的排最後；相同（含都沒有）編號小的在前。
function bySince(a: Task, b: Task): number {
  const x = parse(a.place?.since);
  const y = parse(b.place?.since);
  const nx = Number.isNaN(x);
  const ny = Number.isNaN(y);
  if (nx !== ny) return nx ? 1 : -1;
  if (!nx && x !== y) return x - y;
  return a.number - b.number;
}

function itemOf(task: Task, pill: string, href: string, alert = false): CardItem {
  const title = typeof task.title === "string" && task.title !== "" ? task.title : null;
  return { number: task.number, title, pill, alert, href };
}

function markOf(task: Task): CardMark {
  if (task.place === null) return null;
  return task.place.state === "waiting" ? { kind: "decide" } : { kind: "box", box: task.place.box };
}

function sinceSpan(now: number, task: Task): string {
  const at = parse(task.place?.since);
  return Number.isNaN(now) || Number.isNaN(at) ? "" : shortSpan(now - at);
}

// 異常原因的判法只寫這一份：下段的字與卡上的計數都從它來。
function reasonFlags(task: Task): { multi: boolean; pr: boolean; off: boolean } {
  const multi = task.status_labels.length >= 2;
  const pr = task.pulls.length >= 2;
  const off = task.line.unknown_labels.length > 0 || (!multi && !pr);
  return { multi, pr, off };
}

function anomalyReasons(task: Task): string {
  const f = reasonFlags(task);
  const names: string[] = [];
  if (f.multi) names.push(MULTI_LABEL);
  if (f.pr) names.push(MULTI_PR);
  if (f.off) names.push(OFF_TABLE);
  return names.join("、");
}

function countReasons(tasks: Task[]): { multi: number; pr: number; off: number } {
  const sum = { multi: 0, pr: 0, off: 0 };
  for (const t of tasks) {
    const f = reasonFlags(t);
    if (f.multi) sum.multi += 1;
    if (f.pr) sum.pr += 1;
    if (f.off) sum.off += 1;
  }
  return sum;
}

// 有開始時間 ＝ 派工記了目前這一站的開始時間，而且它不早於這一站狀態標籤貼上的時間。
function runningItems(running: Task[], now: number, runs: StandingRuns | null): CardItem[] {
  if (runs === null || !runs.ok || Number.isNaN(now)) return [];
  const found: { task: Task; station: Station; elapsed: number }[] = [];
  for (const task of running) {
    const place = task.place;
    if (place === null) continue;
    const since = parse(place.since);
    if (Number.isNaN(since)) continue;
    const run = runs.runs.find((r) => r.task === task.number && r.station === place.box);
    if (run === undefined) continue;
    const at = parse(run.started_at);
    if (Number.isNaN(at) || at < since) continue;
    found.push({ task, station: run.station, elapsed: Math.max(0, now - at) });
  }
  found.sort((a, b) => b.elapsed - a.elapsed || a.task.number - b.task.number);
  return found.map(({ task, station, elapsed }) => {
    const typical = runs.typical[station];
    const alert = typical !== undefined && elapsed >= typical * HIGH_FACTOR;
    const span = shortSpan(elapsed);
    return itemOf(task, alert ? `⚠ ${span}` : span, `#/task/${task.number}`, alert);
  });
}

// 不是正整數就當讀不到，不猜數字。
function validMax(max: number | null | undefined): number | null {
  return typeof max === "number" && Number.isSafeInteger(max) && max >= 1 ? max : null;
}

// relations 沒給就當作還沒讀：要等擋住者的站，排隊的任務不算待派工。
export function computeCards(
  tasks: Task[],
  now: string,
  runs: StandingRuns | null,
  relations: RelationsInput = { phase: "loading" },
  handling: HandlingCtx = NO_HANDLING_CTX,
): Card[] {
  const t = parse(now);
  const open = tasks.filter((x) => x.state === "open" && x.place !== null);
  const waiting = waitingTasks(tasks);
  const running = open.filter((x) => x.place?.state === "running");
  // 待派工只算 free：等待中、關聯未知、關係還沒讀的都不算。與產線圖同一份分類。
  const kinds = classifyQueued(tasks, relations);
  const queued = open.filter((x) => kinds.get(x.number)?.kind === "free");
  const queuedCounts = countsOf(kinds);
  const major = tasks.filter((x) => x.state === "open" && (x.severity.level === "major" || x.severity.level === "important"));
  const anomaly = tasksInBox(tasks, "異常");
  const isMajor = (x: Task): boolean => x.severity.level === "major";

  const waitingItems = [...waiting].sort(compareWaiting(handling)).map((x) => ({
    ...itemOf(x, sinceSpan(t, x), `#/decide/${x.number}`),
    auto: taskHandling(x, handling) === "auto",
  }));
  const waitingCount = countByHandling(waiting, handling);
  const majorItems = [...major]
    .sort((a, b) => {
      if (isMajor(a) !== isMajor(b)) return isMajor(a) ? -1 : 1;
      const wa = a.place?.state === "waiting";
      const wb = b.place?.state === "waiting";
      if (wa !== wb) return wa ? -1 : 1;
      return bySince(a, b);
    })
    .map((x) => ({
      ...itemOf(x, x.place === null ? "—" : x.place.state === "waiting" ? "決定" : x.place.box, `#/task/${x.number}`),
      mark: markOf(x),
    }));
  const runningList = runningItems(running, t, runs);
  const queuedItems = [...queued].sort(bySince).map((x) => itemOf(x, sinceSpan(t, x), `#/task/${x.number}`));
  const anomalyItems = [...anomaly]
    .sort((a, b) => Number(isMajor(b)) - Number(isMajor(a)) || a.number - b.number)
    .map((x) => itemOf(x, anomalyReasons(x), `#/task/${x.number}`));

  return [
    {
      key: "waiting",
      label: "待決定",
      count: waiting.length,
      items: waitingItems,
      failed: false,
      max: null,
      blocked: 0,
      blockedPending: false,
      queuedFree: 0,
      handling: waitingCount,
    },
    {
      key: "major",
      label: "重大與重要",
      count: major.length,
      items: majorItems,
      failed: false,
      max: null,
      blocked: 0,
      blockedPending: false,
      queuedFree: 0,
      severity: { major: major.filter(isMajor).length, important: major.filter((x) => !isMajor(x)).length },
    },
    {
      key: "running",
      label: "進行中",
      count: running.length,
      items: runningList,
      failed: runs === null || !runs.ok,
      max: validMax(runs?.max),
      blocked: 0,
      blockedPending: false,
      queuedFree: 0,
      slow: runs === null || !runs.ok ? null : runningList.filter((i) => i.alert).length,
    },
    {
      key: "queued",
      label: "待派工與等待中",
      // 關係還沒讀時不知道誰在等，只算 free；關聯未知的不進合計。
      count: queuedCounts.pending > 0 ? queuedCounts.free : queuedCounts.free + queuedCounts.waiting,
      queuedFree: queuedCounts.free,
      items: queuedItems,
      failed: false,
      max: null,
      blocked: queuedCounts.waiting,
      blockedPending: queuedCounts.pending > 0,
      blockedUnknown: queuedCounts.unknown,
    },
    {
      key: "anomaly",
      label: "異常",
      count: anomaly.length,
      items: anomalyItems,
      failed: false,
      max: null,
      blocked: 0,
      blockedPending: false,
      queuedFree: 0,
      anomalyReasons: countReasons(anomaly),
    },
  ];
}
