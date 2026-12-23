# 實作任務 — running-log-timing-flaky

- [x] 1. 量測工具
- [x] 1.1 新增重畫量測工具與單元測試
  - 新增 `src/web/task/stations/renderCost.ts`：`SAMPLES`、`REF_CALIB_MS`、`calibrateMs`、`minOf`、`normalizedMs`，介面照 design 6.1
  - `REF_CALIB_MS` 在機器閒置時量 `calibrateMs()` 取得，註解寫怎麼量的；PR 內文寫量到的範圍
  - 新增 `src/web/task/stations/renderCost.test.ts`：取最小值、換算、工作量加倍會紅，三組測試照 design 第 9 節
  - 可觀察完成狀態：`npm test` 跑 `renderCost.test.ts` 全綠；「前幾次被拉長，`minOf` 仍回最小值」「量到的毫秒與校準同乘 3，換算後相同」「做 2W 份計算的換算值大於 W 的 1.7 倍」三個測試都在；`runs` 小於 1 時 `minOf` 丟錯，有測試；整套 CI 綠，兩支舊測試沒動
  - _Requirements: 1.1, 1.2, 2.1_
  - _Boundary: 量測工具_

- [x] 2. 兩支測試改用
- [x] 2.1 兩支重畫時間測試改用量測工具
  - _偏離原計畫：驗收寫「把重畫的列畫兩倍時兩支測試都紅」，實測畫兩倍換算後只有約 33–35 毫秒，離上限 100 還遠，不會紅；上限不能動，所以改成畫到十倍（換算後約 137 毫秒）才紅，做完已還原。_
  - 改 `runningLog.cost.test.tsx` 與 `StationRunningLog.budget.test.tsx` 的重畫時間那一條：每次量之前把畫面還原到 n-1 個動作，再接上第 n 個，用 `minOf(SAMPLES, …)` 取最小，`calibrateMs()` 與 `normalizedMs` 換算，跟 `RERENDER_BUDGET_MS` 比
  - `.run-call` 數量檢查、1 MB 檢查、請求預算測試不動；`RERENDER_BUDGET_MS`、`RUNNING_LOG_FALLBACK_AT` 不動
  - `console.info` 印原始毫秒、校準毫秒、換算後毫秒
  - 可觀察完成狀態：兩支測試裡找不到「單次 `performance.now()` 差直接 `toBeLessThanOrEqual(RERENDER_BUDGET_MS)`」的寫法；兩條重畫時間測試仍在 `npm test` 裡、沒有 skip；兩支檔案連跑 20 次全綠，整套 `npm test` 並行跑一次全綠，結果寫進 PR 內文；PR 內文寫明正常換算值不超過上限的 60%，並寫明手動把重畫的列畫兩倍時兩支測試都紅（做完已還原）
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 兩支測試改用_

## 跟別的規格重疊

沒有。design 第 5 節四個檔案，其他還沒做完的規格都沒有列到。
