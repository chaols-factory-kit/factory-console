# 實作任務 — station-running-log

- [x] 1. A. 共用的執行紀錄框與「這一站正在跑」判斷
- [x] 1.1 `stationRunning` 判斷
  - 新增 `src/web/task/stations/stationRunning.ts`：`stationRunning(task, key)`，現在站是 `key` 而且 `place.state` 是 `running` 才回 `true`；待派工、別站、`place` 為 `null` 回 `false`
  - 可觀察完成狀態：`stationRunning.test.ts` 對實作、審查、驗證各有跑、待派工、別站、`place` 為 `null` 的案例，結果與 design 6.1 的表一致
  - _Requirements: 1.1, 1.5, 1.6_
  - _Boundary: A. 共用的執行紀錄框與「這一站正在跑」判斷_
- [x] 1.2 `StationRunningLog` 元件
  - 新增 `src/web/task/stations/StationRunningLog.tsx`：取自 `share.live`，不發請求；沿用 `runningLogMode` 與 `RECENT_CALLS`；整份用既有的 `RunCalls`；框一定畫；不放按鈕
  - 可觀察完成狀態：元件測試涵蓋整份、超過退回線只有最近 5 個動作、`share` 為 `null` 與 `live` 讀取中時寫「讀取中」、沒動作寫「這一輪還沒有動作」、讀取失敗寫「讀取失敗：原因」且 `role="alert"`；框裡沒有按鈕；新讀回來多一個動作時舊動作的 DOM 節點沒有被換掉
  - 可觀察完成狀態：`StationRunningLog.budget.test.tsx` 數到的 `fetchRunRecord` 次數不比沒有中欄時多，超過寫死的上限就紅；300 個動作接上 1 個新動作的重畫時間超過 `RERENDER_BUDGET_MS` 就紅
  - 驗證：沒有可操作的畫面（元件還沒接上任何一站）
  - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - _Boundary: A. 共用的執行紀錄框與「這一站正在跑」判斷_

- [x] 2. B. 三站接上
- [x] 2.1 預覽有三站正在跑的初始資料
  - 檢查 `seed/` 有沒有實作、審查、驗證各一筆正在跑的任務，各帶一輪有動作的執行紀錄；少的補上，`seed:verify` 要涵蓋
  - 可觀察完成狀態：`seed:verify` 通過，而且載入後三站各有一筆 `place.state` 為 `running`、現在站對得上的任務；不改既有的 seed 任務
  - _偏離原計畫：新增的審查、驗證任務讓 `move-three` 變化檔的換框任務被擠出該框前 3 位，`seed:verify` 轉紅。改成：`seed/poll/move-three.json` 的 #164 套用後多帶 `fac-sev-important`，並把 `seed-verify.mjs` 該段的等級標籤補上 `fac-` 前綴（原本寫 `sev-`，對不到真的標籤）。既有的 seed 任務本身沒有改。_
  - _Requirements: 1.1_
  - _Boundary: B. 三站接上_
- [x] 2.2 三站正在跑時放執行紀錄框
  - `Implement`、`Review`、`Verify` 各多收 `share`；`stationRunning` 為真時在最上面放 `StationRunningLog`，下面的 PR 內容、風險說明、證據照舊；`TaskPage` 的 `Panel` 把 `share` 傳進去
  - 可觀察完成狀態：`stations.test.tsx` 對三站各有正在跑（框在最上面、下面內容還在）、沒在跑（沒有框、畫面與原來相同）、跑完（`live` 為 `null` 且不是 running，框消失）三條；簡單任務（沒有規格）與複雜任務畫面相同；右欄與手機頂端的測試不用改就過
  - 驗證站證據：預覽裡開實作、審查、驗證各一筆正在跑的任務，中欄最上面看得到執行紀錄一行一行接上來；動作很多的那一筆在框裡可以捲動
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 2.1_
  - _Boundary: B. 三站接上_

- [x] 3. C. 拿掉「沒有 PR」
- [x] 3.1 三站中欄不再單獨寫「沒有 PR」，空的時候寫「還沒有東西可看」
  - 實作站沒有 PR 時整個 PR 區塊不畫；審查、驗證站拿掉那一行；三站沒在跑、沒有 PR、也沒有退回原因或逐行讀 diff 的提示時，中欄寫「還沒有東西可看」（`data-part="station-empty"`）
  - 檢查 `Review.major.test.tsx` 與 `stations.test.tsx` 裡斷言「沒有 PR」的幾條，跟著改
  - 可觀察完成狀態：測試三站沒在跑、沒有 PR 時不含「沒有 PR」與「還沒有 PR」，含「還沒有東西可看」；有退回原因或 major 時不含「還沒有東西可看」；`InfoRail` 與 `MobileTaskHead` 的測試仍斷言「還沒有 PR」且不用改
  - 驗證站證據：預覽裡開一筆沒在跑、沒有 PR 的實作、審查、驗證任務，中欄寫「還沒有東西可看」，右欄仍寫「還沒有 PR」
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: C. 拿掉「沒有 PR」_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2380 task-right-decisions | 只是改同一個檔案（`TaskPage.tsx`），加的不是同一個東西。不用等 |
| #2381 task-full-history | 只是改同一個檔案（`TaskPage.tsx`），加的不是同一個東西。不用等 |
