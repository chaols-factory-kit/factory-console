// 失敗前最後的動作放幾個（Triage.tsx 的失敗畫面用）。
// 執行紀錄本身一律用 RunCalls，最多畫最近 12 列，沒有退回線。
// （specs/task-run-log/design.md B5）
export const RECENT_CALLS = 5;
