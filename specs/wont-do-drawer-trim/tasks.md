# 實作任務 — wont-do-drawer-trim

- [ ] 1. 抽屜拿掉動作
- [ ] 1.1 抽屜每一站只畫卡片
  - `src/web/map/StationDrawer.tsx` 的 `DrawerList` 不再分「不處理」，每一筆都畫 `StationCard`；移除 `WontDoActions` 的 import 與不再用到的參數
  - 可觀察完成狀態：「不處理」抽屜每一筆的 DOM 裡沒有「關掉」、「送回分辨」、輸入欄、理由文字；`StationDrawer.tsx` 不再 import `WontDo.tsx`；0 筆時顯示「這一站現在沒有任務」
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: 抽屜拿掉動作_
- [ ] 1.2 改抽屜測試
  - `src/web/map/StationDrawer.test.tsx` 的「不處理」那一條改成斷言上面那幾項都沒有；別的站也沒有「關掉」
  - 可觀察完成狀態：該測試在改回舊行為時會紅；`checks.json` 的 `commands.test` 全綠
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: 抽屜拿掉動作_
- [ ] 1.3 決定頁補測試
  - `src/web/detail/Now.wontdo.test.tsx` 補：`fac-wont-do` 是唯一狀態標籤時有兩顆按鈕與理由；任務已關閉、或同時帶別的狀態標籤時沒有；按鈕打的路由與拿掉之前相同（`routes.actions.test.ts` 既有的那條不動）
  - 可觀察完成狀態：測試裡有這三種情況各一條斷言，且全綠
  - _Requirements: 2.1, 2.2, 2.3_
  - _Boundary: 抽屜拿掉動作_
- 驗證站證據：不處理抽屜只有卡片（0、1、多筆）；任務頁「目前」有「關掉」與「送回分辨」

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/StationDrawer.tsx`（#1215 改 `StationCard` 的 `href`，這一份改 `DrawerList`） | 不用等 |
