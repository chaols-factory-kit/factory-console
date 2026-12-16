# 實作任務 — pipeline-map-zero-fill

- [ ] 1. 零筆框的寬度規則
- [ ] 1.1 改零筆的框的樣式與字串斷言
  - `src/web/styles.css`：在 `@media (min-width: 520px)` 裡，`.map-box[data-empty]` 改成 `flex: 0.001 1 40px`、`min-width: 40px`、`max-width: calc((100% - 56px) / 8)`、`container-type: inline-size`。519px 以下維持現有的 40px 規則
  - `src/web/styles.css`：加 `@container (min-width: 88px)`，裡面 `.map-box[data-empty] .box-head` 橫排、`.box-name` 橫寫（`writing-mode: horizontal-tb`）、不斷行
  - `src/web/map/mapLayoutStyles.test.ts`：第 87 到 95 行那幾條斷言換成新規則，加桌面與手機兩邊的斷言；`data-empty` 不含 `--need` 的斷言保留
  - 不動 `PipelineMap.tsx`、`layout.ts`、`.map-box`、`data-expanded`、`data-band-empty`、`data-resting`
  - 可觀察完成狀態：`mapLayoutStyles.test.ts` 斷言桌面的 `.map-box[data-empty]` 含 `flex: 0.001 1 40px`、`min-width: 40px`、`max-width: calc((100% - 56px) / 8)`、`container-type: inline-size`；斷言 `@container (min-width: 88px)` 裡有 `flex-direction: row` 與 `writing-mode: horizontal-tb`；斷言 519px 以下的 `.map-box[data-empty]` 仍是 `width: 40px` 與 `flex: none`；`Home.test.tsx` 既有測試全過，零筆的框仍有 `data-empty`、icon、沒有 0；`npm test`、`npm run build`、`npm run seed:verify` 都過
  - 驗證站證據：桌面 1440、1280、1024 各錄一條帶只有一框有 1 筆任務，零筆的框加寬、框名橫寫、右邊留白，無水平捲動；錄一條帶任務多到零筆的框放不下，維持 40px 直欄；錄一條帶有框被展開，零筆的框先讓位。預覽沒有這三種資料就停下來回報，不自己加情境（design 第 11 節第 2 題）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3_
  - _Boundary: 零筆框的寬度規則_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1434 task-line-tabs | 不是，只是改同一個檔案 `src/web/styles.css`。對方加分頁列、固定區、底部列、輪的樣式；這一筆只改 `.map-box[data-empty]` 那一組 | 不用等 |
