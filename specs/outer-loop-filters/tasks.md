# 實作任務 — outer-loop-filters

- [x] 1. 預覽資料
  - _Depends: none_
- [x] 1.1 新增外迴圈的預覽種類 `filters`
  - 新增 `seed/outer/filters/`，內容照 `design.md` B1 那張表，全部是合成的
  - `seed-outer.ts` 的種類清單加 `filters`，`seed-outer.test.ts` 加它的 phase
  - 可觀察完成狀態：測試讀 `?seed-outer=filters` 拿到 18 個問題；「驗證」加「失敗」剛好 7 個；要查的 12 個、有原因的 10 個；B1 表上認不得與沒寫的那幾種各有一個；每一個來源都指得到預覽裡的紀錄
  - _Requirements: 2.6, 2.8, 3.1, 3.2_
  - _Boundary: 預覽資料_
- [x] 1.2 預覽帳本加篩選要用的幾列，並登記情境
  - `seed/factory-log.md` 加的列，日期比現有的每一列都早
  - 在 `.factory/scenarios/` 登記情境：新增 `3408-outer-filters.json`，名稱「外迴圈篩選：表超過 8 列」，`how` 照 `design.md` B1
  - 可觀察完成狀態：測試讀得到影響哪一站寫「七站」、「全部」、「驗證站」、「對話」的列，以及一列只有內容含某個英文詞的；這幾列都排在前 20 條之後；原有的帳本測試照過
  - _Requirements: 4.7, 4.9, 4.10, 4.11, 4.12, 4.13_
  - _Boundary: 預覽資料_

- [x] 2. 篩選元件
  - _Depends: none_
- [x] 2.1 篩、數數量與站名歸類的純函式
  - 新增 `filterRows.ts`、`stations.ts`，規則照 `design.md` B2 的兩張表
  - 可觀察完成狀態：`filterRows.test.ts` 對 B2 的每一條規則各有一條測試，站名歸類的每一列各有一條
  - _Requirements: 2.4, 4.2, 4.6, 4.10, 4.11, 4.12, 4.13, 5.1, 5.3, 5.5, 5.6, 5.7, 5.8, 5.14_
  - _Boundary: 篩選元件_
  - _偏離原計畫：design B2 寫 `disabled` 是「數量 0 而且沒選中」，照字面做的話選中的「全部」數量 0 時還按得到；需求 5.6、5.7 與原稿 `empty.png` 是變淡、不能按。改成只有「全部」以外的選中那一顆例外_
- [x] 2.2 `useFilters` 與 `FilterBar`、`FilterResult`
  - 新增 `useFilters.ts`、`FilterBar.tsx`、`FilterBar.module.css`
  - 畫面照 `docs/design/outer-filters/`：`find.png`、`find-filtered.png`、`empty.png`、`phone-find.png`、`phone-find-open.png`、`phone-log-picked.png`、`dark.png`、`mock.html`
  - 可觀察完成狀態：`FilterBar.test.tsx` 看得到：8 列時 `show` 是否、9 列時是真；再按選中的那一顆回「全部」；「全部」以外沒選中而數量 0 的是 `disabled`；每一排是有名字的 `group`，每一顆有 `aria-pressed`；選兩排時按鈕寫「篩選 2」，`aria-expanded` 跟著開合；符合 0 個寫「沒有符合的」；重讀後選擇留著，剩 8 列以下回全部
  - _Requirements: 1.1, 1.2, 5.2, 5.4, 5.9, 5.10, 5.11, 5.12, 5.13, 5.15, 6.1, 6.2, 6.3, 6.4, 6.6, 6.7, 7.3, 7.4_
  - _Boundary: 篩選元件_

- [x] 3. 三張表
  - _Depends: 1, 2_
- [x] 3.1 找問題的表多「種類」欄並接上三排篩選
  - 表的列用固定的編號認，打開哪一列、來源讀哪一個問題都照它
  - 電腦版與手機版一起做
  - 畫面照 `docs/design/outer-filters/` 的 `find.png`、`find-filtered.png`、`dark.png`、`phone-find.png`、`phone-find-open.png`。這一項負責需求 2.1、2.2、2.3
  - 可觀察完成狀態：`OuterLoopPage.test.tsx` 看得到五欄；選「驗證」加「失敗」剩 7 列、標題仍寫 18 個、有「符合 7 個，共 18 個」；篩過點開一列，拿的是那一列自己的來源；改篩選後打開的列收起；切到別站再回來是「全部」
  - 驗證站證據：情境「外迴圈篩選：表超過 8 列」，電腦與手機（390）、淺色與深色：找問題沒選、選兩種、篩過點開一列的來源；手機收著與展開，沒有左右捲動
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 5.9, 5.11, 5.15, 6.5, 6.7, 7.1, 7.2_
  - _Boundary: 三張表_
  - _偏離原計畫：design B3 寫抽屜開著時沿用固定欄數的「問題自己一行」排法；多一欄之後，800 寬時最後一格「要不要查」被擠成 0 寬，改成放不下就換行。斷點由 1099 放到 1299_
- [x] 3.2 查原因與分層級接上篩選
  - 可觀察完成狀態：`OuterLoopPage.test.tsx` 看得到：`filters` 那一種的查原因有「結果」一排、分層級有「層級」一排；`decide` 那一種（3 個問題）三張表都沒有篩選；開任務、進行、前三站還在跑時沒有篩選
  - 驗證站證據：情境「外迴圈篩選：表超過 8 列」的查原因與分層級；情境「外迴圈頁：各種狀態」的 `decide`（沒有篩選）與 `running`（沒有篩選）
  - _Requirements: 1.2, 1.3, 1.4, 3.1, 3.2, 3.3_
  - _Boundary: 三張表_

- [x] 4. 紀錄頁
  - _Depends: 1, 2_
- [x] 4.1 外迴圈紀錄頁接上搜尋與兩排篩選
  - 電腦版與手機版一起做
  - 搜尋的範圍、標色與帶出的那一句照 `design.md` B4
  - 畫面照 `docs/design/outer-filters/` 的 `log.png`、`log-search.png`、`empty.png`、`phone-log.png`、`phone-log-picked.png`、`phone-log-open.png`。這一項負責需求 4.1、4.4、4.9
  - 可觀察完成狀態：`FactoryLogPage.test.tsx` 看得到：打字找得到第 20 條以後的紀錄、不分英文大小寫；只有內容符合時那一列帶出那一句並用 `<mark>` 標色；改篩選後從最近 20 條重新顯示、打開的列收起；沒有符合的寫「沒有符合的」，按「清除篩選」回全部；打字不多發請求；8 列以下不畫篩選與搜尋
  - 驗證站證據：情境「外迴圈篩選：表超過 8 列」的 `#/outer-loop-log`，電腦與手機（390）、淺色與深色：沒選、搜尋加一站、沒有符合的、篩過點開一列；手機收著、選了兩個、展開，沒有左右捲動。情境「外迴圈紀錄：沒有任何一列」（沒有篩選）
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.14, 4.15, 4.16, 4.17, 5.9, 5.10, 5.11, 6.2, 6.5, 6.7, 7.1, 7.2_
  - _Boundary: 紀錄頁_

## 跟別的規格重疊

| 規格 | 重疊在哪 | 怎麼處理 |
|---|---|---|
| #3399（`specs/outer-loop-running-group/`） | `OuterLoopPage.module.css`、`OuterLoopPage.test.tsx`。它加六站分組，這一筆加表的樣式與測試 | 不用等 |
