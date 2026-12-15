# 實作任務 — parent-waiting-no-source

- [ ] 1. 拿掉來源文字
- [ ] 1.1 拿掉資料欄位與兩處畫面的來源文字
  - `src/shared/waiting-on.ts`：`ChildItem` 拿掉 `source`，刪 `childSource`，`waitingOn` 不再算它
  - `src/web/map/MapCard.tsx`：`Children` 不畫 `mc-owner`，更新註解
  - `src/web/detail/BlockedNow.tsx`：停在等廠主的子任務旁邊只寫 `stateText("waiting")`
  - 可觀察完成狀態：`waitingOn` 回的 `children.open` 每一筆只有 `number`、`state`、`waitingFor`；產線圖卡片渲染結果裡，停在待裁決的子任務旁邊沒有 `mc-owner`，圖示、編號連結與連結的 `title` 狀態文字還在；任務頁渲染結果對那一筆只含「待決定」，不含「來源」「待開工」「來源不明」；型別檢查沒有剩下讀 `ChildItem.source` 的地方
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 3.4, 4.1, 4.2, 4.3_
  - _Boundary: 拿掉來源文字_
- [ ] 1.2 測試跟著改
  - `src/shared/waiting-on.test.ts`、`src/web/map/MapCard.test.tsx`、`src/web/detail/BlockedNow.test.tsx`：照 design 第 9 節改
  - 可觀察完成狀態：三個測試檔裡沒有任何一條期望子任務旁邊有來源文字或 `ChildItem.source`；有一條驗停在待裁決的子任務不帶來源；待裁決卡片自己的來源與任務頁的「來源」那一列的既有測試不動而且是綠的；`commands.test` 全綠
  - _Requirements: 1.1, 1.3, 2.1, 2.2, 3.2, 3.3_
  - _Boundary: 拿掉來源文字_
- [ ] 1.3 名詞表改句
  - `CONTEXT.md`：把「那一筆子任務旁邊另寫它的來源」改成：子任務停在待裁決時，主任務仍是在等子任務，不算待決定，而且子任務旁邊不寫來源，來源看那一筆自己的卡片
  - 可觀察完成狀態：`CONTEXT.md` 搜不到「子任務旁邊另寫它的來源」；新句子在原位置，「在等子任務」那一條其餘字不變
  - _Requirements: 3.1_
  - _Boundary: 拿掉來源文字_

## 跟別的規格重疊

沒有重疊。
