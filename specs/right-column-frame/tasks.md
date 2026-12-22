# 實作任務 — right-column-frame

- [x] 1. A. 外框與捲動
- [x] 1.1 區塊標題改成自己的小標題，區塊之間用細線
  - `Block` 不再用 `Heading`，改成 `<h3 className="info-title">`；保留 `data-info` 與 `aria-label`
  - `styles.css` 加 `.info-title`（12px、600、`var(--mantine-color-dimmed)`）與 `.info-rail > section + section` 的 `border-top`
  - 先 grep `help=` 與 `block-help`，若有守則要求右欄標題帶說明入口，停下來回報，不繞過
  - 可觀察完成狀態：`InfoRail` 渲染後每個 `[data-info]` 區塊有一個 `.info-title`，區塊內找不到 `aria-label="說明"` 的按鈕；`styles.css` 的 `.info-title` 是 12px、600，`.info-rail > section + section` 有 `border-top` 而沒有四邊框
  - _Requirements: 1.1, 1.2, 1.3, 3.1_
  - _Boundary: A. 外框與捲動_
- [x] 1.2 右欄不 sticky、不限高、不捲；抽屜可捲
  - 把 `.three-col-left, .three-col-right` 共用規則拆開：共用的只留底色、邊框、圓角、padding；`position: sticky; top: 0; max-height: 100vh; overflow-y: auto` 只留給 `.three-col-left`
  - `@container` 內的抽屜規則加 `overflow-y: auto`；寬度值不改
  - 改 `columnsStyle.test.ts` 與新增 `railFrameStyle.test.ts`
  - 可觀察完成狀態：`railFrameStyle.test.ts` 斷言 `.three-col-right` 的規則沒有 `position: sticky`、`max-height`、`overflow`；`.three-col-left` 仍有 `position: sticky` 與 `overflow-y: auto`；抽屜規則有 `overflow-y: auto` 與 `width: min(320px, 90vw)`；`.three-col-body` 第三欄仍是 300px；`columnsStyle.test.ts` 仍綠
  - 驗證站證據：三欄版面右欄跟頁面捲、沒有自己的捲軸；窄視窗抽屜內容太高時可捲
  - _Requirements: 4.1, 4.2, 4.3, 5.1_
  - _Boundary: A. 外框與捲動_

- [x] 2. B. 文字三層與換行
- [x] 2.1 三層文字的 class 與換行規則
  - `styles.css` 加 `.info-muted`、`.info-bold`、`.info-one`、`.info-two`、`.info-nowrap`，並在 `.info-rail` 設 `overflow-wrap: anywhere; min-width: 0`
  - 可觀察完成狀態：`railFrameStyle.test.ts` 斷言 `.info-one` 有 `white-space: nowrap` 與 `text-overflow: ellipsis`、`.info-two` 有 `-webkit-line-clamp: 2`、`.info-nowrap` 有 `tabular-nums`、`.info-bold` 是 14px 與 600、`.info-muted` 用 `var(--mantine-color-dimmed)`，且 `styles.css` 這幾條規則沒有 `#xxxxxx` 色碼
  - _Requirements: 2.1, 5.2, 5.3, 5.4_
  - _Boundary: B. 文字三層與換行_
- [x] 2.2 現有內容套上三層
  - _偏離原計畫：現有畫面沒有被擋住任務的標題，也沒有 PR 卡住的原因文字，所以補了一列「卡住的原因」與每筆擋住者「編號＋標題」，標題用 `.info-one` 加 `title`。_
  - 空狀態、時間、欄位名用 `.info-muted`；時間、PR 編號、commit 用 `.info-nowrap`；標題型文字用 `.info-one` 並補 `title`
  - PR 卡住的原因與被擋住那一行用 `.info-bold`；沒有該處理的事就沒有 `.info-bold`
  - 不改「這筆任務」區 `.info-facts` 的內容結構（#2378 改它），只在不衝突處補 class；#2378 先合併就沿用它的 DOM
  - 可觀察完成狀態：`InfoRail.test.tsx` 中，沒有卡住的 PR 也沒有被擋住時 `.info-bold` 數量為 0；PR 卡住時有 `.info-bold`；被擋住時有 `.info-bold`；長標題的元素帶 `.info-one` 與 `title`；渲染右欄 `fetch` 次數為 0
  - 驗證站證據：右欄 300 px 與抽屜 320 px 的截圖，各含值最長的情況（重大、親自決定、卡住加被擋住加長標題），沒有橫向捲軸，中文沒有擠成一字一行
  - _Requirements: 2.2, 2.3, 5.2, 5.3, 5.4, 5.5, 6.1_
  - _Boundary: B. 文字三層與換行_

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #2378 | 加的不是同一個東西：它加 chip 與問號說明，這一筆加標題、細線、三層與換行的 class。不用等 |
| #2379 | 它拿掉子任務與執行紀錄兩區。不用等 |
| #2380 | 它改決定一區。不用等 |
| #2381 | 它改標籤經過一區。不用等 |
