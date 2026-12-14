# 實作任務 — dispatch-stopped-owner

- [x] 1. 認得停手留言
- [x] 1.1 加 `findDispatchStopped` 與 `Task.dispatch_stopped`
  - 新增 `src/server/line/stopped.ts`，照 design 6.1 的五步驟
  - `src/shared/model.ts` 的 `Task` 加選填的 `dispatch_stopped`
  - `src/server/routes/read.ts` 的 `toTask` 呼叫它並填進 Task，任務已關掉不填
  - 可觀察完成狀態：單元測試涵蓋留言晚於標籤、早於標籤、多則取最新、作者不是派工帳號、開頭不對、`account` 為 `null`、沒有理由、理由很長被截斷；`toTask` 組一批任務時，GitHub 請求次數與檔案讀取次數跟改動前一樣（請求預算測試）；沒有停手留言的任務沒有這個欄位
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.3, 3.1, 3.2, 3.3_
  - _Boundary: 認得停手留言_

- [x] 2. 分法與顯示
- [x] 2.1 `taskHandling` 認 `dispatch_stopped`，說明那一句寫理由
  - `src/shared/handling.ts`：`isParked` 之後，`dispatch_stopped` 有值就回 owner
  - `src/web/state/AutoMark.tsx`：`noteText` 有 `dispatch_stopped` 時 `what` 寫理由，沒有理由寫「派工停手，等你」
  - 可觀察完成狀態：單元測試中，設定為自動、帶 `dispatch_stopped` 的任務被判 owner，畫面不出現「等派工」；首頁待決定卡、待決定頁、分頁標題數字、通知各一條測試，同一筆任務都算親自決定；沒有該欄位的任務判斷與改動前一樣
  - 驗證站證據：預覽的待決定頁，停手那一筆在親自決定那一段，右邊寫出理由
  - _Requirements: 1.1, 1.5, 2.1, 2.2, 2.4_
  - _Boundary: 分法與顯示_

- [x] 3. 預覽資料
- [x] 3.1 初始資料加停手的任務
  - `seed/issues.json` 加三筆開著的任務：停手且理由正常、停手且理由很長、停手留言作者不是派工帳號
  - `seed/timeline/` 底下對應的檔案加留言，第一筆停手留言晚於該任務最近的狀態標籤
  - _偏離原計畫：規格寫留言加在 `seed/timeline/` 底下，實際任務的時間線存在 `seed/issues.json` 每一筆的 `timeline` 裡，`seed/timeline/` 是用量頁的資料。改成留言直接寫進那三筆（#801–#803）的 `timeline`。另外 `seed/poll/clear.json`、`src/server/routes.tasks.test.ts`、`scripts/seed-verify.test.mjs` 的編號清單跟著加這三筆，否則既有的計數與「缺一種就失敗」測試會失效_
  - 可觀察完成狀態：用初始資料起預覽，第一筆在親自決定、寫出理由；第二筆理由被截斷；第三筆仍在自動決定
  - _Requirements: 2.1, 2.3, 3.2_
  - _Boundary: 預覽資料_

- [x] 4. 名詞表
- [x] 4.1 `CONTEXT.md` 補分法
  - 「這個產品」那一節，親自決定與自動決定各一列：派工停手的那一筆算親自決定，自動決定只指派工還會自己處理的那些
  - 可觀察完成狀態：`CONTEXT.md` 該節含上述兩列，且不使用 `_避免_` 列出的詞
  - _Requirements: 4.1_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1265 card-family-highlight | 不是，只是改同一個檔案 `seed/issues.json`，加的是不同的任務 | 不用等 |
