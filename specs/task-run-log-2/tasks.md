# 實作任務 — task-run-log-2

順序：1 與 2 可並行 → 3（等 1）→ 4（等 1、2、3）→ 5（等 2、4）→ 6（等 4、5）。

- [x] 1. B1 server 時間
- [x] 1.1 `RunCall` 多帶開始時間與花多久
  - `src/shared/run-record.ts` 的 `RunCall` 加 `started_at_ms`、`duration_ms`，兩個都是 `number | null`，必填
  - `src/server/runs/run-record.ts` 在 `build()` 既有的事件迴圈裡算：`tool_use` 的 `t` 乘 1000 四捨五入；`tool_result` 的 `t` 減 `tool_use` 的 `t`，下限 0；同一個 id 的第二個 `tool_result` 不覆寫；讀不到是 `null`
  - 全部 `RunCall` 的 fixture 補兩個欄位（以型別檢查找出）：`run-record.test.ts`、`RunView.test.tsx`、`RunCalls.test.tsx`、`callText.test.ts`、`RunRail.running.test.tsx`
  - 可觀察完成狀態：`run-record.test.ts` 斷言有 `tool_result` 時兩個欄位是數字、沒有 `tool_result`（進行中）時 `duration_ms` 是 `null`、缺 `t` 時是 `null`、負數是 0、重複的 `tool_result` 取第一次；讀檔次數與換版前相同；型別檢查與全部測試綠，畫面沒有變
  - _Requirements: 8.4, 8.5_
  - _Boundary: B1 server 時間_

- [x] 2. B2 動作文字
- [x] 2.1 `callCost.ts` 與寫檔檔名
  - 新增 `src/web/task/run/callCost.ts`：`formatClock`、`formatDuration`、`formatCostShort`、`isSlow`、`isCostly`、`rowCosts`、`tokenLine`、`splitFeedback`，規則照 design 第 6 節 B2 的表；慢與貴的門檻寫成兩個具名常數
  - `callText.ts` 的 `describeCall`：`Read`、`Edit`、`Write` 的 `input` 被截短而解析失敗時，用規則式撈 `"file_path":"…"` 的第一個字串，撈不到才用 `raw`
  - 可觀察完成狀態：`callCost.test.ts` 斷言 `formatDuration` 的 `<1s`、`33s`、`1m8s`、`2m0s`、進行中、`null`；`formatCostShort` 的 `~$0.04`、`<$0.01`、`null`；`isSlow` 在 59999 為假、60000 為真；`isCostly` 在 `$0.055` 為真、`$0.054` 為假；`rowCosts` 只放在每個 step 的第一個動作；`tokenLine` 的讀是 input 加 cache_creation、不含 cache_read、單一動作不寫合計、tokens 為 `null` 回 `null`；`splitFeedback` 去掉「工廠回饋」那一節、沒有時原樣回傳。`callText.test.ts` 斷言被截短的寫檔顯示檔名
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 3.1, 3.3, 3.4, 3.5, 5.1, 5.2, 5.3, 7.3_
  - _Boundary: B2 動作文字_

- [x] 3. B3 預覽情境
- [x] 3.1 預覽的輪帶 `t`，加新情境，登記進合約
  - _偏離原計畫：`seed-traces.ts` 不存在，`seed-traces.test.ts` 測的是 `seed/traces/`。預覽的動作紀錄在 `seed/run-records/`（輪的清單在 `seed/run-logs/index.json`），測試放在 `src/server/runs/seed-run-log.test.ts`。新任務編號 #9721 到 #9725。11 個動作那一輪帶 1 個失敗，不然 `seed-verify` 的「成功的一輪」會被它蓋住。分辨站、上線站、實作站失敗的三筆任務貼 `fac-ready` 而不是 `fac-needs-decision`，因為 `seed/poll/clear.json` 要求待決定清零。_
  - 動手前先 grep 確認 `seed-traces.ts` 與預覽輪實際在哪支檔
  - 改 #9701 的 seed，每個 `tool_use`、`tool_result` 補 `t`；其中一個動作間隔 1 分 42 秒、一個 step 費用 `~$0.06` 以上、失敗那一列也是慢的
  - 加幾個任務：做完 55 個動作含 4 個失敗與多種動詞（其中一筆 `Write` 的 `input` 是被截斷的半截 JSON）；做完 11 個動作；分辨站失敗；上線站失敗；實作站失敗且最後一個動作失敗
  - 改 `.factory/contract.json` 的 `preview.scenarios`：登記以上情境的 `name`、`how`、`from`；同名的 #9701 到 #9704 改寫 `how`，不另加
  - 可觀察完成狀態：`seed-traces.test.ts` 斷言每一種情境的輪存在、動作數是 55 與 11、失敗數是 4、有 `t`、失敗輪的最後一個動作是失敗；`contract.json` 的 `preview.scenarios` 有這幾條，每一條有 `name`、`how`、`from`
  - 驗證：沒有可操作的畫面
  - _Requirements: （無，4.5 規定的前置，供驗證站錄情境）_
  - _Boundary: B3 預覽情境_

- [x] 4. B4 動作清單
- [x] 4.1 `RunCalls` 重寫，含 `CallRow`、`CallFilter`、樣式、顏色對比
  - 動手前讀 `docs/design/task-run-log-2/README.md` 與 `mock.html`；做不到或覺得不該照做就停下來問廠主（Requirement 9）
  - `RunCalls.tsx` 照 design 第 6 節 B4 的行為表：縮成一條、展開由舊到新上下各一條收起、不用 `<details>`、刪 `RUN_CALLS_LIMIT`、跑著或失敗縮著時留一列、篩選超過 12 個才出現、點「N 個失敗」展開並選失敗、一列的順序與沒有編號、紅底失敗與被擋、標色用 `data-warn`、點開多一行 `tokenLine`、手機只放開始時間、動詞、目標、花多久；開工前 grep `@media` 確認手機斷點
  - 新增 `CallRow.tsx`、`CallFilter.tsx`
  - `styles.css` 加新樣式與 `--warn-on-danger`，淺色的值量到與失敗紅底對比 4.5 以上
  - 暫時保留舊的工人最後說，由 B5 換掉
  - _偏離原計畫：B4 讓各站預設縮成一條，`stations.test.tsx`、`Spec.live.test.tsx`、`StationRunningLog.test.tsx`、`RunView.test.tsx` 裡數列與找動作的測試會紅，所以這一筆先把它們改成先點「展開動作」再斷言；接線與預算測試的完整改寫仍是 B6_
  - 可觀察完成狀態：`RunCalls.test.tsx` 斷言預設縮成一條且沒有 `<details>`、沒有任何列；點開由舊到新、上下各一條收起、再點縮回；沒有「看前面」；12 個沒有篩選、13 個有；篩選數量與排序、沒有失敗不放「失敗」；點「N 個失敗」在 13 個以上時只看失敗；一列由左到右且沒有編號；慢與貴的格有 `data-warn`；點開一列有 token 行；跑著縮著時下面留進行中那一列且沒有費用；失敗輪縮著時留最後一列。對比測試讀 `styles.css` 算出深淺色疊在失敗紅底上都在 4.5 以上，低於就紅。測試的證據項目另寫在下面
  - 驗證站證據：用 #9701 的新版情境（慢的與貴的標色、疊在失敗紅底上）、55 個動作情境（縮起、展開、只看失敗）、11 個動作情境（沒有篩選）、#9704（還在跑），手機寬度一張，深淺色各一張，並與 `mock.html` 並排
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 6.1, 6.2, 8.6, 9.1_
  - _Boundary: B4 動作清單_

- [x] 5. B5 工人最後說
- [x] 5.1 `RunLastSaid` 放在動作下面
  - 新增 `RunLastSaid.tsx`：接 `record`，畫在動作下面；用 `Text`（動手時確認它吃 Markdown 字串）；套用 `splitFeedback`；拿掉左邊的線
  - `record.outcome` 是 `null`、`summary` 空、或去掉「工廠回饋」之後空，不畫
  - 刪掉 B4 暫時保留的舊工人最後說
  - 驗證站證據：做完與失敗各一張，看得到排版、沒有左線、沒有「工廠回饋」
  - 可觀察完成狀態：`RunLastSaid.test.tsx` 斷言它在動作下面、跑著不畫、沒有「工廠回饋」那一節、沒有左線的樣式；`RunCalls` 不再畫工人最後說
  - _Requirements: 1.1, 7.1, 7.2, 7.3, 7.4_
  - _Boundary: B5 工人最後說_

- [x] 6. B6 接線與舊清單
- [x] 6.1 各站換用新清單，刪舊的
  - _偏離原計畫：`RECENT_CALLS` 在 `runningLog.ts` 只剩這個常數，刪常數後整支檔案沒有內容，所以整支刪掉；`liveLog.ts` 有另一個同名常數，沒動。失敗畫面沒有動作時不畫框。_
  - `Triage.tsx` 的 `Failed`：工人失敗時讀那一輪紀錄後畫 `RunCalls`，刪 `Calls`、`CallList`、`CALL_KIND`、標題「失敗前最後的動作」與副標「工具呼叫」；`Running`、`DoneRun` 確認不重複畫
  - `runningLog.ts` 刪 `RECENT_CALLS`（沒人引用才刪）
  - `styles.css` 刪 `.triage-calls-list` 與它的子規則
  - `RunView.tsx` 確認單看一輪的頁用新版，沒有第二份工人最後說，順序是總覽、動作、工人最後說
  - 改 `stations.test.tsx`、`StationRunningLog.budget.test.tsx`、`RunView.test.tsx`
  - 可觀察完成狀態：`stations.test.tsx` 斷言六站與單看一輪的頁順序是總覽、動作、工人最後說，沒有「失敗前最後的動作」與「工具呼叫」，`.triage-calls-list` 不存在；`StationRunningLog.budget.test.tsx` 斷言 `fetch` 次數與換版前相同，300 個動作時縮著畫的列數不超過 1 加 1、展開畫的列數等於 300 且重畫次數不超過寫死的上限
  - 驗證站證據：六站各一張、分辨站失敗與上線站失敗各一張、單看一輪的頁一張、手機一張
  - _Requirements: 1.1, 8.1, 8.2, 8.3, 8.5, 9.1_
  - _Boundary: B6 接線與舊清單_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案 `.factory/contract.json`，加的不是同一個東西，不用等 |
| #2670 article-lightbox | 只是改同一個檔案 `.factory/contract.json`、`src/web/styles.css`，不用等 |
| #2742 triage-tags | 只是改同一個檔案 `.factory/contract.json`、`src/web/styles.css`、`src/web/task/stations/Triage.tsx`，不同的函式，不用等 |
