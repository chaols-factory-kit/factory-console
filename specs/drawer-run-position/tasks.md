# 實作任務 — drawer-run-position

順序：1 → 2 → 3 → 4。一個頂層項目開成一筆子任務。

- [x] 1. 讀指定的一輪

子任務內文單獨一行寫 `驗證：沒有可操作的畫面`。

- [x] 1.1 位置的型別與純函式
  - 新增 `src/shared/run-position.ts`：`Position`、`RunAt`、`RoundAtResult`、`RUN_KEY_RE` 與五個函式，照 design 第 6 節
  - 可觀察完成狀態：測試看得到三種位置轉成網址段再解回來一樣，認不得的寫法回 `null`，同一行字換清單記號或前後空白得到同一個雜湊
  - _Requirements: 1.1, 1.9_
  - _Boundary: 讀指定的一輪_

- [x] 1.2 只讀路由 `GET /api/tasks/:number/rounds/:key`
  - 新增 `src/server/runs/round-at.ts`，在 `src/server/routes/run-record.ts` 加路由，seed 模式照 `seed/run-logs/index.json` 找
  - `composeRun` 多收上限，多回「讀檔失敗」。現有三支路由的上限不變
  - 「還在不在跑」的判斷抽成一個函式，兩支路由共用
  - 可觀察完成狀態：design 第 6 節邊界條件那張表一列一個測試。測試另外看得到超過 4000 字的輸出完整回來、超過 16 MiB 時 `cut` 是 `true`、憑證先遮再截、刪掉較舊的檔再加新的檔後同一個 key 仍讀到同一輪、一次請求 `.jsonl` 與 `.log` 各開一次。現有的執行紀錄測試不改而通過
  - _Requirements: 1.9, 4.4, 6.4, 7.1_
  - _Boundary: 讀指定的一輪_

- [x] 1.3 各站平常與這一輪的耗時
  - `typical-cache.ts` 多算各站平常的 token，多一個 `stats()`，`get()` 回的東西不變
  - `traces.ts` 的根多帶 token，加讀單一輪耗時的函式
  - `app.ts` 把現有的平常快取傳給新路由
  - 可觀察完成狀態：測試看得到 `typical` 是同一站所有任務、所有輪的中位數，少於 3 輪回 `null`，沒有動作紀錄檔時這一輪耗時取執行紀錄的總計，快取沒變時讀 0 個動作紀錄檔。`npm test` 全綠
  - _Requirements: 5.3_
  - _Boundary: 讀指定的一輪_

- [x] 2. 預覽初始資料

這一筆等 1：連結裡那一句的雜湊要用 `sentenceIdOf` 算。子任務內文寫明「改 `contract.json` 的 `preview.scenarios`」。

- [x] 2.1 一筆帶位置連結的任務與它的紀錄
  - 新增 `seed/issues/9796.json`，一筆開著的任務。`seed/run-logs/index.json` 加它的輪
  - 新增 `seed/run-records/20261204-090000-fac-verify-9796.jsonl` 與 `.log`：超過 60 個動作、至少 4 個失敗、1 個被擋、至少一個超過三行的指令與一個很長的路徑、至少 5 個有花多久、中途說一次話、最後的輸出超過 4000 字，「## 工廠回饋」排在最後面
  - 新增 `seed/traces/20261204-090000-fac-verify-9796.json` 與 `seed/traces/t9796-verify-usual.json`：前者跑很久、token 很多，後者三輪平常的驗證
  - 任務內文放五個帶位置的連結：一個動作、工人最後說的一句（工廠回饋那一行）、整輪、一個指到不存在的輪、一個指到不存在的動作
  - 可觀察完成狀態：有測試把 9796 內文的五個連結用 `parsePosition` 解開，再打 `rounds/:key`。前三個指到的動作與那一行真的在這一輪裡，後兩個真的指不到。同一個測試看得到這一輪的耗時與 token 都是平常的 2 倍以上
  - _Requirements: 3.2, 4.3, 5.1, 5.2_
  - _Boundary: 預覽初始資料_
  - _偏離原計畫：design 的檔案清單沒有 `scripts/seed-verify*`。`seed/traces/` 的內容雜湊釘在 `scripts/seed-verify.mjs`，加檔要跟著改。9796 也有被擋的動作與偏高的輪，`scripts/seed-verify.test.mjs` 三條「拿掉就失敗」的清單要加上新檔。9796 不帶等級標籤：帶了會把 `move-three.json` 換框的一筆擠出框的前 3 位_

- [x] 2.2 登記預覽情境
  - `.factory/contract.json` 的 `preview.scenarios` 加一條，`name` 是「任務抽屜停在指定位置」
  - `how` 寫出 2.1 那五個網址。另外寫兩個用現有資料的網址：`#/task/9704/at/20261204-115700-fac-implement/total`（還在跑）與 `#/task/9703/at/20261204-110000-fac-implement/total`（讀不到）。`from` 寫 `specs/drawer-run-position/`
  - 可觀察完成狀態：`contract.json` 有這一條。`npm test` 全綠，`npm run seed:verify` 通過
  - 驗證站證據：電腦與 390 寬手機開 9796 的任務頁，看得到那一輪驗證站的執行紀錄
  - _Requirements: 3.2, 4.3, 5.1_
  - _Boundary: 預覽初始資料_
  - _偏離原計畫：驗證站證據要 390 寬手機的任務頁看得到驗證站的執行紀錄，而手機版任務頁的驗證站原本沒有讀輪清單。退回後在這一筆改了 `src/web/mobile/MobileStepper.tsx`（design 的檔案清單沒有它），掛上驗證站時讀輪清單。情境另外寫明只要 #9703、#9704、#9796，網址帶 `?seed-tasks=`_

- [x] 3. 定位畫面與整頁

這一筆等 1 與 2。

- [x] 3.1 網址
  - `route.ts` 認 `at` 段，`App.tsx` 照螢幕寬度把帶位置的路由換成電腦版或手機版，`api.ts` 加 `fetchRoundAt`
  - 可觀察完成狀態：測試看得到沒有 `at` 段的網址解析結果不變，認不得的 `at` 段在電腦版換成任務頁、在手機版回首頁，電腦版與手機版的帶位置網址在另一種寬度停在同一個位置
  - _Requirements: 1.3, 1.4, 7.4_
  - _Boundary: 定位畫面與整頁_

- [x] 3.2 定位畫面
  - 新增 `src/web/task/position/`：`PositionView`、`PositionCalls`、`PositionSaid`、`PositionTotal`、`useRoundAt`、`useLandOnce` 與樣式
  - `RunCalls.tsx` 把「動作與說的話合併」匯出共用，行為不變
  - 三種位置、倍數、指不到、捲動，照 design 第 6 節的表
  - 可觀察完成狀態：測試看得到三種位置各自的內容與框住的東西、指不到那張表一列一個情況、倍數那張表一列一個情況、花最久的 5 個照開始時間排、重讀後 `scrollIntoView` 次數不增加、做完的輪 60 秒內打 `rounds` 恰 1 次、跑著的輪不超過 13 次、分頁藏起來不打
  - _Requirements: 2.2, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 4.5, 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 6.1, 6.2, 6.3, 6.5, 6.6, 7.1, 7.2, 7.3, 8.3, 8.4_
  - _Boundary: 定位畫面與整頁_
  - _偏離原計畫：design 的檔案清單沒有 `position/splitLine.ts`、`run/callText.ts`、`run/callCost.ts`。一句話的切段放在 `splitLine.ts`。動作那一行的字（`rawTarget`）放在 `callText.ts`，工廠回饋那一段（`feedbackParts`）放在 `callCost.ts`，跟原本處理同一份字的函式在一起_

- [x] 3.3 接上整頁
  - `TaskPage.tsx` 中欄有 `at` 就畫定位畫面，`TaskRoute.tsx` 傳 `at`，`useFollow.ts` 有 `at` 不算跟隨中
  - `MobileTask.tsx` 有 `at` 就畫「‹ 回任務頁」與定位畫面
  - 可觀察完成狀態：測試看得到電腦版整頁左欄右欄照舊、中欄是定位畫面，手機版有回任務頁的連結、沒有步驟列。`npm test` 全綠
  - 驗證站證據：用情境「任務抽屜停在指定位置」，直接貼網址開整頁。電腦與 390 寬手機各看動作、一句話、整輪，深色再各看一次。另外看指不到的兩個、還在跑、讀不到，以及手機開電腦版網址
  - _Requirements: 2.4, 2.5_
  - _Boundary: 定位畫面與整頁_

- [ ] 4. 抽屜與連結

這一筆等 3。

- [ ] 4.1 抽屜堆疊記位置
  - `TaskDrawerContext.tsx` 堆疊每一格記編號與位置，多一個 `currentAt`
  - `TaskLinkDrawer.tsx` 有位置就畫定位畫面，「開整頁」帶位置
  - 可觀察完成狀態：design 第 6 節堆疊那張表一列一個測試。測試另外看得到有位置時沒有步驟列與資訊欄、寬度與標頭不變、「上一筆」停回原本的位置、「開整頁」的網址帶位置、手機返回只關抽屜
  - _Requirements: 1.2, 1.6, 1.7, 2.1, 2.3, 8.1, 8.2_
  - _Boundary: 抽屜與連結_

- [ ] 4.2 攔下帶位置的連結
  - `taskLink.ts` 認出位置，`Text.tsx` 傳位置，`DrawerTask.tsx` 把帶位置的網址交給抽屜，文件層級加一個監聽
  - 可觀察完成狀態：測試看得到三處各自開得出抽屜、底下那一頁的網址不變，修飾鍵、非左鍵、`target="_blank"`、已經處理過的點擊放行，不帶位置的連結照舊。現有的抽屜、執行紀錄、路由測試不改而通過。`npm test` 全綠
  - 驗證站證據：用情境「任務抽屜停在指定位置」，從 9796 的內文點連結。電腦與 390 寬手機各看三種位置、換到另一個位置、「開整頁」停在同一處。手機另看按返回只關抽屜。深色看一次。點不帶位置的任務連結，抽屜照舊
  - _Requirements: 1.5, 1.8_
  - _Boundary: 抽屜與連結_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`contract.json` 各加各的情境） | 不用等 |
| #3061 | 不是，只是改同一個檔案（`contract.json` 各加各的情境） | 不用等 |
| #3068 | 不是，只是改同一個檔案（它在中欄掛 class、改有圖的段落、加自己的情境；這一筆在中欄畫定位畫面、改任務連結） | 不用等 |
