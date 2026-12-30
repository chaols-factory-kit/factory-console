# 實作任務 — machine-address

核准這一道等於同意：分三筆子任務做。第 1 筆先做，做完畫面沒有變化。第 2 筆（設定選單）與第 3 筆（頭像選單）接著做，彼此不用等。

每一個頂層項目是一筆子任務。介面、判法與欄位來源見 `design.md` 第 6 節。畫面的原稿是 `docs/design/worker-count/`（必須遵循），只照 B 與頭像選單，A 不做。

`AddressesResponse`、`useAddresses`、`addressText`、`MachineName`、`seed/addresses/` 都由第 1 項新增，第 2、3 項用它們。

比技術設計第 5 節多一個檔案：`.factory/scenarios/3272-settings-helpers-two.json`。第 2 項新增了一個預覽情境，要登記。

- [x] 1. 位址來源
  - _Depends: none_
  - 子任務內文單獨一行寫 `驗證：沒有可操作的畫面`
- [x] 1.1 讀位址並開 `GET /api/machines/addresses`
  - `src/shared/machines.ts` 加 `AddressesResponse`
  - 新增 `src/server/local/addresses.ts`：主機與輔機的判法、60 秒暫存、同時進來的請求共用一次讀取。網路介面、WSL 判斷、`ssh -G`、名稱查詢都從參數給
  - 新增 `src/server/routes/addresses.ts`，`Cache-Control: no-store`。`src/server/app.ts` 掛上，`src/server/main.ts` 只在 github 模式建真的讀取器
  - 回應只有 IPv4 或 `null`，沒有錯誤訊息欄。不讀金鑰，不連輔機
  - 可觀察完成狀態：`design.md` 第 9 節「有 `ProxyJump`」「沒有 `ProxyJump`」「本機位址與查不到」「主機在 WSL」「不外流」「預覽」「請求預算（server）」七列的測試通過；沒有登記輔機回 `{ "addresses": {} }`，什麼都沒讀
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.11, 4.12_
  - _Boundary: 位址來源_
- [x] 1.2 前端讀取與兩行的名稱元件
  - 新增 `src/web/machines/useAddresses.ts`：`useAddresses(enabled)` 與 `addressText`，網址上的 `seed-address` 帶給介面，展示版不發請求
  - 新增 `src/web/machines/MachineName.tsx` 與 `MachineName.module.css`：名稱加灰色小字一行，行高固定，不折行、不截斷
  - 可觀察完成狀態：`src/web/machines/addresses.test.tsx` 通過。沒有位址那一行、空著而高度照留、「位址讀取失敗」、有值四種各畫得對；展示版一次請求都沒有；開著期間畫面重畫好幾輪，介面只被叫 1 次
  - _Requirements: 1.3, 1.11, 2.2, 2.7, 3.3, 3.4, 4.13, 4.14_
  - _Boundary: 位址來源_
- [x] 1.3 預覽的假位址與展示版排除
  - 新增 `seed/addresses/` 四份：`default`、`fail`（第一台輔機讀不到）、`fail-main`（主機讀不到）、`long`（全部 `255.255.255.255`）。每一份都有 `main`、`h0`、`h1`
  - `scripts/seed-verify.mjs` 檢查四份齊全
  - `scripts/showcase/allowlist.mjs` 明列不收這個介面與理由；`scripts/showcase/snapshot.test.mjs` 驗快照裡沒有任何位址
  - 在 `.factory/scenarios/` 登記情境：新增 `3272-machine-address.json`。`name` 是「位址：四種假位址」，`how` 寫 seed 模式在 `#` 前面加 `seed-address=default`、`fail`、`fail-main` 或 `long`，搭配 `seed-factory=helpers`（設定選單）或 `seed-machines=two`、`three`（頭像選單）；`from` 是 `specs/machine-address/`
  - 可觀察完成狀態：預覽打 `/api/machines/addresses?seed-address=<四種名稱>` 各回那一份假位址，不認得的名稱回 `default`；快照的任何檔案找不到那幾個假位址；`checks.json` 裡 `red_blocks_merge: true` 的檢查全過
  - _Requirements: 4.8, 4.9, 4.10, 4.11_
  - _Boundary: 位址來源_

- [x] 2. 設定選單
  - _Depends: 1_
- [x] 2.1 工人數變標題，下面一台一列寫位址
  - 原稿 `docs/design/worker-count/`：`README.md`、`mock.html` 的 B、`shots/b.png`、`light.png`、`dark.png`。這一筆負責 Requirement 1 第 1 至 12 條
  - `src/web/settings/SettingsContent.tsx`：有輔機時加標題「工人數」，樣式同「決定模式」；每一列的名稱換成 `MachineName`。沒有輔機時整段照舊，也不讀位址
  - `src/web/styles.css`：設定列的位址字級
  - 數字框的無障礙名稱、存檔列、「不派工」、錯誤訊息都不變
  - 新增 `seed/factory/factory-helpers-two.json`（兩台輔機），`scripts/seed-verify.mjs` 加它的檢查
  - 在 `.factory/scenarios/` 登記情境：新增 `3272-settings-helpers-two.json`。`name` 是「設定：登記了兩台輔機」，`how` 寫 seed 模式在 `#` 前面加 `seed-factory=helpers-two`，打開設定；`from` 是 `specs/machine-address/`
  - 可觀察完成狀態：`src/web/settings/SettingsContent.helpers.test.tsx` 通過。一台輔機畫「工人數」「主機」「輔機」與各自的位址；兩台畫「輔機 A」「輔機 B」；沒有輔機只有一列「工人數」、不叫位址介面；主機或輔機的位址是 `null` 時寫「位址讀取失敗」而且數字照樣能改、能存；展示版只有名稱、沒有位址那一行
  - 驗證站證據：情境「設定：登記了輔機」加「位址：四種假位址」的 `default`，亮色與深色各一張；改一台的數字、出現儲存與取消時再一張。看左邊兩行的中心跟數字框的中心對齊
  - 驗證站證據：情境「設定：輔機位子 0」加 `default`，看「不派工」跟數字框的中心對齊
  - 驗證站證據：情境「設定：登記了兩台輔機」加 `default`，看「輔機 A」「輔機 B」
  - 驗證站證據：情境「設定：登記了輔機」加 `fail`、`fail-main`、`long` 各一張。`long` 看數字框沒被擠掉
  - 驗證站證據：不加任何參數開設定（沒有登記輔機），照現在一列「工人數」。手機版沒有設定選單
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 3.4, 3.5, 4.13, 4.14_
  - _Boundary: 設定選單_

- [x] 3. 頭像選單
  - _Depends: 1_
- [x] 3.1 「機器」每一台寫位址，電腦與手機
  - 原稿 `docs/design/worker-count/`：`README.md`、`mock.html` 最下面的頭像選單、`shots/avatar.png`、`light.png`、`dark.png`。這一筆負責 Requirement 2 第 1 至 8 條與 Requirement 3 第 1 至 5 條
  - `src/web/nav/MachinesTable.tsx`：叫 `useAddresses`，名稱欄換成 `MachineName`。選單本身不動
  - `src/web/nav/MachinesTable.module.css`：有位址那一行時名稱欄固定 96 px，後面三欄平分，整列上下置中。展示版欄寬照舊
  - 可觀察完成狀態：`src/web/nav/MachinesTable.test.tsx` 與 `MachinesTable.showcase.test.tsx` 通過。電腦與手機每一台寫位址介面同一鍵的值；輔機連不上、讀取中、讀取失敗、過舊時位址照樣寫；`null` 寫「位址讀取失敗」；開著期間資料重讀好幾輪，位址介面只被叫 1 次；展示版沒有位址那一行
  - 驗證站證據：情境「機器：兩台都正常」加「位址：四種假位址」的 `default`，電腦與 390 px 寬手機，亮色與深色。看左邊兩行的中心跟數字加進度條的中心對齊
  - 驗證站證據：情境「機器：三台」加 `long`，電腦與手機。看位址完整寫出、390 px 不左右捲、後面三欄沒被擠出去
  - 驗證站證據：情境「機器：輔機連不上」「機器：輔機讀取中」「機器：狀況檔讀不到」「機器：狀況過舊」各加 `default`，電腦版。「機器：輔機連不上」手機也拍
  - 驗證站證據：情境「機器：兩台都正常」加 `fail` 與 `fail-main`，電腦與手機
  - 驗證站證據：不加任何參數開頭像選單（沒有登記輔機），沒有「機器」那一區，電腦與手機
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 3.5, 4.13, 4.14_
  - _Boundary: 頭像選單_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案（`app.ts`、`main.ts` 各掛自己的路由） | 不用等 |
| #3082 | 不是，只是改同一個檔案（`app.ts`、`main.ts` 各掛自己的路由） | 不用等 |
| #3255 | 不是，只是改同一個檔案。它加的是輔機過去紀錄的路徑與檢查，沒有位址 | 不用等 |
| #3289 | 不是，只是改同一個檔案（`app.ts`、`main.ts`、`SettingsContent.tsx`）。它讓任務頁共用設定選單的決定模式，在 `SettingsContent.tsx` 改用抽出來的元件，樣子與行為不變 | 不用等 |
| #3300 | 不是，只是改同一個檔案（`app.ts`、`main.ts`）。它的規格沒有加位址的介面 | 不用等 |
| #3310 | 不是，只是改同一個檔案（`app.ts`、`styles.css`）。它交 repo 名稱給歷史路由、搬走舊樣式 | 不用等 |
