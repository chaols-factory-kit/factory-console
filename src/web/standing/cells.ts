import { machineText, type MachineRow, type MachinesResponse } from "../../shared/machines.ts";
import type { Box, StandingRuns, Station, Task } from "../../shared/model.ts";
import { compareWaiting, countByHandling, type HandlingCtx, isQueueChecking, NO_HANDLING_CTX, taskHandling } from "../../shared/handling.ts";
import { listable } from "../../shared/outer-loop.ts";
import { HIGH_FACTOR } from "../../shared/trace-rules.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import type { HeldCards } from "../actions/sentDecision.ts";
import { isSentCard } from "../state/AutoMark.tsx";
import { classifyQueued, countsOf } from "../map/classify.ts";
import { waitingTasks } from "../map/PipelineMap.tsx";
import { taskHref } from "../map/taskHref.ts";

// 狀態四張卡的筆數與下段清單。純函式：不讀時鐘，時間一律用呼叫的人給的 now。

export type CellKey = "waiting" | "major" | "running" | "queued";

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
  // 只有待決定卡的項目可能是 true：合併佇列還沒定，要畫標記。
  checking?: boolean;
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
  // 只有進行中卡可能是 true：runs 還沒回來（undefined）。不是失敗，failed 此時是 false。
  loading?: boolean;
  // 只有進行中卡可能有值：同時最多幾個工人。讀不到是 null，卡上只寫 n。
  max: number | null;
  // 只有進行中卡、而且登記了輔機才有：每一台一段，照登記順序。沒有這一格就是單台。
  machines?: MachinePart[];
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

// 在等廠主決定。合併佇列還沒定的那一筆可能已經在合併，不寫「決定」。
function asksOwner(task: Task): boolean {
  return task.place?.state === "waiting" && !isQueueChecking(task);
}

function markOf(task: Task): CardMark {
  if (task.place === null) return null;
  return asksOwner(task) ? { kind: "decide" } : { kind: "box", box: task.place.box };
}

function sinceSpan(now: number, task: Task): string {
  const at = parse(task.place?.since);
  return Number.isNaN(now) || Number.isNaN(at) ? "" : shortSpan(now - at);
}

// 有開始時間 ＝ 派工記了目前這一站的開始時間，而且它不早於這一站狀態標籤貼上的時間。
function runningItems(running: Task[], now: number, runs: StandingRuns | null | undefined): CardItem[] {
  if (runs === null || runs === undefined || !runs.ok || Number.isNaN(now)) return [];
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

// ---- 有輔機時的進行中卡（specs/multi-machine design 第 6 節 Boundary 2）----

export interface MachinePart {
  key: string;
  text: string;
  // 連不上：紅字。
  bad: boolean;
}

// n 是這一台列在卡上的筆數。由上往下第一個成立的。
function partOf(m: MachineRow, n: number): MachinePart {
  const say = (word: string, bad = false): MachinePart => ({ key: m.key, text: machineText(m.label, word), bad });
  if (m.state === "lost") return say("連不上", true);
  if (m.state === "loading") return say("讀取中");
  if (m.state === "unreadable") return say("讀取失敗");
  if (m.slots === 0 && n === 0 && (m.running ?? 0) === 0) return say("不派工");
  return { key: m.key, text: `${m.label} ${n}`, bad: false };
}

// 連不上那幾台的任務與位子都不算。不在 machines.tasks 的任務算主機。
function byMachine(running: Task[], machines: MachinesResponse): { kept: Task[]; max: number | null; parts: MachinePart[] } {
  const at = new Map(machines.tasks.map((t) => [t.task, t.machine]));
  const keyOf = (t: Task): string => at.get(t.number) ?? "main";
  const counted = machines.machines.filter((m) => m.state !== "lost");
  const keys = new Set(counted.map((m) => m.key));
  const kept = running.filter((t) => keys.has(keyOf(t)));
  // 任一台讀不到位子數就不寫上限。
  const max = counted.reduce<number | null>((sum, m) => (sum === null || m.slots === null ? null : sum + m.slots), 0);
  const parts = machines.machines.map((m) => partOf(m, kept.filter((t) => keyOf(t) === m.key).length));
  return { kept, max: validMax(max), parts };
}

// relations 沒給就當作還沒讀：要等擋住者的站，排隊的任務不算待派工。
export function computeCards(
  all: Task[],
  now: string,
  runs: StandingRuns | null | undefined,
  relations: RelationsInput = { phase: "loading" },
  handling: HandlingCtx = NO_HANDLING_CTX,
  // 已送出的卡。不列、也不算進待決定卡，跟右欄列表同一個判法。
  held: HeldCards = new Map(),
  // null 與空清單都是單台。
  machines: MachinesResponse | null = null,
): Card[] {
  const t = parse(now);
  // 不在等廠主的外迴圈任務，五張卡都不列。
  const tasks = all.filter(listable);
  const open = tasks.filter((x) => x.state === "open" && x.place !== null);
  const waiting = waitingTasks(tasks).filter((x) => !isSentCard(x, held));
  const allRunning = open.filter((x) => x.place?.state === "running");
  const split = machines === null || machines.machines.length === 0 ? null : byMachine(allRunning, machines);
  const running = split?.kept ?? allRunning;
  // 待派工只算 free：等待中、關聯未知、關係還沒讀的都不算。與產線圖同一份分類。
  const kinds = classifyQueued(tasks, relations);
  const queued = open.filter((x) => kinds.get(x.number)?.kind === "free");
  const queuedCounts = countsOf(kinds);
  const major = tasks.filter((x) => x.state === "open" && (x.severity.level === "major" || x.severity.level === "important"));
  const isMajor = (x: Task): boolean => x.severity.level === "major";

  const waitingItems = [...waiting].sort(compareWaiting(handling)).map((x) => ({
    ...itemOf(x, sinceSpan(t, x), taskHref(x)),
    auto: taskHandling(x, handling) === "auto",
    ...(isQueueChecking(x) ? { checking: true } : {}),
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
      ...itemOf(x, x.place === null ? "—" : asksOwner(x) ? "決定" : x.place.box, taskHref(x)),
      mark: markOf(x),
    }));
  const runningList = runningItems(running, t, runs);
  const queuedItems = [...queued].sort(bySince).map((x) => itemOf(x, sinceSpan(t, x), `#/task/${x.number}`));

  return [
    {
      key: "waiting",
      label: "待決定",
      // 合併佇列還沒定的照樣列在 items，不算進筆數。
      count: waiting.filter((x) => !isQueueChecking(x)).length,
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
      failed: runs === null || (runs !== undefined && !runs.ok),
      loading: runs === undefined,
      max: split === null ? validMax(runs?.max) : split.max,
      ...(split === null ? {} : { machines: split.parts }),
      blocked: 0,
      blockedPending: false,
      queuedFree: 0,
      slow: runs === null || runs === undefined || !runs.ok ? null : runningList.filter((i) => i.alert).length,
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
  ];
}
