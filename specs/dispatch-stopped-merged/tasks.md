# 實作任務 — dispatch-stopped-merged

- [x] 1. 讀到合併時間
- [x] 1.1 PR 帶合併時間，停手留言比對
  - `PullInfo` 加選填 `merged_at`，`toPull` 填 GitHub 的 `merged_at`
  - `DispatchStopped` 加選填 `merged_at`
  - `findDispatchStopped` 多收 `pulls`，`toTask` 傳 `matched`
  - 有已合併、且合併時間晚於停手留言的 PR，就填最晚的那個時間；否則不填
  - 可觀察完成狀態：單元測試涵蓋「合併晚於留言填值、早於留言不填、沒有 PR 不填、時間壞掉不填、多個取最晚」；請求預算測試的次數跟改之前一樣
  - _Requirements: 1.1, 1.3, 1.4_
  - _Boundary: 讀到合併時間_
- [x] 1.2 預覽資料多一筆停手後已合併的任務
  - `seed/issues.json` 與 `seed/timeline/` 加一筆開著的任務：派工停手留言之後，有一個已合併的 PR
  - 可觀察完成狀態：用初始資料起預覽，伺服器回的那一筆任務帶 `dispatch_stopped.merged_at`
  - _Requirements: 1.1_
  - _Boundary: 讀到合併時間_

- [x] 2. 分法與顯示
- [x] 2.1 `taskHandling` 認合併時間
  - `dispatch_stopped` 有值而且沒有 `merged_at` 才回 owner；有 `merged_at` 往下照原本判斷
  - 可觀察完成狀態：單元測試涵蓋「有 `merged_at` 且設定自動回 auto；有 `merged_at` 但 `hold`、工人失敗、設定不是自動仍回 owner；沒有 `merged_at` 仍回 owner」；同一筆任務餵給首頁待決定卡、待決定頁、分頁標題數字、通知，結果一致
  - _Requirements: 1.2, 1.5, 1.6_
  - _Boundary: 分法與顯示_
- [x] 2.2 第三行寫「準備上線」，不顯示停手理由
  - `waitingLine`：auto 且 `dispatch_stopped.merged_at` 有值時，查不到對照就寫「準備上線」，包含沒有等待檔；排在佇列裡仍回 null
  - `noteText`：有 `merged_at` 不用停手理由
  - 可觀察完成狀態：單元測試涵蓋「代號 `merged` 與沒有等待檔都回準備上線、不出現停手理由、排在佇列裡回 null」
  - 驗證站證據：預覽裡那筆已合併的任務在自動決定那一區，第三行寫「準備上線」，不在親自決定
  - _Requirements: 2.1, 2.2, 2.3_
  - _Boundary: 分法與顯示_

- [x] 3. 名詞表
- [x] 3.1 `CONTEXT.md` 補合併之後的分法
  - 「親自決定」與「自動決定」各補一句：派工停手之後 PR 已合併、任務還沒關的那一筆不算親自決定，照原本的判斷分類
  - 可觀察完成狀態：`CONTEXT.md` 兩條都含那一句，且與原本「派工停手的那一筆算親自決定」的句子不矛盾
  - _Requirements: 3.1_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `dispatch-stopped-owner` | 不是，它已經完成，這一份改它建的檔案 | 不用等 |
