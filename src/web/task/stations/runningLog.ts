// 分辨站正在跑時，中欄放整份執行紀錄還是只放最近的動作。
// 退回線與兩個量測門檻寫在這裡；量測測試（runningLog.cost.test.tsx）超過門檻就紅。
// （specs/triage-running-log/design.md 6.2）

// 動作總數超過這個數字，中欄退回最近的動作。起點 300，量測結果見 PR 內文。
export const RUNNING_LOG_FALLBACK_AT = 300;

// 最近的動作放幾個。
export const RECENT_CALLS = 5;

// 300 個動作時，接上 1 個新動作那一次重畫的時間上限（毫秒，測試環境）。
export const RERENDER_BUDGET_MS = 100;

// 300 個動作的 record 序列化之後的大小上限（位元組）。
export const RECORD_BUDGET_BYTES = 1024 * 1024;

export type RunningLogMode = "full" | "recent";

// 剛好等於退回線仍放整份，多一個才退回。
export function runningLogMode(callCount: number): RunningLogMode {
  return callCount > RUNNING_LOG_FALLBACK_AT ? "recent" : "full";
}
