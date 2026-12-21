# 設計文件 — errors-by-time

## 1. Overview

`errorsReport`（`src/server/monitor-log/summarize.ts`）多回三格：`by_time`、`first_5xx_at`、`last_5xx_at`。只數狀態碼 500 到 599 的行，依每 5 分鐘一組分。既有欄位不動。承接 `specs/errors-by-route/`，同一個函式、同一個 5xx 條件。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 5xx 依 5 分鐘分組，每組帶路徑樣板次數 | 查那 13 次 502 的原因 |
| 5xx 最早與最晚的時間 | 改日誌欄位、改 `traffic`、改 `monitor.sources` |
| 各組次數總和等於 `server_errors` | 改 `docs/known-errors.md` |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| B1: errors 時間分組 | `errorsReport` 加三格，並補測試 |

只有一塊。改動在一個函式裡，拆開沒有意義。

## 4. Architecture

`summarize` 讀日誌並濾出窗內合格行。`errorsReport` 一次走過這些行。本來就判斷 5xx 來數 `server_errors`，同一個條件下多做分組與取最小、最大時間。`cli.ts` 把回傳值整份印成 JSON，不用改。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/monitor-log/summarize.ts` | 改：`errorsReport` 加 `by_time`、`first_5xx_at`、`last_5xx_at` |
| `src/server/monitor-log/summarize.test.ts` | 改：補測試 |

## 6. Components & Interfaces

### B1: errorsReport — Full Block

回傳型別多三格：

| 欄位 | 型別 | 從哪來 |
|---|---|---|
| `by_time` | `Array<{ start: string; count: number; by_route: Record<string, number> }>` | `MonitorLogLine.t`（`record.ts` 已有，ISO 8601 UTC）與 `MonitorLogLine.path`（已是路徑樣板或 `(其他)`）。組起點 = `Date.parse(t)` 往下取整到 5 分鐘（300000 毫秒）的倍數，再轉 `toISOString()` |
| `first_5xx_at` | `string \| null` | 5xx 行 `t` 的最小值，轉 `toISOString()` |
| `last_5xx_at` | `string \| null` | 5xx 行 `t` 的最大值，轉 `toISOString()` |

邊界條件：

| 情況 | 結果 |
|---|---|
| 一行是 5xx | `server_errors` 加一，所屬組的 `count` 與 `by_route[path]` 加一，更新最早與最晚 |
| 一行有 `kind` 但狀態碼不是 5xx | 只進 `exceptions` 與 `by_kind`，不進新的三格 |
| 窗內沒有 5xx | `by_time` 是 `[]`，兩個時間是 `null` |
| 日誌不存在 | `s.lines` 是空的，同上，`log` 照舊是 `missing` |
| 兩組之間沒有 5xx | 不列那幾組 |
| 輸出順序 | `by_time` 依 `start` 由早到晚 |
| 既有欄位 | 名稱與意思不動 |

`path` 在寫入日誌時就已正規化成樣板（`monitor-log` Requirement 1），這裡不另外處理，所以不會有任務編號或查詢參數。`by_time` 只放組起點、次數、樣板。

## 7. Data Models

沒有新的資料。日誌行的四個欄位不動。

## 8. System Flows

監控站執行 `errors` 命令，命令讀日誌，`summarize` 濾出窗內合格行，`errorsReport` 走過一次，JSON 印到 stdout。

頻率：監控站每輪一次。一次做多少事：讀一份日誌（`readTextCached`）並走一次，新增的工作是每個 5xx 多一次取整與兩次累加。沒有輪詢，也沒有每次請求都跑的路由，不用請求預算的測試。

## 9. Testing Strategy

在 `summarize.test.ts` 補：

- 5xx 落在同一個 5 分鐘內與跨兩組：組數與每組 `count`、`by_route` 對。
- 組邊界：剛好在 5 分鐘整點的那一行屬於新的一組。
- 各組 `count` 總和等於 `server_errors`。
- 混有 4xx、2xx 與只有 `kind` 的行：不進 `by_time`。
- `first_5xx_at` 與 `last_5xx_at` 是 5xx 行的最小與最大時間。
- 窗內沒有 5xx、日誌不存在：`by_time` 是 `[]`，兩個時間是 `null`。
- 既有欄位的斷言不改。

## 10. Integration & Migration Notes

只加欄位。`fac-monitor` 讀既有欄位的方式不變。沒有遷移。

## 11. Open Questions / Risks

沒有。分組寬度與時間格式已在 requirements 照建議定了。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 加 `by_time`，每 5 分鐘一組 | B1 errorsReport |
| 1.2 每組帶起點與路徑樣板次數 | B1 `by_time` 的 `start`、`by_route` |
| 1.3 各組次數總和等於 `server_errors` | B1，同一個 5xx 條件 |
| 1.4 加最早與最晚時間 | B1 `first_5xx_at`、`last_5xx_at` |
| 1.5 沒有 5xx 時是空陣列與空值 | B1 邊界條件 |
| 1.6 日誌不存在時是空陣列 | B1 邊界條件 |
| 1.7 既有欄位不動 | B1 邊界條件 |
| 1.8 只含時間與路徑樣板 | B1，`path` 來自日誌，已是樣板 |
