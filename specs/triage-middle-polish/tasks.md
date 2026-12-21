# 實作任務 — triage-middle-polish

- [x] 1. A. 分辨站中欄照稿
- [x] 1.1 按鈕與標籤的樣式
  - `.triage-buttons` 加 `flex-wrap: wrap`，按鈕寬 `9em`、`min-height: 44px`、`flex: none`，不再 `flex: 1`。
  - `.chip` 改行內，內距 `1px 6px 1px 5px`、外距 `0 2px`、`box-decoration-break: clone`，拿掉 `vertical-align: middle`。
  - `Chip.tsx` 圖示 `1em`、`vertical-align: -.125em`，不再傳 `size={12}`。
  - 不動 `BellRow.tsx`。
  - 可觀察完成狀態：`Chip.test.tsx` 讀 `styles.css`，斷言按鈕 `9em` 且沒有 `flex: 1`、`.chip` 是行內且沒有 `vertical-align: middle`、圖示 `1em`；`BellRow` 既有測試維持綠。
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - _Boundary: A. 分辨站中欄照稿_
- [x] 1.2 動作清單與淡色字
  - `Triage.tsx` 的 `Calls` 改輸出 `<h2>` 加 `<ul>`，一個呼叫一個 `<li>`，兩欄：種類、內容。種類對照放在 `Triage.tsx` 內，工具名對 `src/shared/run-record.ts` 與測試資料核一次。
  - 失敗的那列帶 `data-status="failed"`，紅字。不畫時間欄。
  - 正在跑那一句 `<p data-part="scene-text">` 加 `className="dim"`。
  - 可觀察完成狀態：`stations.test.tsx` 渲染後查得到 `h2`、每個呼叫恰一個 `li`、每列兩欄、失敗那列有 `data-status="failed"`、沒有時間欄；三種已知工具名對成「讀」「指令」「寫」，一個未知名照原名；正在跑那句帶 `dim`；沒有呼叫時清單不畫列。
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1_
  - _Boundary: A. 分辨站中欄照稿_
- 驗證站證據：分辨站先放著、正在跑、工人失敗、待補充各情境的畫面，標籤與旁邊的字基線對齊、按鈕 `9em` 靠左並排。

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2288 | 只是改同一個檔案（`Triage.tsx`、`stations.test.tsx`），加的不是同一個東西。不用等，不掛 blocked-by |
