# 技術設計 — running-log-timing-flaky

## 1. Overview

兩支測試現在量一次真實毫秒數，跟固定的 100 毫秒比。機器忙，同一份工作量到的毫秒數就變大，所以誤紅。

改法：量法換掉，上限的意思不變。

1. 一次重畫連量 5 次，取最小的一次。偶發的忙只會讓某幾次變慢，最小值不受影響。
2. 同一個測試裡、同一時刻，再量一段固定的、與元件無關的計算（校準），一樣取最小值。機器整體變慢時，校準與重畫一起變慢。
3. 把重畫的毫秒數換算成「參考機器上的毫秒」：`換算後 = 重畫毫秒 × 參考校準毫秒 ÷ 這次校準毫秒`，再跟 `RERENDER_BUDGET_MS` 比。

採用建議之事項：requirements 寫的建議是「跟同一次測試裡的基準比」。選了這一種（校準基準），沒選改量工作量：重畫的 DOM 變動數只算得到新增的那一列，工作量加倍抓不到。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 機器忙不誤紅；工作量加倍照樣紅；兩支測試不刪不跳過 |
| Non-Goals | 改 `RERENDER_BUDGET_MS`、`RUNNING_LOG_FALLBACK_AT` 的值；改產品畫面；改請求預算測試與 1 MB 檢查；改別的檔案的計時測試 |

## 3. Boundary Commitments

| Boundary | 做什麼 |
|---|---|
| 量測工具 | 新增一個測試用的小模組，提供「取最小值的重畫量測」「校準」「換算」，自帶單元測試（含「工作量加倍會紅」） |
| 兩支測試改用 | `runningLog.cost.test.tsx` 與 `StationRunningLog.budget.test.tsx` 的重畫時間那一條改用上面的工具。等量測工具先合併 |

## 4. Architecture

純測試改動。產品程式不動。`runningLog.ts` 的常數照舊，只有測試讀它。

量測工具不碰 React：它收一個「做一次重畫並回傳」的函式，每次量之前由呼叫端把畫面還原到「n-1 個動作」。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/stations/renderCost.ts` | 新增。量測工具 |
| `src/web/task/stations/renderCost.test.ts` | 新增。工具的單元測試 |
| `src/web/task/stations/runningLog.cost.test.tsx` | 改。重畫時間那一條 |
| `src/web/task/stations/StationRunningLog.budget.test.tsx` | 改。重畫時間那一條 |

## 6. Components & Interfaces

### 6.1 量測工具（Full Block）

| 介面 | 意思 |
|---|---|
| `calibrateMs(): number` | 跑一段固定的、與元件無關的計算（例如對固定字串做固定次數的序列化與雜湊式迴圈），連跑 5 次，回傳最小毫秒。不得小於 0.05，避免除以接近 0 |
| `minOf(runs: number, run: () => Promise<number>): Promise<number>` | 呼叫 `run` 共 `runs` 次，每次回傳一次毫秒數，回傳最小的 |
| `normalizedMs(measuredMs: number, calibMs: number): number` | `measuredMs × REF_CALIB_MS ÷ calibMs` |
| `REF_CALIB_MS` | 常數。實作者在機器閒置時量 `calibrateMs()` 取得，寫在檔案裡並附註解說明怎麼量的 |

邊界條件：
- `runs` 小於 1 就丟錯。
- 校準與重畫要在同一個測試裡、前後相鄰量，不要事先量一次存起來。
- 5 次的次數寫成常數 `SAMPLES`，兩支測試共用。

### 6.2 兩支測試（Summary Only）

每支測試的流程：渲染 n-1 個動作；用 `minOf(SAMPLES, …)` 量「還原到 n-1、再接上第 n 個」那一次重畫的毫秒；`calibrateMs()`；`normalizedMs` 之後跟 `RERENDER_BUDGET_MS` 比。`.run-call` 數量檢查照舊。`console.info` 印出原始毫秒、校準毫秒、換算後毫秒，寫進 PR 內文。

沒有畫面。上面沒有欄位要從哪來的問題（4.4 不適用）。

## 7. Data Models

沒有新資料。常數：`SAMPLES = 5`、`REF_CALIB_MS`（實作者量）。

## 8. System Flows

測試開跑一次：校準 5 次加重畫 5 次，各自是一次渲染或一小段計算。只在測試時跑，沒有輪詢、計時器或請求。

## 9. Testing Strategy

| 要驗什麼 | 怎麼驗 |
|---|---|
| 負載不誤紅 | 工具的單元測試：餵一個「固定工作量、但前幾次被人為拉長」的假量測函式，`minOf` 取到最小值 |
| 校準換算 | 單元測試：同一份工作量，量到的毫秒與校準毫秒同時乘 3，換算後相同 |
| 工作量加倍照樣紅 | 單元測試：用工具量「做 W 份計算」與「做 2W 份計算」，換算後 2W 的值大於 W 的值的 1.7 倍。再寫一條：把 `RERENDER_BUDGET_MS` 對應的上限放到 W 的 1.5 倍，2W 超過上限。實作者在兩支測試內也各做一次「多畫一倍的列」的手動檢查，結果寫進 PR 內文（做完還原） |
| 上限不被放大 | 兩支測試不改 `RERENDER_BUDGET_MS`。實作者量到的正常換算值寫進 PR 內文，並寫明它不超過上限的 60%，這樣加倍必超過 |
| 連跑 20 次全綠 | 實作者把兩支檔案連跑 20 次，結果寫進 PR 內文；一次整套 `npm test` 並行也跑一次 |

## 10. Integration & Migration Notes

先合併量測工具，再改兩支測試。順序反過來，第二塊找不到工具。兩塊各自合併後 CI 都綠。

## 11. Open Questions / Risks

- 校準計算與 jsdom 重畫對機器負載的敏感度不一定成比例（例如記憶體壓力只影響其一）。最小值取樣把這個風險壓小，但不是零。風險：極端負載仍可能誤紅。接受，因為比現在的單次量測穩得多；若還是紅，下一輪調 `SAMPLES`。
- 參考校準值要在閒置機器上量。實作者機器若不閒置，值偏大、測試偏寬鬆。PR 內文寫量到的次數與範圍。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 並行跑不誤紅 | 6.1 `minOf`、`calibrateMs`、`normalizedMs`；6.2 兩支測試 |
| 1.2 不拿一次真實毫秒數直接比固定上限 | 6.1 `minOf` 與 `normalizedMs`；6.2 |
| 1.3 單獨連跑 20 次全綠 | 6.2；第 9 節最後一列 |
| 2.1 工作量加倍會紅 | 6.1；第 9 節「工作量加倍照樣紅」 |
| 2.2 照舊檢查 `.run-call` 數量 | 6.2 |
| 2.3 留在 `npm test` 裡 | 6.2；5 節檔案清單沒有刪除或跳過 |
| 2.4 上限不放大 | 第 2 節 Non-Goals；第 9 節「上限不被放大」 |

## 跟別的規格重疊

沒有檔案重疊。查過其他還沒做完的規格，沒有碰上面四個檔案的。
