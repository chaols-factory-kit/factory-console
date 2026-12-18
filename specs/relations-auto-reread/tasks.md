# 實作任務 — relations-auto-reread

- [x] 1. 重讀節奏
- [x] 1.1 間隔函式
  - 新增 `src/web/relations/backoff.ts` 的 `rereadDelayMs(failures, baseMs)` 與 `backoff.test.ts`
  - 可觀察完成狀態：測試顯示 0 次失敗回 `baseMs`；1、2、3 次失敗在 `baseMs` 為 10 秒時回 20、40、80 秒；超過 5 分鐘回 300 秒；`baseMs` 大於 300 秒時回 `baseMs`
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: 重讀節奏_
- [x] 1.2 輪詢跟隨的關係自己重讀
  - `useRelationsFollowPoll` 收 `{ paused, baseMs }`；失敗進退避、自己的計時器、讀到歸零、暫停與背景頁面不讀、卸載清計時器
  - `retry` 先留空殼（`failed`、`retrying`、`retry` 照舊回傳），讓這一塊合併後 `RetryBar` 與 CI 還是好的
  - 可觀察完成狀態：測試用假時鐘：連續失敗時依序在 20、40 秒重讀；讀到後下一次是 10 秒；`paused` 為真時請求數是 0，變回假後 10 秒內讀一次；`document.visibilityState` 不是 `visible` 時請求數是 0
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 2.3, 3.1, 3.2, 3.3, 5.1, 5.2_
  - _Boundary: 重讀節奏_
- [x] 1.3 已關任務的關係自己重讀
  - `useClosedRelations` 收 `{ paused, baseMs }`；重讀只送還沒讀到的編號；全部讀到就不排計時器
  - 可觀察完成狀態：測試：200 個編號、第二批失敗，重讀只送第二批的編號；全部讀到之後假時鐘再推 10 分鐘，請求數不增加；`key` 換了失敗次數歸零
  - _Requirements: 1.3, 2.1, 2.2, 3.1, 5.1, 5.2_
  - _Boundary: 重讀節奏_
- [x] 1.4 App 接上新參數與請求預算
  - `src/web/App.tsx` 把額度 `state === "out"` 當 `paused`、`poll.intervalMs` 當 `baseMs` 傳給兩個 hook；新增 `requestBudget.test.tsx`
  - 可觀察完成狀態：預算測試用假時鐘跑 10 分鐘、關係一直失敗，請求數不超過測試裡寫死的上限（約 8 次）；額度 `out` 期間請求數是 0
  - _Requirements: 3.1, 3.2, 5.1, 5.2_
  - _Boundary: 重讀節奏_

- [x] 2. 全站外框提示列
- [x] 2.1 提示列元件與判斷
  - 新增 `RelationsNoticeContext`（取代 `RelationsRetryContext`）、`RelationsBar`、`routeUsesRelations`、`computeRelationsNotice`，各附測試
  - 可觀察完成狀態：測試：`"failed"` 畫出「卡片上的先後順序可能不完整，會自動重讀」且元件裡沒有 `button`；`"loading"` 畫「讀取關係中」；`null` 不畫；六頁（桌機與手機）`routeUsesRelations` 回 true，其他頁回 false；`no-credential` 時 notice 是 `null`；額度暫停時 `failed` 仍是 `"failed"`
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 5.3_
  - _Boundary: 全站外框提示列_
- [x] 2.2 放進桌機與手機外框，拿掉各頁的
  - `Shell` 在內容之前畫 `RelationsBar`；`MobileBanners` 的 `RetryBar` 換成 `RelationsBar`；`App.tsx` 換 provider 並拿掉第 1 塊留的 `retry` 空殼；刪 `RetryBar.tsx`、`RelationNotice.tsx`；拿掉 `Home`、`History`、`MobileSpec`、`LineView`、`InfoRail`、`Relations` 裡的 `RetryBar`、`RelationNotice` 與 `History` 的關係提示字
  - 可觀察完成狀態：測試：`Shell` 與 `MobileBanners` 同一個 notice 畫出同一段文字；整個 `src/web` 底下找不到「重試」按鈕（關係用的）、「讀取關係中」「關係讀不到」「沒有憑證，讀不到關係」只出現在 `RelationsBar` 與測試；既有的 `RetryBar`、`RelationNotice` 測試已改或刪
  - _Requirements: 4.1, 4.5, 4.6_
  - _Boundary: 全站外框提示列_
- 驗證站證據：桌機與手機各一段，讓關係讀不到（預覽網址 `seed-fail=relations`），六頁頂上都是同一條、沒有按鈕

- [ ] 3. 名詞表
- [ ] 3.1 改 `CONTEXT.md` 兩句
  - 「相關」一節「關係還沒讀到時寫『關係還沒讀』」改成讀取中與讀不到都由全站外框的提示列說明；「退成一條平的清單並說明原因」改成不寫原因；其他句子不動
  - 可觀察完成狀態：`CONTEXT.md` 裡找不到「關係還沒讀」與「並說明原因」；第 356、488 行的「關聯讀取失敗」「占位塊」原樣還在
  - _Requirements: 6.1, 6.2, 6.3_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1747 task-reading | 不是，只是改同一個檔案 `src/web/task/InfoRail.tsx`（對方放 `ReadingToc`，這一份拿掉 `RelationNotice`） | 不用等 |
| #1748 task-run-record | 不是，只是改同一個檔案 `src/web/task/InfoRail.tsx`（對方加「執行紀錄」區，這一份拿掉 `RelationNotice`） | 不用等 |
