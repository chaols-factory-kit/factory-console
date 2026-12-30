// 合併佇列的型別與判斷。純函式，前後端同一份。
import type { PullRequest } from "./model.ts";

// 「一輪」：派工靠 cron 叫醒，factory.json 的 dispatch.poll 宣告的不是間隔，所以取 30 分鐘。
// 猜錯只改這一個值（design.md 第 11 節）。
export const ROUND_MS = 30 * 60 * 1000;

export interface QueueEntry {
  pull: number;
  position: number;
  state: string;
  // 排進佇列的時間。
  enqueued_at?: string | null;
}

// 合併佇列的檢查平常跑幾分鐘。
export interface TypicalMinutes {
  min: number;
  max: number;
}

export type QueueState =
  | { status: "ok"; entries: QueueEntry[]; typical?: TypicalMinutes | null }
  | { status: "off" }
  | { status: "unreadable"; reason: string };

// 吃新的在前的毫秒清單。不到 1 分鐘的當成只加文件，丟掉；取前 20 個，少於 5 個算不出來；
// 回中間八成的範圍，各自四捨五入到分鐘。
export function typicalMinutes(durationsMs: number[]): TypicalMinutes | null {
  const recent = durationsMs.filter((ms) => ms >= 60_000).slice(0, 20);
  const n = recent.length;
  if (n < 5) return null;
  recent.sort((a, b) => a - b);
  // 第幾個（從 1 數）。先乘再除，避開 0.1 與 0.9 的浮點誤差。
  const at = (tenths: number): number => Math.round((recent[Math.ceil((tenths * n) / 10) - 1] as number) / 60_000);
  return { min: at(1), max: at(9) };
}

export interface QueueEvent {
  at: string;
  kind: "enqueued" | "removed";
  reason: string | null;
  ci_url: string | null;
}

export type QueueTrail =
  // merged_at：讀經過的那一刻 PR 已經合併才有。
  | { status: "ok"; events: QueueEvent[]; enqueued: number; removed: number; merged_at?: string }
  | { status: "unreadable"; reason: string };

// PR 開著、而且排在合併佇列裡。
export function isQueued(task: { pulls: Pick<PullRequest, "state" | "queue">[] }): boolean {
  return task.pulls.some((p) => p.state === "open" && p.queue != null);
}

function latest(events: QueueEvent[]): QueueEvent | undefined {
  let best: QueueEvent | undefined;
  for (const e of events) if (!best || Date.parse(e.at) >= Date.parse(best.at)) best = e;
  return best;
}

export interface KickedInput {
  pullOpen: boolean;
  events: QueueEvent[];
}

// 最近一次事件是被移出、PR 還開著、而且超過一輪沒有人重新送進去。剛好一輪不算。
export function kickedWithoutOwner(input: KickedInput, now: number): boolean {
  if (!input.pullOpen) return false;
  const last = latest(input.events);
  if (!last || last.kind !== "removed") return false;
  const at = Date.parse(last.at);
  if (Number.isNaN(at)) return false;
  return now - at > ROUND_MS;
}

export type Moving =
  | { kind: "moving"; who: "派工" | "GitHub CI" | "合併佇列"; text: string; since: string | null }
  | { kind: "owner"; reason: string }
  | { kind: "unreadable"; reason: string };

export interface MovingInput {
  // 讀佇列清單或 CI 的結果。unreadable 優先於一切。
  unreadable?: string;
  // 這個 PR 在佇列裡的項目。不在是 null。
  entry: { position: number; state: string } | null;
  // 進入佇列的時間（entry 的起點）。
  entrySince?: string | null;
  // 最近一次被移出而且 merge group 的 CI 還沒停。
  removedCiRunning?: { since: string | null };
  // CI 被取消、派工重新送進去。n 是這是第幾次送進去。
  requeuedAfterCancel?: { n: number; since: string | null };
  // PR 落後預設分支（mergeable_state 為 behind）。
  behind?: { since: string | null };
  // 還開著的擋住者。
  openBlockers: number[];
  // PR 自己的檢查正在 GitHub CI 上跑。
  checksRunning?: { since: string | null };
  // 派工的下一輪會處理這一筆。
  nextRound?: { since: string | null };
  // 以上都沒有時，等廠主的理由。
  ownerReason: string;
}

// 依 Requirement 2 的順序：讀不到 → 在佇列（排隊／重跑）→ 被移出且 CI 還沒停 → 被取消重新送進 →
// 落後 main → 等別筆 → 檢查在跑 → 下一輪 → 等廠主。
export function whoIsMoving(input: MovingInput): Moving {
  if (input.unreadable !== undefined) return { kind: "unreadable", reason: input.unreadable };
  if (input.entry) {
    const since = input.entrySince ?? null;
    if (input.entry.state === "QUEUED") {
      return { kind: "moving", who: "合併佇列", text: `合併佇列：排隊，第 ${input.entry.position} 位`, since };
    }
    return {
      kind: "moving",
      who: "GitHub CI",
      text: "GitHub CI：在佇列裡拿 main 加上這一筆重跑",
      since,
    };
  }
  if (input.removedCiRunning) {
    return {
      kind: "moving",
      who: "派工",
      text: "派工：被移出佇列，等 CI 停下來",
      since: input.removedCiRunning.since,
    };
  }
  if (input.requeuedAfterCancel) {
    return {
      kind: "moving",
      who: "派工",
      text: `派工：CI 被取消，重新送進佇列（第 ${input.requeuedAfterCancel.n} 次）`,
      since: input.requeuedAfterCancel.since,
    };
  }
  if (input.behind) {
    return { kind: "moving", who: "派工", text: "派工：讓 PR 跟上 main", since: input.behind.since };
  }
  if (input.openBlockers.length > 0) {
    return {
      kind: "moving",
      who: "派工",
      text: `派工：等 ${input.openBlockers.map((n) => `#${n}`).join("、")} 先合併`,
      since: input.nextRound?.since ?? null,
    };
  }
  if (input.checksRunning) {
    return {
      kind: "moving",
      who: "GitHub CI",
      text: "GitHub CI：跑 PR 的檢查",
      since: input.checksRunning.since,
    };
  }
  if (input.nextRound) {
    return {
      kind: "moving",
      who: "派工",
      text: "派工：下一輪處理這一筆",
      since: input.nextRound.since,
    };
  }
  return { kind: "owner", reason: input.ownerReason };
}
