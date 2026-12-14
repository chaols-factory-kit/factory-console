# 實作任務 — card-open-decide

- [x] 1. 卡片去向判準與地圖三處
- [x] 1.1 新增判準函式，`waitingTasks` 改用它
  - 新增 `src/web/map/taskHref.ts`：`isWaitingTask(task)`（`task.state === "open"` 且 `task.place?.state === "waiting"`）與 `taskHref(task)`
  - `src/web/map/PipelineMap.tsx` 的 `waitingTasks` 用 `isWaitingTask` 篩選，排序不動
  - 新增 `src/web/map/taskHref.test.ts`
  - 可觀察完成狀態：測試涵蓋待決定、異常框待決定、關掉（`place` 為 `null`）、「不處理」框、等待中五種任務，待決定的回 `#/decide/<n>`，其他回 `#/task/<n>`；對同一份任務清單，`waitingTasks` 的結果與 `isWaitingTask` 篩出來的是同一批、順序同現在
  - _Requirements: 1.5, 2.1_
  - _Boundary: 卡片去向判準與地圖三處_
- [x] 1.2 地圖三處改用 `taskHref`
  - `src/web/map/MapCard.tsx` 兩處 `href`（主體連結與整張連結）改用 `taskHref`；擋住者編號的連結不動
  - `src/web/map/StationDrawer.tsx` 的 `StationCard`、`src/web/map/StationList.tsx` 的 `TaskLink` 改用 `taskHref`
  - 補上或改寫這三處的測試
  - 可觀察完成狀態：測試裡待決定的任務在產線圖、抽屜、手機清單三處的卡片 `href` 都是 `#/decide/<n>`，其他任務都是 `#/task/<n>`；等待中的卡片 `href` 是 `#/task/<n>`，卡片內沒有巢狀的 `<a>`，擋住者編號各自連到 `#/task/<擋住者>`；沒有任何卡片多出「決定」連結
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 4.1, 4.2_
  - _Boundary: 卡片去向判準與地圖三處_

- [x] 2. 待決定區與手機待決定
- [x] 2.1 待決定區整張卡是連結
  - _偏離原計畫：規格寫 `href={taskHref(t)}`，第 1 塊的 `taskHref` 還沒在這個分支上；任務內文寫明 `#/decide/<n>`，直接寫字面值，待決定區一律是決定頁，結果相同_
  - `src/web/standing/WaitingList.tsx`：卡的外層由 `<article>` 改成 `<a data-card href={taskHref(t)}>`，其他屬性照舊；拿掉 `waiting-foot` 裡的「決定」連結，留 `waiting-rel`
  - `src/web/styles.css`：拿掉 `.waiting-go` 與 `.waiting-foot .waiting-go`，補整張卡當連結的樣式（區塊顯示、文字色繼承、無底線、聚焦時有框）
  - 改寫 `src/web/standing/standing.test.tsx` 裡斷言「每張卡都有決定」、`.waiting-go`、「waiting-rel 在前、waiting-go 在後」的那幾處
  - 可觀察完成狀態：待決定那一區每張 `[data-card]` 本身是 `<a>`，`href` 是 `#/decide/<n>`；卡裡沒有第二層 `<a>`，找不到文字為「決定」的連結，也找不到 `.waiting-go`；沒有任何一張待決定卡時，這一區寫「沒有」，不報錯
  - _Requirements: 1.4, 3.1, 3.3, 4.1_
  - _Boundary: 待決定區與手機待決定_
- [x] 2.2 手機待決定整張卡是連結
  - `src/web/mobile/MobileHome.tsx`：`spec-gate`、`triage-question` 兩種卡的外層改成 `<a className="m-card" href={r.href}>`；`other` 那一種維持 `<article>`，寫「回電腦做」
  - `src/web/mobile/mobile.css`：拿掉 `.m-card-go`，補整張卡當連結的樣式
  - 補上或改寫手機待決定的測試
  - 可觀察完成狀態：規格關卡的卡是 `<a>`，`href` 是 `#/m/spec/<功能名稱>`；分辨站提問的卡是 `<a>`，`href` 是 `#/m/answer/<n>`；「回電腦做」的卡不是 `<a>`，文字照舊；任何一種卡裡都沒有文字為「決定」的連結，也沒有 `.m-card-go`
  - _Requirements: 3.2, 3.3, 4.1, 5.1, 5.2, 5.3_
  - _Boundary: 待決定區與手機待決定_

- [x] 3. 名詞表
- [x] 3.1 `CONTEXT.md` 三節改寫
  - 「待決定」：「你該怎麼做」第 2 點改成點卡片進該任務的決定頁
  - 「各站的框」：寫明待決定的卡片點下去到決定頁，其他到任務頁
  - 「手機待決定」：種類那一行改成前兩種整張卡可點、其他寫「回電腦做」；「你該怎麼做」第 1 點改成點卡片
  - 不新增名詞，也不改別節
  - 可觀察完成狀態：三節裡不再有「點卡上的『決定』」「點『決定』」「前兩種有『決定』」這幾句；三節各自寫明點卡片去哪；若有檢查 `CONTEXT.md` 的測試，全部通過
  - _Requirements: 6.1_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1189 poll-countdown-bar | 不是，只是改同一個檔案 `src/web/styles.css`。它加 `.poll-bar`，這一筆拿掉 `.waiting-go` 並補整張卡當連結的樣式 | 不用等 |
| #1200 station-name-icon | 不是，只是改同一個檔案 `src/web/styles.css` 與 `src/web/mobile/MobileHome.tsx`。它加 `.station-name` 並換「分辨站的提問」的顯示；這一筆只改卡片外層元素與拿掉「決定」連結 | 不用等 |
