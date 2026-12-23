# 實作任務 — task-stepper-implement

- [x] 1. A. PR 留言進 PR 細節
- [x] 1.1 `PullDetail` 加 `round_notes`，伺服器讀 PR 留言
  - `src/shared/pull-detail.ts` 加 `round_notes: { body; at }[]`
  - `getPullDetail` 多讀 PR 的留言，只收第一行標題是「這一輪改了什麼」的，由舊到新；只回 `body` 與 `at`
  - `seed.ts` 與 `seed/pull-details.json` 補 #2470 的兩輪
  - _偏離原計畫：初始資料裡還沒有 #2470 這一筆任務與它的 PR（第 3 塊才補）。這一塊先把兩輪的留言放在 PR 211 的細節，第 3 塊把任務與 PR 211 連起來_
  - 可觀察完成狀態：測試看得到：標題對的留言進 `round_notes`、其他留言與留言者帳號不出現、讀失敗整個回 `unreadable`；初始資料的 #2470 回兩則
  - _Requirements: 3.2_
  - _Boundary: A. PR 留言進 PR 細節_

- [x] 2. B. 實作站歷史
- [x] 2.1 純函式 `implementSteps`
  - 新增 `src/web/task/stations/implementSteps.ts` 與測試
  - 照 design 6.2：以 `fac-ready` 切輪、第 2 輪起有「退回原因」、沒有 PR 不畫 PR 步驟
  - 可觀察完成狀態：測試看得到：#2470 第 1 輪是待派工、執行紀錄、PR，第 2 輪是退回原因、待派工、執行紀錄、PR；沒有退回的任務沒有「退回原因」；找不到退回那一則時不畫該步；沒有任何輪時回空清單；沒有站名註記的留言不進來
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 2.1, 2.3, 3.3_
  - _Boundary: B. 實作站歷史_

- [x] 3. C. 實作站接上
- [x] 3.1 重寫 `Implement.tsx` 用 `Stepper`
  - 用 `implementSteps` 與 `usePullDetail`，四種步驟內容照 design 6.3；右欄與「子任務」不動
  - `seed/issues.json`、`seed/timeline/rounds.jsonl` 補 #2470 實作站兩輪與「派工退回實作」那一則；`scripts/seed-verify.mjs` 涵蓋它
  - 跟著改 `stations.test.tsx`、`stationSwitch.test.tsx`
  - 請求預算測試：收合的步驟一段時間內打紀錄路由 0 次、PR 細節一個任務一次
  - _偏離原計畫：(1) 目前這一步在跑時用既有的 `StationRunningLog`，不用 `Triage.tsx` 的 `Running`（它寫死分辨站的平常時間），並預設展開；失敗與做完的用匯出的 `DoneRun`，不用 `Failed`（它帶分辨站的按鈕）。(2) `seed/timeline/rounds.jsonl` 是腳本產生的用量時間線，不放任務的輪列，沒有動；輪列在 `seed/run-logs/index.json`。(3) `implementSteps` 的退回判斷跳過第一行的站名註記，真的派工留言都有那一行_
  - 可觀察完成狀態：測試看得到：預設只有最後一步展開；第 2 輪退回原因展開是那一則全文；第 1 輪 PR 是一行加說明全文；第 2 輪 PR 是一行加「這一輪改了什麼」，沒有留言時寫「這一輪沒有寫改了什麼。」；右欄與其他站的測試不變；請求預算不超過上限
  - 驗證站證據：用初始資料的 #2470，錄實作站中欄預設一張、展開第 2 輪退回原因一張
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3_
  - _Boundary: C. 實作站接上_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2491 task-stepper-review | 不是，只是改同一個檔案（`stations.test.tsx`、`seed/issues.json`、`scripts/seed-verify.mjs`） | 不用等 |
| #2489 task-stepper-spec | 不是，只是改同一個檔案（`github.ts`、`seed.ts`、`stationSwitch.test.tsx`、`seed/issues.json`、`scripts/seed-verify.mjs`）。它加讀 commit 清單與 blob 的方法，這一份加 `getPullDetail` 的 PR 留言，加的不是同一個東西 | 不用等 |
| #2493 ship-stepper | 不是，只是改同一個檔案（`stations.test.tsx`、`seed/issues.json`、`scripts/seed-verify.mjs`） | 不用等 |
