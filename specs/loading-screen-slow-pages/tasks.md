# 實作任務 — loading-screen-slow-pages

- [x] 1. A. 共用串流器與讀取畫面
- [x] 1.1 型別、項目名稱、`initialLoad` 帶 keys
  - `src/shared/model.ts`：`LoadKey` 加 `gates`、`factory`、`weekly`；加 `PageLoadEvent<T>`
  - `src/web/load/Details.tsx`：`TEXT` 加三項（名稱與說明照 design 6.1）
  - `src/web/load/useLoad.ts`：`initialLoad(startedAt, keys?)`，`keys` 預設 `LOAD_KEYS`
  - 可觀察完成狀態：不帶 `keys` 時 `initialLoad` 的輸出與現在逐欄相同（首頁既有測試不改就綠）；帶 `["gates", "factory"]` 時 `lines` 恰為那兩行；`TEXT` 對每一個 `LoadKey` 都有名稱與說明；型別檢查通過
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.3, 4.1_
  - _Boundary: A. 共用串流器與讀取畫面_
- [x] 1.2 server 的 `streamLoad` 與預覽參數
  - 新增 `src/server/routes/stream-load.ts`：順序、`count`、失敗、找不到、取消、每項之間讓出，照 design 6.1
  - `seed-page-slow`（0 到 5000 毫秒）、`seed-page-fail`（該路由項目 key 之一）只在 seed 模式讀
  - 可觀察完成狀態：測試證明項目依呼叫端順序開始、`count` 單調、結尾恰一行 `result`；某一項失敗後只有一行 `fail` 且之後沒有事件；`finish` 回 `undefined` 時送 `not-found` 且沒有 `fail`；取消後不再送；一項裡同步讀檔時，前一項的 `done` 先於它被送出（有讓出）；seed 模式帶 `seed-page-slow=300` 時事件之間有延遲、`count` 分好幾段；帶 `seed-page-fail=<key>` 時那一項送 `fail` 且原因是「預覽模擬的讀取失敗」；GitHub 模式帶同樣的參數沒有延遲也沒有失敗；超出範圍的毫秒數被夾住
  - 驗證：沒有可操作的畫面
  - _Requirements: 3.1, 3.3_
  - _Boundary: A. 共用串流器與讀取畫面_
- [x] 1.3 `usePageLoad` 與延遲 1 秒
  - 新增 `src/web/load/usePageLoad.ts`，介面照 design 6.1
  - 可觀察完成狀態：用假計時器的測試證明：1 秒內讀完 `visible` 一直是假；超過 1 秒 `visible` 變真；讀完後計時器被清掉；失敗時 `visible` 立刻為真、`LoadState.failed` 為真、原因是原文；`http-fail`、斷線當成失敗；`not-found` 的狀態；`retry` 後回到 `loading` 且秒數從 0 起算；離開時請求被中止；`url` 是 `null` 時不發請求
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.5, 2.1, 2.2, 3.1, 3.3_
  - _Boundary: A. 共用串流器與讀取畫面_
- [x] 1.4 `LoadingScreen` 小尺寸與預覽登記
  - _偏離原計畫：design 寫 `streamLoad` 收 `stages` 與 `finish`；實作改成收一個 `plan(stage)` 函式，由呼叫端用 `await` 或 `Promise.all` 決定哪幾項同時開始，回傳結果或 `undefined`（找不到）。行為相同，順序與並行更直接。另 `LoadingScreen compact` 沒給 `only` 時列 `state` 帶的每一項，不然這幾項不在擋住進入的四類裡，百分比永遠是 0。_
  - `LoadingScreen.tsx`、`Details.tsx` 加 `compact`、`title`；`styles.css`、`mobile/mobile.css` 只加 `.loading-screen.compact` 一組
  - 改 `contract.json` 的 `preview.scenarios`：加「慢頁讀取慢」「慢頁讀取失敗」兩條，`how` 寫設定、規格、用量每週、用量在哪四處各自的網址怎麼加，`from` 為 `specs/loading-screen-slow-pages/`
  - 可觀察完成狀態：不給 `compact` 時輸出與現在逐字相同（首頁、任務頁、更新日誌的既有測試不改就綠）；給 `compact` 時沒有品牌字與 repo，詳細只有一個清單、沒有「不擋進入」，有進度條、百分比與秒數、正在讀的一行、關鍵詞說明；`title` 生效；失敗時照首頁的失敗樣子標出那一項與原文；`contract.json` 是合法 JSON、`scenarios` 多兩條、`seed-fail-whitelist.test.ts` 不改就綠
  - 驗證：沒有可操作的畫面（B、C、D 才接上；兩條情境在那三塊合併之前還操作不到，這是已知的）
  - _Requirements: 1.2, 1.3, 1.7, 4.1_
  - _Boundary: A. 共用串流器與讀取畫面_

- [x] 2. B. 設定
- [x] 2.1 `/api/settings/load` 路由
  - `settings/read.ts` 抽出 `readSettingsFiles`（`readSettings` 改用它，行為不變）；新增 `settings-load.ts`；`app.ts` 註冊
  - 可觀察完成狀態：路由測試證明 `gates`、`factory` 兩項同時開始、各自 `done`、結尾恰一行 `result`；`result.body` 與 `GET /api/settings` 逐欄相等（含 `seed-factory` 各值）；讀檔失敗、沒有憑證、讀取來源不能讀設定時沒有 `fail`，`result` 帶與原路由相同的失敗文字；`seed-page-fail=gates` 時 `gates` 送 `fail`；請求預算：`readDefaultBranchFile` 至多兩次，超過就紅；`readSettings` 與原路由的既有測試不改就綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: B. 設定_
- [x] 2.2 設定頁第一次讀換上讀取畫面
  - `SettingsContent` 第一次讀用 `usePageLoad`；`visible` 前畫 `SettingsSkeleton`，之後畫 `LoadingScreen compact`；儲存後重讀與 `useGateSettings` 不動
  - _偏離原計畫：呼叫端自己傳 `load`（既有測試）或展示版（靜態快照沒有 `/load`）時，第一次讀照舊走原本的直接讀，不經 `usePageLoad`。正式的本機畫面都走新路。_
  - 可觀察完成狀態：元件測試證明 `visible` 為假畫占位、為真畫讀取畫面（兩項細節、關鍵詞說明）、`ready` 換成內容；失敗畫原文；第一次讀只打 `/api/settings/load`、不打 `/api/settings`；儲存後的重讀不回到讀取畫面；手機窄螢幕的元件測試無橫向捲動
  - 驗證站證據：開設定、網址加 `?seed-page-slow=1500`，桌面與手機各錄到進度條分段走完並換成內容；加 `?seed-page-fail=factory` 錄到失敗那一項與原文；加 `?seed-page-slow=300` 錄到不出現讀取畫面
  - _Requirements: 1.1, 1.5, 1.6, 2.1, 2.2, 3.3_
  - _Boundary: B. 設定_

- [x] 3. C. 規格
- [x] 3.1 `/api/specs/:feature/load` 路由
  - 新增 `specs-load.ts`；把 `readSpec` 的組裝抽成兩邊共用的函式；`app.ts` 註冊
  - 可觀察完成狀態：路由測試證明 `specs` 項帶 `count`、結尾恰一行 `result`；`result.body` 與 `GET /api/specs/:feature` 逐欄相等（含 `simulatedReader` 的預覽情境）；沒有 `spec.json` 時送 `not-found` 且沒有 `fail`；功能名稱不合法回 400、沒有讀取來源回 404；`seed-page-fail=specs` 時送 `fail`；請求預算：`listSpecFiles` 至多一次，超過就紅；原路由的既有測試不改就綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: C. 規格_
- [x] 3.2 更新日誌細節與手機規格頁換上讀取畫面
  - _偏離原計畫：design 沒寫第一次讀的途中 `readAt` 變了怎麼辦。實作改成：途中變過就在第一次讀完之後補一次原路由的重讀，不然那一次的新資料會漏掉。另預覽參數 `seed-page-slow`、`seed-page-fail` 只從網址的 `?` 部分原樣帶給 `/load`，由 `pageLoadUrl` 白名單過濾。_
  - `UpdateLogDetail` 的 `ThenSpec` 換 `usePageLoad`；`MobileSpec` 第一次的 `load()` 走串流，之後的重讀照舊走原路由
  - 可觀察完成狀態：元件測試證明 `visible` 為假畫占位、為真畫讀取畫面（一項細節、關鍵詞說明）、讀完換成內容；`not-found` 與失敗在原處顯示原文；`MobileSpec` 第一次讀只打 `/load`，`readAt` 變了的重讀走原路由且不回讀取畫面，且原有的「重讀失敗」橫幅照舊；桌面 `SpecRedirect` 與任務頁規格分頁的既有測試不改就綠
  - 驗證站證據：開更新日誌一則已上線任務的規格（桌面與手機）、手機規格頁，網址加 `?seed-page-slow=1500`，錄到進度條走完並換成內容；加 `?seed-page-fail=specs` 錄到失敗原文；窄螢幕沒有橫向捲動
  - _Requirements: 1.1, 1.5, 1.6, 2.1, 2.2, 3.3_
  - _Boundary: C. 規格_

- [x] 4. D. 用量每週與在哪
- [x] 4.1 `/api/usage/weekly/load` 與 `/api/usage/where/load` 路由
  - 在 `usage-weekly.ts`、`usage-where.ts` 的 register 函式內各加一條，共用原有的 `dirs`、`cache`
  - 可觀察完成狀態：路由測試證明每週的 `traces` 完成後 `weekly` 才開始、`weekly` 的 `count` 是 1／3、2／3、3／3、結尾恰一行 `result`；在哪只有 `run`、`done` 與 `result`；兩條的 `result.body` 與各自原路由逐欄相等（含 `seed-where` 各值與 `?range=`）；讀不到目錄時沒有 `fail`，`result` 是與原路由相同的 `ok: false` 形狀；`seed-page-fail` 可選的 key 各自生效；請求預算：目錄至多讀一次，超過就紅；原路由的既有測試不改就綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: D. 用量每週與在哪_
- [x] 4.2 兩區第一次讀換上讀取畫面
  - _偏離原計畫：design 寫 `useWeekly` 的 `fetcher` 預設是 `fetchWeekly`。實作改成沒給 `fetcher` 就走串流，給了才照舊用它；重讀沒給時用 `fetchWeekly`、`fetchWhere`。另新增 `readWhereRoundsSigned`（`readWhereRounds` 同一段，多帶回目錄簽章），讓每週的 /load 只讀一次目錄。`usePageLoad` 只把 run、count、done 交給進度，其他事件丟掉（原本未知事件會讓 `load` 變成 undefined）。_
  - `useWeekly`、`useWhere` 第一次讀走串流，`tick`、切範圍的重讀照舊；`WeeklySection`、`WhereSection` 只在自己那一區畫讀取畫面；給了 `fetcher` 就不走串流
  - 可觀察完成狀態：元件測試證明 `visible` 為假畫現有占位、為真只在那一區畫讀取畫面（標題、說明列、時間範圍按鈕、同頁其他區塊照常）、讀完換成內容；失敗時那一區寫「讀取失敗」原有的那一行；`tick` 變了與切時間範圍的重讀不回讀取畫面；給了 `fetcher` 時不打 `/load`；`UsagePage` 與兩區的既有測試不改就綠；時間線與報告區塊的畫面不變
  - 驗證站證據：開用量頁、網址加 `?seed-page-slow=1500`，桌面與手機各錄到「每週」「在哪」兩區各自走完進度條並換成內容、同頁其他區塊一直都在；加 `?seed-page-fail=traces` 錄到失敗原文；窄螢幕沒有橫向捲動
  - _Requirements: 1.1, 1.4, 1.5, 1.6, 2.1, 2.2, 3.3, 4.2_
  - _Boundary: D. 用量每週與在哪_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049（`showcase-preview`）、#1891（`task-direct-open`） | 都碰 `.factory/contract.json`，各加各的情境，名稱不同。不用等 |
| #1856（`relations-auto-reread`） | 都碰 `src/web/mobile/MobileSpec.tsx`。它拿掉 `RetryBar`，這一筆改第一次讀取。不用等 |
| #1891（`task-direct-open`） | 都碰 `src/shared/model.ts` 與 `src/web/load/useLoad.ts`。加的不是同一個東西（它改 `TaskLoadEvent` 與 `useLoad(start)`，這一筆加 `PageLoadEvent`、三個 `LoadKey` 與 `initialLoad` 的參數）。不用等 |
