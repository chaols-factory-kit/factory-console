# 實作任務 — banner-severity

- [x] 1. 共用橫幅樣式
- [x] 1.1 加橫幅色彩值與三級 class
  - 在 `src/web/styles.css` 加一組橫幅的自訂屬性：重、中（紅、橘）、輕各自的框色、實色底色、主句色、次要色，亮暗各一組
  - 加三級的 class 與主句、次要的 class：重框 1px 紅加淡紅底、標題 16px 粗體；中框 1px 細框、主句 14px 粗體；輕無框無底、主句 13px 半粗、次要 12px；次要的字 13px 一般字重（重與中）
  - 中與輕的框線與底色只從這一組取值，不另寫一份
  - 長文字用 `overflow-wrap: anywhere`、`min-width: 0`
  - 可觀察完成狀態：`styles.css` 有這組自訂屬性，亮暗各一組；三級的 class 存在；現有任何元件都還沒用它，畫面不變。驗證：沒有可操作的畫面，證據指向測試
  - _Requirements: 1.2, 1.3, 1.4, 1.6, 2.1, 5.3_
  - _Boundary: 共用橫幅樣式_
- [x] 1.2 對比測試
  - 新增 `src/web/banner/banner.test.ts`，讀 `styles.css` 的橫幅色彩值，量每一級次要字色對底色的對比，亮暗各量
  - 可觀察完成狀態：測試在亮暗兩種主題都要求至少 4.5:1；把任一組次要字色改淡到不到 4.5，測試變紅。`npm test` 綠
  - _Requirements: 2.3_
  - _Boundary: 共用橫幅樣式_

- [x] 2. 五條橫幅換上三級
- [x] 2.1 憑證、額度、資料沒讀到、關聯讀取失敗換上共用樣式並分主次
  - `CredentialBanner`（重）、`QuotaBanner`（中，`out` 紅、`low` 橘，不再用 Mantine `Alert` 的顏色）、`LoadGapBanner`（中）、`RetryBar`（中）改用 1 的 class
  - 照 requirements 的對照表切主句與次要的字，文字內容不變；每一條有圖示與文字
  - 舊的 `.retry-bar`、`.cred-banner`、`.load-gap` 的左粗線、各寫一份的框與底拿掉
  - 查「額度」「憑證」「資料沒讀到」「重試」既有測試，查 Mantine class 的照新結構改
  - 可觀察完成狀態：四條橫幅的主句與次要的字各在獨立元素裡，合起來的文字與原本一樣；複製、重試、展開收起的既有測試照過；樣式檔裡這四條沒有 `border-left-width: 6px`。`npm test` 綠
  - 驗證站證據：亮暗兩種主題各錄一次憑證、額度用完、額度不多、資料沒讀到、關聯讀取失敗；窄螢幕與長文字各一張
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 2.1, 2.2, 5.1, 5.2_
  - _Boundary: 五條橫幅換上三級_
- [x] 2.2 重讀失敗橫幅換上輕級樣式，並接受級別
  - `StaleBanner` 加 `level` 屬性（`light` 或 `medium`，預設 `light`）；`light` 是一行小字無框無底，`medium` 是橘框淡橘底、主句 14px 粗體、次要 13px
  - `staleText` 拆成主句（「重讀失敗，畫面停在 12:16」）與次要（「每 10 秒重試」）兩個函式；原本的 `staleText` 保留，回兩半接起來的結果，`UpdatedAt` 不受影響
  - 保留圖示與問號 `HelpButton`
  - 可觀察完成狀態：`staleText` 的輸出跟原本逐字相同；`StaleBanner` 在兩種 `level` 下都有圖示與文字，`medium` 比 `light` 多框與底；`UpdatedAt` 既有測試照過。`npm test` 綠
  - 驗證站證據：輕級與中級各一張，亮暗各一；窄螢幕與長文字各一張
  - _Requirements: 1.4, 1.5, 2.2, 4.1, 5.1, 5.3_
  - _Boundary: 五條橫幅換上三級_

- [x] 3. 首頁排序與升級
- [x] 3.1 升級判斷
  - 新增 `src/web/poll/staleLevel.ts`：`STALE_ESCALATE_MS` 300000、`staleLevel(at, nowMs, afterMs)`、`useStaleLevel(stale, afterMs)`
  - 新增 `src/shared/poll.ts` 的 `SEED_STALE_AFTER_PARAM`（`seed-stale-after-ms`）與解析，只在 seed 模式讀；GitHub 模式不讀
  - `staleLevel`：差距大於等於 `afterMs` 回 `medium`，否則 `light`；`at` 空字串或解析不了回 `light`
  - `useStaleLevel`：`stale` 為 `null` 回 `null`；只排一個 `setTimeout` 到 `at + afterMs`；`stale.at` 變或 `stale` 變 `null` 時清掉重排；卸載清掉；`at` 已超過就第一次渲染直接是 `medium`，不排 timer
  - 新增 `src/web/poll/staleLevel.test.ts`
  - 可觀察完成狀態：測試涵蓋剛好 5 分鐘是 `medium`、差 1 毫秒是 `light`、`at` 為空是 `light`；假時鐘推進後升級；`stale` 變 `null` 後沒有殘留 timer；同一個 `at` 連續多次失敗 `setTimeout` 只排一次、`fetch` 0 次，超過上限測試變紅；`seed-stale-after-ms` 在 GitHub 模式被忽略。`npm test` 綠
  - _偏離原計畫：測試檔名是 `staleLevel.test.tsx`，不是 `.test.ts`，因為 hook 測試要寫 JSX；`SEED_STALE_AFTER_PARAM` 的解析函式叫 `parseSeedStaleAfterMs`，範圍 100 到 3600000，範圍外回 null；seed 模式判斷放在 `staleLevel.ts` 的 `escalateAfterMs`_
  - _Requirements: 4.1, 4.2, 4.4_
  - _Boundary: 首頁排序與升級_
- [x] 3.2 Home 依級排列，重讀失敗搬進首頁
  - `Shell` 拿掉 `StaleBanner` 與 `poll` 屬性；`App` 首頁不再傳 `poll` 給 `Shell`，`Home` 多收 `stale` 與 `intervalMs`
  - `Home` 在 `StatusRow` 之上依序渲染：憑證、額度、資料沒讀到、關聯讀取失敗（`RetryBar`，從狀態列之下搬上來）、重讀失敗；重讀失敗用 `useStaleLevel` 的結果當 `level`，`medium` 時排在其他中級之後，`light` 時排最後
  - 其他頁不動
  - 改既有的 `Home.test.tsx`、`App.poll.test.tsx` 與動到 `Shell` 的測試
  - 可觀察完成狀態：六條同時出現時 DOM 順序是憑證、額度、資料沒讀到、關聯讀取失敗、重讀失敗，且都在狀態列之前；重讀失敗升級後仍在最後一個中級位置；沒有任何橫幅時首頁沒有空白的占位。`npm test` 綠
  - 驗證站證據：六條同時出現（亮暗各一）；`?seed-stale-after-ms=3000` 那個情境看輕級升成中級；重讀成功後橫幅消失
  - _偏離原計畫：`StaleBanner` 只渲染一次，放在關聯讀取失敗之後、狀態列之前，用 `level` 決定 light 或 medium；兩種級的 DOM 位置相同，所以「medium 在其他中級之後、light 最後」都成立。`homeRegistry.test.tsx` 的清單排除 `StaleBanner`（它的登記已經在 `gaps` 那一格）。`UpdatedAt.test.tsx` 改成經 `Home` 畫橫幅；新增 `Home.banners.test.tsx` 測順序與升級_
  - _Requirements: 1.1, 3.1, 3.2, 4.2, 4.3_
  - _Boundary: 首頁排序與升級_
- [x] 3.3 登記預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條：`name` 為「重讀失敗滿 5 分鐘升級」，`how` 為 seed 模式，網址加 `?seed-stale-after-ms=3000&seed-poll-ms=2000&seed-poll-script=change:change,fail,fail,fail`，`from` 為 `specs/banner-severity/`
  - 可觀察完成狀態：`contract.json` 是合法 JSON；`scenarios` 有一條 `from` 為 `specs/banner-severity/`，`how` 含 `seed-stale-after-ms`；其他條不變。`npm test` 綠
  - _Requirements: 4.1_
  - _Boundary: 首頁排序與升級_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `preview.up_command` 並加一條 `4871` 的 scenario；這一筆只加一條 `seed-stale-after-ms` 的 scenario | 不用等 |
