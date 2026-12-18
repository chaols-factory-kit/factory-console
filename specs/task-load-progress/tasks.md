# 實作任務 — task-load-progress

- [x] 1. A. 共用型別與讀取器
- [x] 1.1 事件型別、四項清單、通用讀取器
  - `src/shared/model.ts` 加 `TaskLoadEvent`；`src/web/load/pageNeeds.ts` 加 `TASK_LOAD_KEYS`（`tasks`、`pulls`、`specs`、`timeline`）
  - `src/web/load/useLoad.ts` 抽出 `readEvents(doFetch, url, emit, signal)`，`runLoad` 改用它，原因文字不變
  - 可觀察完成狀態：`useLoad.test.ts` 既有的 `runLoad` 測試不改就綠；新增的 `readEvents` 測試涵蓋切在中間的資料、非 200、沒有內容、解析失敗、串流提早結束五種，原因文字與 `runLoad` 一字不差；`TASK_LOAD_KEYS` 恰為那四個 key
  - 驗證：沒有可操作的畫面
  - _Requirements: 4.3_
  - _Boundary: A. 共用型別與讀取器_

- [x] 2. B. 串流路由與預覽情境
- [x] 2.1 `/api/tasks/:number/load` 路由
  - 新增 `src/server/routes/task-load.ts`，在 `app.ts` 註冊；`read.ts` 只把 `toTask`、`seedCacheNumber`、`queueReader` 加 `export`
  - 事件順序與失敗、找不到、取消照 design 6.2
  - 可觀察完成狀態：路由測試證明三項同時開始、`timeline` 在三項完成後才開始、`count` 單調、結尾恰一行 `task`；某一項失敗後只有一行 `fail` 且之後沒有事件；清單裡沒有這一筆時送 `not-found`、沒有 `fail`；沒有任何一筆資料（空清單）時也是 `not-found`；`task` 與舊路由同一筆的回應逐欄相等；舊路由的既有測試不改就綠；請求預算測試：`listTasks`、`listPulls`、`listSpecFiles`、`getTimeline` 各至多一次，超過就紅
  - 驗證：沒有可操作的畫面
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_
  - _Boundary: B. 串流路由與預覽情境_
- [x] 2.2 預覽情境與登記
  - `seed-task-slow`（0 到 5000 毫秒）、`seed-task-fail`（四個 key 之一），只在 seed 模式讀
  - 改 `contract.json` 的 `preview.scenarios`：加「任務頁讀取慢」「任務頁讀取失敗」兩條，`from` 為 `specs/task-load-progress/`
  - 可觀察完成狀態：測試證明 seed 模式帶 `seed-task-slow=300` 時事件之間有延遲、`count` 分好幾段；帶 `seed-task-fail=specs` 時 `specs` 項送 `fail` 且原因是「預覽模擬的讀取失敗」；GitHub 模式帶同樣的參數沒有延遲也沒有失敗；超出範圍的毫秒數被夾住；`contract.json` 是合法 JSON，`scenarios` 多兩條，`seed-fail-whitelist.test.ts` 不改就綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: B. 串流路由與預覽情境_

- [ ] 3. C. 任務頁換上讀取畫面
- [ ] 3.1 `useFullTask` 讀串流
  - 改讀 `/api/tasks/:number/load`，回傳加 `load` 與 `not-found`；預覽參數照 `loadUrl` 的寫法放行白名單
  - 可觀察完成狀態：`useFullTask` 測試涵蓋進度推進到 100%、`task` 事件之後換成完整版、`fail` 後是 `failed` 且有原因原文（包含 `specs` 項）、串流中斷是 `failed`、`not-found` 事件是 `not-found`、`retry` 後回到 `loading` 且秒數重算、離開時請求被中止、不是精簡版時不發請求
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.4, 3.2, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: C. 任務頁換上讀取畫面_
- [ ] 3.2 桌面與手機任務頁畫讀取畫面
  - `TaskPage` 與 `MobileTask` 讀取中畫 `LoadingScreen`（`only` 為 `TASK_LOAD_KEYS`），失敗畫原因與重試，找不到畫「找不到 #n」；`App.tsx` 把 `load` 傳給 `TaskPage`
  - 可觀察完成狀態：桌面與手機的元件測試都看得到進度條、百分比、秒數、展開後的四項細節與關鍵詞說明；讀完換成內容；`failed` 有原文與重試；`not-found` 不出現讀取失敗；手機是單一一個讀取畫面；`load` 沒給時桌面仍畫舊的占位
  - 驗證站證據：開已關任務頁、網址加 `?seed-task-slow=1500`，桌面與手機各錄到進度條分段走完並換成內容；加 `?seed-task-fail=specs` 錄到失敗原因與重試；手機窄螢幕沒有橫向捲動
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.4_
  - _Boundary: C. 任務頁換上讀取畫面_

## 跟別的規格重疊

第 2 與第 3 塊的檔案跟下列規格重疊，都只是改同一個檔案，加的不是同一個東西，不用等：

| 規格 | 怎麼辦 |
|---|---|
| #1873（`task-detail-speed`） | 都碰 `src/server/routes/read.ts`。這一筆只加 `export`。不用等 |
| #1049（`showcase-preview`）、#1748（`task-run-record`） | 都碰 `.factory/contract.json`（各加各的情境）。#1748 另碰 `src/web/task/TaskPage.tsx`。不用等 |
| #1856（`relations-auto-reread`） | 都碰 `src/web/App.tsx`。不用等 |
