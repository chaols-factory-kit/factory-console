# 實作任務 — task-full-history

- [x] 1. 歷史資料
- [x] 1.1 型別、合成與路由
  - 新增 `src/shared/history.ts`：`HistoryEntry`、`HistoryResponse`
  - 新增 `src/server/history/build.ts`：五種來源合成，同一個 `at` 的貼與撕合成一列，停手留言只進 `dispatch`
  - 新增 `src/server/routes/history.ts`，在 `src/server/app.ts` 註冊 `GET /api/tasks/:number/history`
  - 可觀察完成狀態：路由測試顯示編號不合法回 400、找不到回 404、請求過程沒有任何寫入的 GitHub 呼叫；合成測試顯示五種來源各產出自己的列、`entries` 新到舊、某一個來源丟錯時只有它（`status`、`pr`、`decision`、`dispatch` 同組）進 `failed` 而其他來源的列還在、沒有事件時 `entries` 與 `failed` 都是空陣列、`started_at` 為 null 的輪不進 `entries` 而 `run` 的 `failed` 寫出輪數
  - _Requirements: 3.1, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11_
  - _Boundary: 歷史資料_
  - _偏離原計畫：決定那一列的文字原本寫「用 `decisionLine`」，它在前端、帶本機時間。改成把不帶時間的那一半抽到 `src/shared/decision-text.ts`（`decisionText`），`decisionLine` 照舊在它後面接時間，右欄的字不變。_
  - _偏離原計畫：`pr` 來源沒有「開 PR」那一列。`PullRequest` 沒有開啟時間，而「連到 PR」已在 `status` 有時間。合併那一列用 `PullInfo.merged_at`，所以合成多收配到的 `PullInfo`。_
  - _偏離原計畫：`run` 的 `failed` 原因寫「第 N、M 輪沒有開始時間」，把輪數寫出來。_
- [x] 1.2 前端讀取
  - `src/web/api.ts` 加 `fetchHistory`，讀不到丟錯
  - 新增 `src/web/task/history/useTaskHistory.ts`：掛載讀一次；這一筆的狀態標籤數、PR 數、留言數任一個變了才重讀
  - 可觀察完成狀態：hook 測試顯示掛載讀一次、輪詢帶來沒有變化的任務時不再讀、標籤數變了再讀一次；請求預算測試在假時鐘走 60 秒內 `/history` 不超過 1 次
  - _Requirements: 2.2_
  - _Boundary: 歷史資料_
  - _偏離原計畫：`useTaskHistory(number, counts)` 的數量由呼叫端傳（`Task` 沒有留言數），所以這一塊只定 `HistoryCounts` 的形狀；怎麼從 `Task` 算出三個數字在第 2 塊接。另外多回一個 `retry`，給「全部都讀不到」的重試用。_
- [x] 1.3 初始資料
  - 新增 `seed/timeline/2381.json`、在 `seed/issues.json` 加一筆任務：五種來源都有、某一天事件超過 20 列、有一句超過 200 字、有一輪結果是失敗
  - `scripts/seed-verify.mjs` 檢查這幾種情況；比對從 `seed/` 讀，不寫死筆數
  - `docs/tech-spec.md` 資料模型表加 `HistoryResponse`
  - 可觀察完成狀態：`npm run seed:verify` 通過，而且把那筆任務的時間線拿掉就失敗
  - _Requirements: 6.2_
  - _Boundary: 歷史資料_
  - _偏離原計畫：`seed/timeline/2381.json` 要有人讀，所以 `src/server/source/seed.ts` 的 `getTimeline` 在 `issues.json` 那一筆的 `timeline` 是空的、而 `seed/timeline/<編號>.json` 存在時讀它。新增的任務停在 `fac-in-pr`，不是關卡：停在關卡會多出一筆待決定，`seed/poll/clear.json` 套用後就不是 0 筆。_
  - _偏離原計畫：「有一句超過 200 字」檢查的是時間線裡一則留言的全文。歷史上的一句話最多 80 字（設計第 11 節），所以 200 字的那一句只會出現在來源，不會出現在列上。_
  - _偏離原計畫：`seed-verify.mjs` 從 `seed/` 的原始檔判斷五種來源與各情況，不呼叫合成本身。命令列外殼用 strip-only 模式載入，載不了 `app.ts`。實際合成由 `src/server/routes.history.test.ts` 對同一份 `seed/` 驗。_
  - 驗證：沒有可操作的畫面，證據指向測試

- [x] 2. 歷史頁
- [x] 2.1 網址與跟隨
  - `src/web/route.ts` 認 `#/task/<編號>/history`；`src/web/task/stepHref.ts` 加 `historyHref`、`historyOfSegments`
  - `src/web/task/useFollow.ts`：有 `history` 時不算跟隨中
  - `src/web/App.tsx`、`src/web/task/TaskRoute.tsx` 把 `history` 傳到 `TaskPage`
  - 可觀察完成狀態：`parseRoute("#/task/12/history")` 回 `history: true` 且 `station` 為 null；`#/task/12/history/3` 與其他舊網址的解析結果不變、沒有 `history` 欄位；`useFollow` 測試顯示有 `history` 時 `following` 為 false
  - _Requirements: 2.1, 2.2_
  - _Boundary: 歷史頁_
- [x] 2.2 頁面與列表
  - 新增 `src/web/task/history/HistoryPage.tsx`、`HistoryRow.tsx`、`history.module.css`
  - `src/web/task/TaskPage.tsx`：有 `history` 時中欄畫 `HistoryPage`，左欄與右欄不動
  - 標題「完整歷史」與一行編號、筆數、時間範圍；依日期分組、新到舊；每列時間、色點加來源字、一句白話；`run` 的列有進那一輪的連結
  - 六個篩選 chip 單選；原始資料勾選預設收起；兩者都不改網址
  - 「回到」連結：有記到進來前的站就連到那一站，沒有就連到任務頁網址
  - 空狀態、篩完沒有、某來源讀不到、全部讀不到（有重試）各自的文字
  - 可觀察完成狀態：元件測試顯示日期分組與排序正確、六個篩選各自只留該來源的列、篩完沒有時寫「這個來源沒有紀錄」、沒有事件寫「還沒有紀錄」、原始資料預設沒有等寬行而勾了每列都有、點了篩選與原始資料後 `location.hash` 不變、回到連結兩種目的地、某來源讀不到時該來源的警告出現而其他列仍在；CSS 測試顯示 chip 與時間有 `nowrap`、一句白話有刪節號且 `title` 有全文、內文有兩行上限與 `overflow-wrap: anywhere`、歷史頁沒有粗體；標題沒有問號也沒有問號說明
  - _Requirements: 2.1, 2.3, 2.4, 2.5, 3.2, 3.3, 3.8, 3.10, 3.11, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - _Boundary: 歷史頁_
  - _偏離原計畫：`useTaskHistory` 設計寫在 `TaskPageBody` 呼叫一次，現在改在歷史頁自己（`HistoryRoute`）呼叫。右欄還沒用它，放在 `TaskPageBody` 會讓每個任務頁多一次 `/history`，請求預算測試會紅。第 3 塊右欄要共用時再提到 `TaskPageBody`。_
  - _偏離原計畫：一筆任務的留言數從 `task.line.stations[].comments` 加總，所以 `mergeSlim.test.tsx` 的讀取點清單多登記 `task/history/HistoryPage.tsx`。_
  - _偏離原計畫：歷史頁標題與日期小標用 `font-weight: 400`，不靠預設的粗體，符合「歷史頁沒有粗體」。畫面稿的標題是粗的。_
  - 驗證站證據：歷史頁的截圖，含來源最多與文字最長的一天，全部、一個來源、勾了原始資料各一張
  - 驗證站證據：打一個不存在的任務編號的歷史網址，錄到找不到

- [x] 3. 右欄入口
- [x] 3.1 按鈕取代標籤經過
  - 新增 `src/web/task/history/HistoryLink.tsx`、`historyLink.module.css`
  - `src/web/task/InfoRail.tsx`：拿掉「標籤經過」那一區，換成 `HistoryLink`；`InfoRail.test.tsx` 的「標籤經過」測試改成新的
  - 按鈕連到 `historyHref`；右邊筆數；下面一行淡色字寫最近一筆的時間與一句白話，單行刪節號、`title` 有全文
  - 沒有事件寫 0 與「還沒有紀錄」；讀不到在按鈕下面寫讀不到，按鈕仍是連結
  - 右欄不加 `max-height`、不加捲軸
  - 可觀察完成狀態：測試顯示右欄沒有「標籤經過」文字、有一個連到 `#/task/<編號>/history` 的連結；筆數與最近一筆跟 `useTaskHistory` 的第一列一致；0 筆與讀不到各自的文字；CSS 測試顯示這一區沒有 `max-height`、`overflow`，最近一筆有刪節號，chip 有 `nowrap`；標題沒有問號也沒有問號說明；320 px 抽屜與右欄用同一個元件，沒有第二份樣式
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - _Boundary: 右欄入口_
  - _偏離原計畫：`useTaskHistory` 提到 `TaskPageBody`（`HistoryPage.tsx` 的 `useHistoryOf(task)` 包住數量的算法），右欄的 `HistoryLink` 與中欄的歷史頁共用同一份結果；原本的 `HistoryRoute` 拿掉。`InfoRail` 多一個選填的 `history` 屬性，沒傳就只畫按鈕。右欄區塊名是 `history`（標題「歷史」），不是 `labels`。每個任務頁多一次 `/history`，所以請求預算測試把它列為已知、限 1 次，抽屜的 `MAX_OPEN` 從 3 改 4。_
  - 驗證站證據：右欄 300 px 與窄視窗抽屜 320 px 的截圖，各有值最長的情況（最近一筆很長、筆數很大），另有 0 筆與讀不到各一張
  - 驗證站證據：點按鈕進歷史頁，中欄換成歷史頁、左欄右欄不動、重整還在

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2380 task-right-decisions | 不是，只是改同一個檔案。#2380 在 `TaskPage.tsx` 加 `DecidedBlock` 與 `jump`、在 `InfoRail.tsx` 改決定區；這一份在 `TaskPage.tsx` 加 `history` 分支、在 `InfoRail.tsx` 換掉「標籤經過」那一區 | 不用等 |
