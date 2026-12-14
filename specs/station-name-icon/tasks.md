# 實作任務 — station-name-icon

- [x] 1. 共用元件
- [x] 1.1 新增 `StationName` 元件與樣式
  - 新增 `src/web/icons/StationName.tsx`：props 是 `box`、`children?`；輸出圖示（`BoxIcon[box]`，經 `Icon`，裝飾）加站名的字，同一行
  - 在 `src/web/styles.css` 加 `.station-name` 一組：inline-flex、圖示不縮、文字截斷
  - 新增 `src/web/icons/StationName.test.tsx`
  - 可觀察完成狀態：測試對十六個框各渲染一次，每一個都含 `BoxIcon` 對應的 svg，而且 svg 有 `aria-hidden="true"`；站名的字在 DOM 裡可被文字查到；帶 `children` 時字接在站名後面；樣式裡文字有 `text-overflow: ellipsis`、圖示有 `flex: none`；沒有任何畫面用到它，`npm test` 全綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 共用元件_
  - 驗證：沒有可操作的畫面

- [x] 2. 首頁重大卡
- [x] 2.1 重大卡膠囊帶圖示
  - `src/web/standing/cells.ts`：`CardItem` 加 `mark`，只有 `majorItems` 帶值，其他四張卡的項目沒有這一格；`pill` 不動
  - `src/web/standing/StatusCard.tsx`：`ItemRow` 依 `mark` 畫膠囊
  - 動手前先對 `seed/` 查一遍：重大與重要卡要有待決定、在某一站、沒有位置各至少一筆；缺的才補，並在 PR 內文寫補了什麼
  - 可觀察完成狀態：`computeCards` 的重大卡項目，在某一站的 `mark` 是 `{kind:"box"}` 且 `box` 等於 `place.box`，待決定的是 `{kind:"decide"}` 且 `pill` 仍是「決定」，沒位置的是 `null` 且 `pill` 是「—」；其他四張卡的項目沒有 `mark`；渲染出的重大卡，框名膠囊裡圖示在字前面，決定膠囊含 `StateIcon` 的 waiting 圖示，「—」膠囊沒有圖示；`seed/` 的重大與重要卡三種各至少一筆，`npm test` 全綠
  - _偏離原計畫：規格要 seed 有「沒有位置」至少一筆，但 `derivePlace` 只有已關掉的任務回 `null`，重大卡只收開著的，seed 造不出來。改成 seed 只查待決定與在某一站，沒有位置那一種由 `cells.test.ts` 與 `StatusCard.mark.test.tsx` 蓋。seed 沒有補任何東西_
  - _Requirements: 2.1, 2.2, 2.3, 6.2_
  - _Boundary: 首頁重大卡_
  - 驗證站證據：首頁重大卡三種膠囊的錄影或截圖，窄寬度也錄一張

- [x] 3. 任務頁與決定頁
- [x] 3.1 「目前」帶圖示
  - `src/web/detail/Now.tsx`：標題旁小字與 `Sentence` 裡的站名換成 `StationName`；沒位置維持「已關掉」
  - 若 `Heading` 的 `sub` 只收字串就放寬成 `ReactNode`，先查使用處，字串傳進去的畫面不變
  - 可觀察完成狀態：渲染「目前」時，有位置的任務在小字與句子的站名前各有圖示、字不變（「在『審查』，…」「上線站：…」）；`place === null` 的任務沒有任何圖示，仍寫「已關掉」；`Heading` 其他使用處的既有測試不改也綠
  - _Requirements: 3.1, 3.2, 3.5_
  - _Boundary: 任務頁與決定頁_
- [x] 3.2 「經過」與「各站紀錄」帶圖示
  - `src/web/detail/Walked.tsx`、`src/web/detail/StationTabs.tsx`、`src/web/line/StationPanel.tsx`：每一站換成 `StationName`，「（退回後）」「（現在）」「（沒走過）」「（走過）」「站」放在 `children`
  - 可觀察完成狀態：渲染「經過」時每一站在字前面有圖示，「（退回後）」「（現在）」仍在；渲染「各站紀錄」時八個分頁每一個有圖示，沒走過的帶「（沒走過）」；面板標題有圖示，字仍是「審查站（現在）」這一類；`walkOf` 的既有測試不改也綠
  - _Requirements: 3.3, 3.4_
  - _Boundary: 任務頁與決定頁_
  - 驗證站證據：任務頁與決定頁各錄一段，含點分頁

- [x] 4. 其他畫面
- [x] 4.1 關聯卡與用量頁
  - `src/web/related/RelatedCard.tsx`：`placeText` 回傳 `ReactNode`，有框用 `StationName`，「讀不到」「已關掉」照舊
  - `src/web/usage/where/StationShareCard.tsx`、`src/web/usage/where/HeavyRoundsTable.tsx`、`src/web/usage/timeline/CompareTable.tsx`：站名換成 `StationName`；`stationRows` 的 `label` 改成 `ReactNode` 前，先查使用處，有拿它做字串比對的，另留一格字串
  - 可觀察完成狀態：關聯卡在框名前有圖示，任務讀不到時仍寫「讀不到」且沒有圖示；站別佔比、最重的幾輪、前後比較的站名前各有圖示，字不變（「審查站」「審查站一輪的時間（中位數）」）；一列沒有站別時沒有圖示；`CompareTable` 既有測試不改也綠
  - _Requirements: 4.1, 4.2, 4.3_
  - _Boundary: 其他畫面_
  - 驗證站證據：用量頁三處各一張截圖
- [x] 4.2 手機版與候選掃描
  - `src/web/mobile/MobileAnswer.tsx`、`src/web/mobile/MobileHome.tsx`：「分辨站的提問」進畫面的地方換成 `StationName` 加「站的提問」；只進 `title` 或 `aria-label` 的不改，把位置與原因寫進 PR 內文
  - 掃 `src/web/` 其他畫站名而沒圖示的地方（候選：`relations/Children.tsx`、`history/ThreadTable.tsx`、`line/TraceCard.tsx`、`map/StationList.tsx`、`detail/ContainerCard.tsx`、`detail/BlockedNow.tsx`），確實畫站名的補上；畫的是別人寫的字的不補。PR 內文列出每一個候選：改了、不改、原因
  - 可觀察完成狀態：手機版「分辨站的提問」進畫面的每一處站名前有圖示、字不變；PR 內文的候選清單六個都有交代；有改的檔案各有一條斷言，圖示在字前面
  - _Requirements: 4.4, 4.5_
  - _Boundary: 其他畫面_
  - 驗證站證據：手機版寬度錄一段

- [x] 5. 規則與掃描測試
- [x] 5.1 寫進設計規範
  - `docs/design-system.md` 在「資料呈現」之後加一節「站名」：一律圖示加站名、圖示用 `BoxIcon`、純文字處除外、新畫面用 `StationName`
  - 可觀察完成狀態：`docs/design-system.md` 有「站名」這一節，四句都在；文件沒有 ASCII art
  - _Requirements: 5.1_
  - _Boundary: 規則與掃描測試_
- [x] 5.2 掃描測試與例外名單
  - 新增 `src/web/icons/station-name-scan.test.ts`：掃 `src/web/` 底下非測試的 `.tsx`，抓直接印框名或站名的運算式與 JSX 文字裡寫死的「X站」；同一個 JSX 元素有 `<StationName`、`<Icon of=`、`BoxIcon` 或 `CardBoxIcon` 才算配了圖示
  - 例外名單寫在測試檔裡，每一條有檔案、行的特徵、原因；原因只准純文字處與沒人用的元件
  - 可觀察完成狀態：測試對現在的 `src/web/` 綠；對一段故意不配圖示的原始碼字串紅，訊息含檔案與行號；把例外名單任一條改成不存在的行，測試紅；名單裡每一條的原因是上述兩種之一；`npm test` 全綠，所以 `commands.test` 擋得到
  - _Requirements: 5.2, 5.3, 5.4, 5.5_
  - _Boundary: 規則與掃描測試_

## 預覽

- 驗證站證據：不加參數，預覽能打開首頁重大卡、任務頁、決定頁、用量頁（Requirement 6.1）。`contract.json` 不用動，沒有新增造情境的方法

## 順序

第 2、3、4 塊 `--blocked-by` 第 1 塊；第 5 塊 `--blocked-by` 第 2、3、4 塊，因為掃描測試要等該補的都補完才綠。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1189 poll-countdown-bar | 不是，只是改同一個檔案 `src/web/styles.css`。它加 `.poll-bar`，這一筆加 `.station-name` | 不用等 |
