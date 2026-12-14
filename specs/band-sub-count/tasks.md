# 實作任務 — band-sub-count

- [x] 1. 帶副標
- [x] 1.1 算帶總數並畫副標
  - 在 `src/web/map/PipelineMap.tsx` 新增 `bandCount(tasks, row)`：把這條帶每一框的 `tasksInBox` 筆數加起來
  - 在 `band-head` 裡、`h3.band-name` 之後加 `span.band-sub`，內容是「N 筆」，N 用 `tabular-nums`
  - 不用 `.heading-sub`；不拆成待派工、等待中或各框的筆數
  - 可觀察完成狀態：用預設資料畫出來，三個 `.band-head` 的文字各是「待核准 N 筆」「產線 N 筆」「暫停 N 筆」，N 等於該帶各框開著的任務數加總；一條帶沒有任何開著的任務時寫「0 筆」；已關掉的任務不計入
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1_
  - _Boundary: 帶副標_
- [x] 1.2 副標樣式
  - 在 `src/web/styles.css` 新增 `.band-sub`：12px、`opacity: 0.75`、`white-space: nowrap`
  - `.band-head` 加 `flex-wrap: nowrap`，保留 `align-items: baseline`
  - 可觀察完成狀態：樣式表裡 `.band-sub` 的字級小於 `.band-name` 的 15px、有 opacity 小於 1、有 `nowrap`；`.band-head` 不換行
  - 驗證站證據：1440、1280、1024 寬與手機寬各錄一張，三條帶副標都在標題旁同一行，無水平捲動；另錄 `?seed-board=empty` 看到「0 筆」
  - _Requirements: 2.2, 2.3, 2.4_
  - _Boundary: 帶副標_
- [x] 1.3 名詞表與測試
  - `CONTEXT.md`「產線圖」的「名詞與筆數」補一條：每條帶標題旁的「N 筆」是這條帶上開著的任務總數，不拆分，不含已完成
  - 改 `src/web/map/blocked.test.tsx` 「三條帶只有帶名」那一條，成為帶名加副標，`.heading-sub` 與 `.help-button` 仍然不存在
  - 新增 `src/web/map/bandSub.test.tsx`：各帶加總、已關掉不算、全空寫「0 筆」、副標在標題之後同一個 `.band-head`、`.band-sub` 的 CSS 字級小於 `.band-name` 且不換行
  - 可觀察完成狀態：`CONTEXT.md` 該節含上述一條；`npm test` 裡 `blocked.test.tsx` 與 `bandSub.test.tsx` 通過；`blocked.test.tsx` 裡沒有 `.band-head` 文字只有帶名的斷言
  - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2_
  - _Boundary: 帶副標_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/PipelineMap.tsx` 與 `src/web/styles.css`。它改 `waitingTasks` 與 `.waiting-go`；這一筆加 `bandCount` 與 `.band-sub` | 不用等 |
