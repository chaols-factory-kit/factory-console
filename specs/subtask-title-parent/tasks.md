# 實作任務 — subtask-title-parent

只有一塊。三個檔案互相咬住，拆開任何一塊合併後舊測試都會紅。

- [x] 1. 任務頁頂端改版
- [x] 1.1 新增 `ParentLine` 與樣式
  - 新增 `src/web/task/ParentLine.tsx`，介面與規則照 `design.md` 6.1。
  - `src/web/styles.css` 加 `.parent-line`（13px、淡色、不換行、截斷、`min-width: 0`）。
  - `.factory/contract.json` 的 `allowance` 加 `.parent-line` 並寫理由（關係分批讀回來，截圖時間點不同，同 `.of-parent`）。任務內文要寫明「改 `contract.json` 的 `allowance`」。
  - 可觀察完成狀態：子任務且主任務在清單時，`.parent-line` 是連到 `#/task/M` 的 `<a>`，文字是「主任務 #M 標題」，`title` 屬性是主任務完整標題；主任務標題讀不到時文字只有「主任務 #M」；不是子任務、關係 loading 或 failed、主任務不在清單時，沒有 `.parent-line`；標題含 `<script>` 字樣時當純文字，沒有 script 元素。
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 3.7_
  - _Boundary: 任務頁頂端改版_
- [x] 1.2 `ThreeColHead` 改用它，拿掉舊的連結
  - `src/web/task/ThreeColHead.tsx`：大標題改用 `useSubtask` 組成 `#N　shown`，`title` 放 `full`；`ParentLine` 放在大標題前面；拿掉「主任務：#M」與 `parentNumber` 屬性。
  - `src/web/task/TaskPage.tsx`：不再傳 `parentNumber`。
  - `TitleLine` 與決定頁不動。拿掉 `.task-head-parent` 的樣式（沒有人用才拿）。
  - _偏離原計畫：`styles.css` 裡本來就沒有 `.task-head-parent` 的樣式，沒有東西可拿。另外 `contract.json` 的 `allowance_why` 改成「十五項」，連帶改 `contract.test.ts` 的項數與 `scripts/seed-verify.mjs` 的檢查，否則 `npm test` 與 `seed:verify` 會紅。`TaskPage.test.tsx` 的 `Routed` 補包 `SubtaskProvider`（App 才有包）。_
  - 可觀察完成狀態：子任務的任務頁，大標題文字是「#N　子任務標題」（去掉 `<代號> 第 K 塊：`），不含 `of #`，`title` 屬性是原標題；整頁沒有「主任務：」字樣；不是子任務或關係讀不到時，大標題與改之前逐字相同；狀態按鈕與 GitHub 連結仍在；決定頁標題行仍有 `of #M`；`TaskPage.test.tsx` 原本查 `.task-head-parent` 的兩個測試改成查 `.parent-line`；`npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` 通過。
  - 驗證站證據：初始資料的子任務任務頁頂端，一行「主任務 #M 標題」在大標題上面；主任務標題很長的那一筆被截斷；不是子任務的任務沒有那一行；用「一筆任務的關係讀不到」那條既有情境錄沒有那一行的情況。
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 4.1, 4.2, 4.3_
  - _Boundary: 任務頁頂端改版_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049（`.factory/contract.json`） | 它改 `preview.up_command` 與 `preview.scenarios`，這一筆只在 `allowance` 加一條。不是同一個東西，不用等 |
| #1954（`ThreeColHead.tsx`） | 已合併，不用等 |
| #1953、#1956、#1957、#1958 | 若也改 `ThreeColHead.tsx` 或 `styles.css`，只是改同一個檔案，不用等 |
