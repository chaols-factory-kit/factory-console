# 實作任務 — task-direct-open

- [x] 1. A. 單筆讀取來源
- [x] 1.1 `ReadSource` 加 `listPullsForTask`、`getBlocking`，github、seed、快取層各實作
  - `types.ts` 加兩個方法的簽名與註解；`github.ts` 用 `pulls?head=<org>:task/<n>` 加時間軸的交叉引用；`getBlocking` 讀 `issues/{n}/dependencies/blocking`
  - `seed.ts` 從 seed 資料算同樣的結果；`cached.ts` 轉接，不暫存
  - 新增 `singleRead.test.ts`
  - 可觀察完成狀態：測試顯示 `listPullsForTask(n)` 與 `matchPulls(n, 全部 PR)` 對同一份資料結果相同（分支符合、只有內文關掉、兩者都有、都沒有四種）；`getBlocking` 空與多筆都對；`npm test` 綠，沒有任何呼叫端改動
  - _Requirements: 2.3, 2.4_
  - _Boundary: A. 單筆讀取來源_

- [x] 2. B. 單筆讀取路由
- [x] 2.1 `/api/tasks/:number/load` 改成只讀這一筆
  - `tasks` 項改 `getTask`，非 `found` 送 `not-found`；`pulls` 項改 `listPullsForTask`；`specs` 項只讀這一筆的規格，來源沒有單份讀法就維持 `listSpecFiles` 並在 PR 內文說明
  - 新增 `relations` 項（`getRelations` 加 `getBlocking`），失敗只送那一項的 `fail`，不擋 `task`
  - `task` 事件加 `relations` 與 `neighbors`；`model.ts` 的 `TaskLoadEvent`、`RawRelations` 跟著改；`seed-task-fail` 加 `relations`
  - 可觀察完成狀態：同一筆任務（開著與已關各一）`task` 事件裡的任務與 `assembleTasks` 結果逐欄相等；請求預算測試用計數的假來源，`listTasks`、`listPulls` 為 0 次，總請求數不超過 8，超過就紅；`relations` 失敗時仍送 `task` 且關係標成失敗；找不到送 `not-found` 不送 `fail`；既有的 `useFullTask` 測試不改仍綠
  - _偏離原計畫：`specs` 項來源沒有單份讀法，維持 `listSpecFiles`。`RawRelations`（來源層）沒動，改在 `model.ts` 新增 `TaskRawRelations`（多一個 `blocking`），避免所有來源實作都要改。`useFullTask` 收到 `relations` 的 `fail` 時不當成失敗，否則關係讀壞會擋掉後面的 `task`。_
  - _Requirements: 1.4, 1.6, 2.1, 2.3, 2.4, 2.5, 2.6_
  - _Boundary: B. 單筆讀取路由_

- [x] 3. C. 預覽情境
- [x] 3.1 `/api/load` 讀 `seed-load-slow` 並登記進 `contract.json`
  - 改 `contract.json` 的 `preview.scenarios`：加「整座工廠讀得慢」一條，`from` 是 `specs/task-direct-open/`
  - `load.ts` 只在 seed 模式讀參數，整數夾在 0 到 5000，每一類讀取前各等這麼久；單筆讀取路由不讀它
  - 可觀察完成狀態：測試顯示 seed 模式帶 `seed-load-slow=1000` 時 `/api/load` 的每一類延遲，GitHub 模式帶了不延遲；超過上限的值被夾住；`contract.json` 是合法 JSON，`seed-fail-whitelist.test.ts` 仍綠；PR 內文有「給其他任務」那一節
  - _Requirements: 5.1, 5.2_
  - _Boundary: C. 預覽情境_

- [x] 4. D. 前端直接開網址
- [x] 4.1 `useLoad` 加起跑開關，`useDirectTask` 新增
  - `useLoad(start)`：`false` 時不發請求；`TASK_LOAD_KEYS` 加 `relations`
  - 新增 `useDirectTask.ts` 與測試：進頁時 `ready` 已有不發請求，否則讀單筆一次，回傳 `phase`、`task`、`neighbors`、`relations`、`load`、`reason`、`retry`、`settled`
  - 可觀察完成狀態：測試顯示 `ready` 已有時零請求；讀完換成任務；失敗與找不到各有原文與重試；一次進入只讀一次；離開中止；`settled` 在成功、失敗、找不到都變 `true`
  - _偏離原計畫：「進頁時 `ready` 已有」只在效果開始那一刻看，`ready` 後來到手不重跑也不中止，單筆結果也留著，頁面才不重掛。_
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 4.1, 4.2_
  - _Boundary: D. 前端直接開網址_
- [x] 4.2 桌面與手機外殼接上，單筆完成後才開始整座工廠，`ready` 後卡片補全
  - `App.tsx`：`ready === null` 且路由是任務頁時，桌面與手機（`m-task`）都畫 `useDirectTask` 的結果，不畫整頁讀取畫面；`useLoad` 在單筆 `settled` 後才起跑
  - `TaskPage.tsx`、`MobileTask.tsx`：別筆卡片只有標題與狀態時照畫，`ready` 後換成完整卡片，不重掛
  - 可觀察完成狀態：測試顯示 `/api/load` 在單筆結束之前沒有被呼叫；單筆結束後被呼叫一次；`ready` 到手前後任務頁沒有重畫成讀取畫面；從首頁點進任務頁沒有 `/api/tasks/:n/load` 請求；別筆卡片先有標題與狀態，`ready` 後有其餘欄位
  - 驗證站證據：預覽網址加 `?seed-load-slow=3000` 直接開一筆開著的任務頁，桌面與手機各錄到任務頁比整座工廠先出現、之後卡片補全
  - _偏離原計畫：`TaskPage.tsx` 沒有改。別筆卡片的標題與狀態在 `useDirectTask.ts` 的 `neighborTasks` 畫成沒有站資料的任務放進 `tasks`，桌面卡片照原本的「沒有資料」寫法畫；手機 `MobileTask.tsx` 只加了單筆讀取中、失敗、找不到的顯示。`ready` 之前關係由單筆的 `relations` 提供，`ready` 之後關係還沒到時沿用它。已關任務 `ready` 後清單裡的精簡版換成單筆讀到的完整版，免得再讀一次。_
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 3.1, 3.2, 3.3, 4.1_
  - _Boundary: D. 前端直接開網址_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。各加各的 `preview.scenarios` 一條，名稱不同 | 不用等 |
| #1856 relations-auto-reread | 不是，只是改同一個檔案（`src/web/App.tsx`）。加的不是同一個東西 | 不用等 |
