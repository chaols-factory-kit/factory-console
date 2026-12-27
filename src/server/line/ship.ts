// 合併過、還沒關的任務「上線到哪」。純函式。條件與代號清單見 specs/merged-awaiting-ship/design.md 第 6 節 B。
import type { ShipState, Station, WaitingNote } from "../../shared/model.ts";
import type { PullInfo } from "../source/types.ts";

// 合併之後派工寫得出、而且要廠主動手的代號。派工新增這一種代號時要補進來，不然會寫「等上線」。
// evidence、held 故意不列：合併之後還寫得出它們的，只有合併前就開始、合併後才寫完的那一輪派工。
export const SHIP_FAILED_CODES: readonly string[] = [
  "pr-missing",
  "advanced-stuck",
  "worker-failed",
  "worker-stopped",
  "station-full",
  "declarations",
  "main-diverged",
];

// 開著、只帶 fac-evidence、PR 已合併而且沒有開著的。兩個以上的 PR 是異常，不算（已關閉沒合併的不數）。
export function isMergedAwaiting(state: "open" | "closed", statusLabels: string[], pulls: PullInfo[]): boolean {
  if (state !== "open") return false;
  if (statusLabels.length !== 1 || statusLabels[0] !== "fac-evidence") return false;
  const counted = pulls.filter((p) => p.state === "open" || p.state === "merged");
  return counted.length === 1 && counted[0]?.state === "merged";
}

export interface ShipInput {
  state: "open" | "closed";
  statusLabels: string[];
  // 已經對好這筆任務的 PR（見 pull.ts 的 matchPulls）。
  pulls: PullInfo[];
  // 這筆任務在 dispatch-running.json 裡。
  running: boolean;
  // 在跑的是哪一站。讀不出來是 undefined。
  runningStation: Station | undefined;
  // 過了標籤比對的派工等待紀錄。
  note: WaitingNote | undefined;
}

export interface Ship {
  state: ShipState;
  // PR 合併的時間。沒有是 null。
  merged_at: string | null;
}

// 紀錄晚於合併時間才算。少任何一個時間都比不出來，不算。
function failed(note: WaitingNote | undefined, mergedAt: string | null): boolean {
  if (note === undefined || !SHIP_FAILED_CODES.includes(note.code)) return false;
  return Date.parse(note.at ?? "") > Date.parse(mergedAt ?? "");
}

// 不是已合併的任務回 undefined。
export function shipOf(i: ShipInput): Ship | undefined {
  if (!isMergedAwaiting(i.state, i.statusLabels, i.pulls)) return undefined;
  const mergedAt = i.pulls.find((p) => p.state === "merged")?.merged_at ?? null;
  // 在跑蓋過失敗。在跑的是別的站不算上線中。
  if (i.running && (i.runningStation === undefined || i.runningStation === "上線")) return { state: "running", merged_at: mergedAt };
  return { state: failed(i.note, mergedAt) ? "failed" : "waiting", merged_at: mergedAt };
}
