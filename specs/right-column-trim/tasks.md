# 實作任務 — right-column-trim

- [ ] 1. 搬讀取並拿掉執行紀錄
- [ ] 1.1 新增任務頁用的讀取，中欄改接它
  - 新增 `src/web/task/run/useRunShare.ts`，把 `RunRail` 讀輪清單與正在跑的那一輪的部分搬來，`onScreen` 恆回 `true`
  - `TaskPage` 用它取代 `useState<RunShare>` 與 `onShare={setShare}`
  - 可觀察完成狀態：不掛右欄也讀得到輪清單與正在跑的那一輪；一次載入輪清單只讀一次；分頁隱藏就停；網址 `run/<k>` 照樣開第 k 輪；`taskPage.budget.test.tsx` 有請求預算測試，超過寫死的上限就紅
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.7, 3.4_
  - _Boundary: 搬讀取並拿掉執行紀錄_
- [ ] 1.2 拿掉右欄的「執行紀錄」一區
  - `InfoRail` 拿掉那一區與 `selectedStation`、`run`、`onShare` 三個屬性；`RunRail` 的畫面拿掉，別處在用的匯出留著
  - 可觀察完成狀態：`InfoRail` 的輸出沒有「執行紀錄」標題與內容；`RunShare`、`LiveRun`、`resultText` 仍可被中欄各站匯入；編譯與既有中欄測試通過
  - _Requirements: 2.1, 3.2_
  - _Boundary: 搬讀取並拿掉執行紀錄_
- [ ] 1.3 改兩份區塊說明
  - `CONTEXT.md` 的「container」與「關卡的 container 警示」不再寫「任務頁右欄的執行紀錄」，改成從左欄各站進去看
  - 可觀察完成狀態：`CONTEXT.md` 裡沒有「任務頁右欄的執行紀錄」這個字串；`blockHelpParse.test.ts` 仍通過
  - _Requirements: 2.8_
  - _Boundary: 搬讀取並拿掉執行紀錄_
- 驗證站證據：右欄 300 px 與窄視窗抽屜 320 px，值最長的情況，截圖看不到執行紀錄一區、沒有橫向捲軸、文字沒被擠成一字一行；窄視窗收起右欄後中欄的執行紀錄仍在更新
- [x] 2. 拿掉子任務
- [x] 2.1 拿掉右欄的「子任務」一區
  - `InfoRail` 拿掉那一區與 `ChildrenBody`；`src/web/relations/Children.tsx` 沒有別人用才刪
  - 可觀察完成狀態：`InfoRail` 的輸出沒有「子任務」標題；任務沒有子任務、關係沒讀到、讀不到時，右欄沒有任何替代文字；右欄只剩這筆任務、決定、歷史三區，順序不變；左欄「子任務」那一步的測試照舊通過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 3.1, 3.2_
  - _Boundary: 拿掉子任務_
  - `Children.tsx` 還有左欄、手機版等處在用，所以沒有刪。
- 驗證站證據：右欄 300 px 與抽屜 320 px，有子任務的主任務，右欄沒有子任務一區，左欄點得到子任務

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #2377、#2378、#2380、#2381 | 都改 `src/web/task/InfoRail.tsx`，加的不是同一個東西。不用等，不掛 blocked-by |
