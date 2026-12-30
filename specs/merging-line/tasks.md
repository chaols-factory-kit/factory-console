# 實作任務 — merging-line

順序：1 與 2 不用互等，3 等 1 與 2。

- [x] 1. 佇列資料
  - _Depends: none_
- [x] 1.1 型別與「平常」的算法
  - `QueueEntry`、`QueueState`、`PullRequest.queue` 加欄位，照 design 第 6 節
  - 純函式：吃新的在前的毫秒清單，回 `{ min, max }` 分鐘或 `null`
  - 可觀察完成狀態：測試涵蓋空清單、4 個（`null`）、5 個、超過 20 個只算前 20 個、不到 1 分鐘的不算
  - _Requirements: 4.1, 4.3, 4.4_
  - _Boundary: 佇列資料_
- [x] 1.2 從 GitHub 讀排進去的時間與檢查用時
  - 佇列查詢加 `enqueuedAt`，先對 GitHub GraphQL 文件確認欄位名
  - `getMergeCheckDurations`：github 來源實作、`cached.ts` 快取 10 分鐘（讀失敗也快取）
  - `readQueueInput` 只在有開著的 PR 在佇列裡時呼叫；丟例外當 `null`
  - `queueOf` 帶出 `enqueued_at` 與 `typical`，沒有值就不放欄位
  - 可觀察完成狀態：測試裡查詢字串含 `enqueuedAt`；同一個 `head_branch` 的 run 算一次，有一個沒通過就不算；沒有 PR 在佇列時用時讀 0 次；10 分鐘內重讀 60 次最多讀 1 次；用時讀失敗時佇列照樣是 `ok`
  - _Requirements: 3.1, 3.4, 4.1, 4.4_
  - _Boundary: 佇列資料_
  - _偏離原計畫：design 沒有列 `src/server/routes/history.ts`。`/history` 也呼叫 `readQueueInput`，但不顯示「平常」，照原計畫會多打一次請求、超過那一頁的請求上限。改成這一頁不讀檢查用時，上限不動_
- [x] 1.3 初始資料
  - `seed/merge-queue.json` 三筆各加 `enqueued_at`，PR 202 用 `2026-12-04T11:55:00Z`
  - 新增 `seed/merge-checks.json`（`{ "durations_ms": [...] }`），含至少一個不到 1 分鐘的
  - seed 來源讀這兩個；檔案不在回空清單
  - 可觀察完成狀態：測試用預覽的初始資料讀任務，#108 的 PR 帶 `enqueued_at` 與 `typical` `{ min: 6, max: 9 }`
  - _Requirements: 3.1, 4.1_
  - _Boundary: 佇列資料_

- [x] 2. 送出前擋下
  - _Depends: none_
- [x] 2.1 合併與退回在佇列裡時不送
  - `EventResult` 失敗那一支加 `in_queue`
  - `mergePull`：`getPull` 之後先讀佇列，PR 在裡面就回「這個 PR 已經在合併佇列裡」
  - step-back 路由：`freshTask` 之後 `isQueued(task)` 就回同一個失敗，排在 commit 圖、留言、換標籤之前
  - 可觀察完成狀態：測試裡在佇列時兩條路都回 `in_queue: true`，寫入呼叫 0 次；佇列讀不到時退回照送、合併照舊回「讀不到合併佇列，不送」
  - _Requirements: 2.1, 2.2, 2.4, 2.5_
  - _Boundary: 送出前擋下_
- [x] 2.2 預覽造「被擋下」
  - `seedActionGate` 多認 `seed-action=queued`，回同一個失敗；`src/web/api.ts` 放行這個值
  - 在 `.factory/scenarios/` 登記情境 `3366-queue-blocked.json`：`name`「合併佇列：按下去被擋下」，`tasks` `[9132]`，`how` 裡每個網址帶 `?seed-tasks=9132&seed-action=queued`，寫明從首頁或待決定頁點進任務
  - 可觀察完成狀態：測試裡帶 `seed-action=queued` 的 POST 回 `in_queue: true`，前端送出的網址帶這個參數
  - 驗證站證據：情境「合併佇列：按下去被擋下」，電腦與手機各在 #9132 按一次「合併 PR」、一次「退回」，看得到「這個 PR 已經在合併佇列裡」
  - _Requirements: 2.1, 2.2_
  - _Boundary: 送出前擋下_

- [x] 3. 合併中畫面
  - _Depends: 1, 2_
- [x] 3.1 那一行
  - `MergingLine`、組字純函式、樣式（照 `specs/merging-line/ui/merging-line.html`）
  - `LiveAgeContext` 加 `serverNow`，`App.tsx` 提供
  - 可觀察完成狀態：測試涵蓋「第 N 位」沒有位次不寫、「已經不到 1 分鐘」、「已經 N 分鐘」、時鐘往前後分鐘變大、沒有時間不寫、「平常 A 到 B 分鐘」、「平常 A 分鐘」、沒有範圍不寫
  - _Requirements: 1.3, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.4_
  - _Boundary: 合併中畫面_
- [x] 3.2 按鈕換成那一行，電腦與手機
  - 照 design 第 6 節「那一行放哪裡」改：`Merge`、`ActionDock` 兩個關卡、`Verify` 自動決定、`MobileVerify`、`MobileReview`、`MobileStepBack`、`StepBack`
  - `returnTargetOf` 與 `stepBackOf` 在佇列裡回 `null`
  - 「已送進合併佇列」那一行拿掉
  - 可觀察完成狀態：測試裡在佇列時沒有那個 PR 的合併鈕、沒有「退回」、有「合併中」；兩個開著的 PR 只換排隊那一個；沒有 `queue` 時跟現在一樣；下一筆那一條開著時照舊
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8, 5.1_
  - _Boundary: 合併中畫面_
  - _偏離原計畫：design 只說自動決定時畫在最新一輪證據那一步底部。那一步在自動決定時預設收著，看不到那一行，改成在佇列裡時預設打開_
- [x] 3.3 按鈕回來、被擋下後重讀、手機任務頁自己更新
  - 本機記號：server 讀到在佇列裡，或超過 30 秒就放掉，同時放掉這一筆已經成功的按鈕鎖
  - 手機驗證頁送進佇列的結果不記在 `done`，送成功後重讀這一筆
  - `useSend` 收到 `in_queue` 就重讀並立刻蓋上；那一行下面寫「沒有送出：這個 PR 已經在合併佇列裡」
  - `m-task` 那一筆在佇列裡時開始重讀
  - 可觀察完成狀態：測試裡移出佇列後按鈕回來而且按得下去（含自己送進去的那個分頁）；按合併成功後畫面出現「合併中」；被擋下後不用等輪詢就出現「合併中」與那句原因；手機任務頁沒有在佇列的任務不打重讀，有的才打
  - _Requirements: 1.6, 1.7, 2.3, 5.3_
  - _Boundary: 合併中畫面_
  - _偏離原計畫：design 沒有列 `src/web/poll/usePoll.ts`。重讀停掉再開始時會馬上讀一次，手機任務頁剛知道在佇列裡就會重讀，預覽那一行立刻不見。加 `waitFirst`，任務頁等一個間隔才讀_
- [x] 3.4 預覽情境
  - `seed-action=queued`：單筆讀取把這一筆的開著 PR 放進佇列（第 1 位，現在減 5 分鐘）；`useFullTask.ts` 帶這個值
  - `seed-action=enqueued`：合併回 `{ ok: true, queued: true, position: 1 }`；`src/web/api.ts` 放行
  - 在 `.factory/scenarios/` 登記情境 `3366-merging-line.json`：`name`「合併中那一行」，`tasks` `[9132, 9985]`，`how` 裡每個網址帶 `?seed-tasks=9132,9985`，寫明從首頁或待決定頁點進去，不直接開任務網址；`seed-action=queued&seed-poll-ms=60000` 看完整那一行，加 `seed-speed=60` 看分鐘往前
  - 可觀察完成狀態：測試裡帶 `seed-action=queued` 的單筆讀取回的 PR 有 `queue`，不帶的沒有；github 模式不看這個參數
  - 驗證站證據：情境「合併中那一行」，電腦任務頁 #9132 按「合併 PR」後換成完整那一行，兩顆按鈕不見；分鐘往前；下一次輪詢後按鈕回來
  - 驗證站證據：情境「合併中那一行」，手機 390 寬的驗證頁與任務頁（#9132）、審查頁（#9985），那一行換行顯示全部、沒有橫向捲動
  - 驗證站證據：情境「合併中那一行」，手機任務頁不重新整理，60 秒後按鈕自己回來
  - 驗證站證據：情境「合併中那一行」，`seed-action=enqueued` 按「合併 PR」後寫「合併中，第 1 位」
  - _Requirements: 1.6, 1.7, 2.3, 3.3, 5.1, 5.2, 5.3_
  - _Boundary: 合併中畫面_
  - _偏離原計畫：手機驗證頁的 #9132 沒分級，讀完 diff 才能按「合併 PR」，情境改寫成按「退回」走同一條被擋下的路。`enqueued` 成功後下一筆那一條開著（Requirement 1 第 8 條照舊），按「留在這裡」才看到那一行_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案 | 不用等 |
| #3082 | 不是，只是改同一個檔案 | 不用等 |
| #3289 | 不是，只是改同一個檔案 | 不用等 |
| #3310 | 不是，只是改同一個檔案 | 不用等 |
