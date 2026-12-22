# 實作任務 — load-queue-parallel

- [ ] 1. 執行清單只讀一次
- [ ] 1.1 讀取來源多一個讀合併組執行清單的方法
  - `types.ts` 加 `MergeGroupRun`，`ReadSource` 加選用的 `getMergeGroupRuns`，`getQueueTrail` 加選用的第二個參數 `runs`
  - `github.ts` 實作 `getMergeGroupRuns`（讀不到回空清單，不丟例外）；`getQueueTrail` 有 `runs` 就用它，沒有就自己讀
  - `cached.ts` 透傳；`seed.ts` 兩處讀取來源回空清單，`getQueueTrail` 忽略第二個參數
  - 可觀察完成狀態：`github.queue.test.ts` 顯示 (a) 傳 `runs` 時 `getQueueTrail` 不再打執行清單的請求 (b) 沒傳時照現在讀一次，結果與修前相同 (c) `getMergeGroupRuns` 的請求失敗時回空清單、不丟例外
  - _Requirements: 2.3, 2.4_
  - _Boundary: 執行清單只讀一次_
- [ ] 1.2 `readQueueInput` 共用一份執行清單
  - `wanted` 不空才呼叫 `getMergeGroupRuns` 一次，把那個 Promise 傳給每一次 `getQueueTrail`
  - reader 沒有 `getMergeGroupRuns` 就不傳第二個參數
  - 可觀察完成狀態：新增的 `line/queue.test.ts` 顯示 (a) 要讀經過的 PR 為 1、3、10 個時 `getMergeGroupRuns` 都只被呼叫 1 次，超過 1 就紅 (b) 0 個時被呼叫 0 次 (c) 執行清單讀失敗時經過照常、`ci_url` 為空 (d) 共用與不共用兩種做法，逐個 PR 的事件相同
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.1_
  - _Boundary: 執行清單只讀一次_

- [x] 2. 合併佇列早一步讀
- [x] 2.1 `/api/load` 任務與 PR 到了就起合併佇列
  - `load.ts` 在 `issuesP` 與 `pullsP` 都有之後起 `queueP`，先接空的 `catch`；`ready` 等 `afterTasks`、`pullsP`、`queueP` 都到了才送
  - 預覽的 `seed-fail=queue` 照舊走 `failSeedQueue`
  - 可觀察完成狀態：`load.test.ts` 顯示 (a) 走過的路被 `timelineDelayMs` 拖慢時，`getMergeQueue` 被呼叫的時間早於走過的路完成 (b) `ready` 的任務內容與修前相同 (c) 合併佇列讀不到時照常送 `ready` (d) 走過的路失敗時，合併佇列永不完成也收得到 `fail`，不多等 (e) 沒有未處理的 rejection
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 4.2_
  - _Boundary: 合併佇列早一步讀_

- [x] 3. 兩個毫秒數進日誌
- [x] 3.1 日誌格式多認用時行
  - `record.ts` 的 `MonitorLogLine` 變聯集，`checkLine` 認兩種：四欄位的一般行；六欄位、`path` 為 `/api/load#用時`、兩個毫秒欄位為非負整數的用時行
  - `summarize.ts` 把用時行放進 `timings`，不進 `lines`
  - 可觀察完成狀態：`record.test.ts` 顯示 (a) 一般行仍只認四欄位 (b) 合格的用時行通過 (c) 多欄位、負數、非整數、`path` 不是那個常數的都不合格；`summarize.test.ts` 顯示用時行不進 `lines`，流量與錯誤統計不多算
  - _Requirements: 3.2_
  - _Boundary: 兩個毫秒數進日誌_
- [x] 3.2 `/api/load` 量兩個數字並寫一行
  - `app.ts` 把日誌寫入器傳給 `registerLoadRoutes`；`load.ts` 量 `readQueueInput` 與第一次 `assembleTasks` 各花幾毫秒，`ready` 之後（或組任務丟例外時）寫一行用時行
  - 沒有寫入器就不寫，不報錯
  - 可觀察完成狀態：`load.test.ts` 顯示打開一次後日誌多一行用時行，`queue_ms` 與 `assemble_ms` 是非負整數；`wiring.test.ts` 顯示日誌裡不含任務內容或 ETag，一般行仍是四個欄位
  - _Requirements: 3.1, 3.2_
  - _Boundary: 兩個毫秒數進日誌_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2381 | 不是，只是改同一個檔案（`app.ts`）。它註冊歷史路由，這一筆把日誌寫入器傳給 `registerLoadRoutes` | 不用等 |
| #2399 | 不是，只是改同一批檔案。它加 `listTasks` 的 `onOpen` 與 `listTasksSince`，這一筆加 `getMergeGroupRuns` 與 `getQueueTrail` 的第二個參數，名字與值都不同。`load.ts` 兩邊都改 `run()` 但不是同一行 | 不用等。`load.test.ts` 兩邊各加自己的案例 |
