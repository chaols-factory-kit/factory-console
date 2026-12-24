# 實作任務 — review-clean-at-gate

- [x] 1. 預覽初始資料
- [x] 1.1 補四種任務進初始資料，並登記情境
  - `seed/issues.json` 補四筆任務，編號各挑沒用過的 9 開頭編號，不撞 #2468 那一份規格加的：
    1. 子任務沒有模式標籤、主任務帶 `fac-gate-engineer`、子任務帶 `fac-review-clean`、沒有 `fac-gate-reviewed`（#2565 的形狀，主任務也要在初始資料裡）
    2. 同上，但已貼 `fac-gate-reviewed`
    3. 帶 `fac-review-clean`，實際生效的審查那一格是自動（先讀 `seed/factory/` 的預設；預設是停就改用 `fac-gate-general` 的任務）
    4. 帶 `fac-review-flagged`
  - `.factory/contract.json` 的 `preview.scenarios` 登記這四筆：`name`、`how`、`from`
  - 可觀察完成狀態：`npm run seed:verify` 通過；`preview.scenarios` 多出四條，每一條的 `how` 指到初始資料裡真的存在的那一筆；四筆任務的標籤組合如上
  - 可觀察完成狀態：這一塊只改 `seed/` 與 `contract.json`，沒有可操作的畫面。驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.3, 1.4, 2.1, 3.1, 3.2_
  - _Boundary: 預覽初始資料_

- [x] 2. 會停的 clean 改放審查關卡
- [x] 2.1 新增共用判法與套用函式
  - 新增 `src/shared/review-stop.ts`：`isReviewStopping`（設計 6.1 四個條件，讀不出設定回 `false`）、`applyReviewStop`（設計 6.2，不符合的回傳原物件）
  - 新增 `src/shared/review-stop.test.ts`：#2565 的形狀、子任務自己有模式標籤蓋過主任務、貼了 `fac-gate-reviewed`、審查那一格是自動（沒標籤照預設）、`fac-review-flagged`、設定 `status` 不是 `ok`、沒有 `reviewed_label`、`place.state` 是 `running`、`place` 是 `null`、空清單
  - 可觀察完成狀態：上述每一種情況在 `review-stop.test.ts` 各有一個測試且通過；不符合的任務回傳的物件與輸入是同一個參考；空清單回空清單
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 3.1, 3.2, 3.3_
  - _Boundary: 會停的 clean 改放審查關卡_
- [x] 2.2 套用在任務清單，決定頁改用同一個判法
  - _偏離原計畫：決定頁原本把 clean 與 flagged 都算「審查結果」，所以 `isReviewStopping` 多收一個可選的第四個參數（預設只算 clean），另匯出 `reviewCellStops`、`reviewSeen` 給決定頁拿掉已看過的那些；行為不變_
  - `src/web/state/useHandlingCtx.ts` 新增 `usePlacedTasks`：依任務清單、設定、關係，設定沒讀到就原樣回傳
  - `src/web/App.tsx`：給產線圖、任務頁、首頁狀態卡、手機版清單用的每一份任務清單（含直接開的任務頁那一份 `taskPageTasks`）都過 `usePlacedTasks`
  - `src/web/decide/queue.ts`：`waitingOnOwner` 判斷「會停且還沒看過」改呼叫 `isReviewStopping`，行為不變
  - 可觀察完成狀態：一致性測試：同一份清單裡符合條件的那一筆，產線圖的框、任務頁、首頁狀態卡、手機版清單、決定頁都把它算在待決定，沒有一處算在待派工
  - 可觀察完成狀態：決定頁原有的測試不改就通過；設定沒到時清單與現在相同
  - 可觀察完成狀態：請求預算測試：渲染一次過 `usePlacedTasks`，`fetch` 次數為 0
  - 可觀察完成狀態：`src/web/poll/mergeSlim.test.tsx` 與 `src/web/help/coverage.test.ts` 通過，沒有新增讀 `line.stations` 或 `line.edges` 的檔案
  - 驗證站證據：用第 1 塊登記的 #2565 形狀那一條情境，錄產線圖，該任務在審查關卡、待決定；同一筆再錄首頁狀態卡與任務頁
  - 驗證站證據：用已貼 `fac-gate-reviewed` 那一條情境，錄產線圖，該任務在驗證框、待派工
  - 驗證站證據：用審查那一格是自動那一條與 `fac-review-flagged` 那一條情境，各錄一張產線圖，位置與改之前相同
  - _Requirements: 1.4, 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: 會停的 clean 改放審查關卡_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2468 dock-too-tall | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`），任務編號各挑沒用過的 9 開頭編號 | 不用等 |
