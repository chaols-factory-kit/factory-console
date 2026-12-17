# 實作任務 — finished-run-log

編號跟 `design.md` 第 3 節一致：1 讀存檔的 server、2 畫面與說明、3 預覽初始資料。**做的順序是 1 → 3 → 2**：初始資料要先於畫面，驗證站才錄得到六種情況；所以第 3 塊 blocked-by 第 1 塊，第 2 塊 blocked-by 第 1 塊與第 3 塊。每一塊合併後 `npm test`、`npm run build`、`npm run check:secrets` 都要綠。

- [ ] 1. 讀存檔的 server
- [ ] 1.1 共用型別與常數
  - 新增 `src/shared/run-log.ts`：`RUN_LOG_MAX_BYTES`、`RUNS_LIST_MAX`、`RunEntry`、`RunsResult`、`RunLogResult`
  - 可觀察完成狀態：`RUN_LOG_MAX_BYTES` 等於 1,048,576，`RUNS_LIST_MAX` 等於 50；`RunLogResult` 有 `ok`、`empty`、`none`、`unreadable` 四種；型別檢查通過
  - _Requirements: 3.5, 4.5, 4.6, 5.7_
  - _Boundary: 讀存檔的 server_
- [ ] 1.2 列輪與讀 log
  - 新增 `src/server/runs/run-logs.ts` 的 `listRuns`、`readRunLog`；`src/server/local/traces.ts` 新增 `readRunResult(traceDir, stem)`
  - 檔名只認設計 6.2 那個樣式；任務編號整數比對；輪以 `.jsonl` 認；`.log` 沒有就是 `none`；符號連結與非一般檔是 `unreadable`
  - 只讀尾端最多 1 MiB，一次請求一次 open；先遮、再切行、再截 200 行、再截行長
  - 可觀察完成狀態：測試涵蓋：`fac-12` 不中 `fac-123`、只有 `.log` 沒有 `.jsonl` 不成輪、超過 50 輪時 `more` 為真且只回最新 50、輪的 `n` 從最舊 1 起算且新輪進來舊的不變、目錄不存在回空清單、目錄讀不到回 `unreadable`；一個權杖跨過 200 行邊界與 1 MiB 邊界，輸出沒有殘片；空檔與全空白行回 `empty`；`cut_head` 時丟掉第一個不完整的行；含 `<script>` 的行原樣出現在字串裡；符號連結指到目錄外的 `.log` 回 `unreadable`；一次 `readRunLog` 只 open 一個檔（注入的讀檔函式被呼叫一次）
  - _Requirements: 1.2, 1.3, 1.5, 2.1, 2.4, 2.6, 2.7, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.3, 5.7_
  - _Boundary: 讀存檔的 server_
- [ ] 1.3 seed 版
  - 新增 `src/server/runs/seed.ts` 的 `listSeedRuns`、`readSeedRunLog`，讀 `seed/run-logs/index.json` 與同目錄的 `.log`；檔名同樣用樣式驗證；內容同樣先遮再截（共用 1.2 的處理函式）
  - 可觀察完成狀態：測試以暫存目錄當 seed，六種情況都讀得到；把 `.factory/runs/` 指到不存在的路徑，seed 的結果不變；seed 檔裡像憑證的字串在輸出裡已遮；標 `unreadable` 的輪回 `unreadable`
  - _Requirements: 1.6, 4.1, 7.5_
  - _Boundary: 讀存檔的 server_
- [ ] 1.4 兩條路由
  - 新增 `src/server/routes/run-logs.ts`：`GET /api/tasks/:number/runs`、`GET /api/tasks/:number/runs/:n/log`；`src/server/app.ts` 註冊；`seed` 模式走 seed 版
  - 可觀察完成狀態：測試涵蓋：只有 GET（其他方法不是 200）；`:number` 或 `:n` 是 `../`、`%2e%2e`、負數、小數、很大的數、空，一律 400 或 404，沒有任何讀檔落在 `.factory/runs/` 之外；query 字串不影響結果；回應帶 `Cache-Control: no-store`；沒有 reader 也註冊；沒有送出 GitHub 事件；回應的 `Content-Security-Policy` 仍是 `default-src 'self'`；沒有這一輪回 404
  - _Requirements: 1.5, 2.6, 5.2, 5.3, 5.5_
  - _Boundary: 讀存檔的 server_

- [ ] 3. 預覽初始資料
- [ ] 3.1 `seed/run-logs/` 與容許清單
  - 新增 `seed/run-logs/index.json` 與各情況的 `.log`；改 `.factory/contract.json` 的 `allowance`，加輪的開始時間與 log 時間欄（任務內文寫明改這一份）
  - 六種情況，各用一個不同的任務編號，並對得上 `seed/` 裡既有的任務：沒有容器、有多輪存檔；有輪的紀錄而沒有 log 檔；完全沒有存檔也沒有容器；讀不到 Docker 而有存檔（接 `seed/containers.json` 既有的 `unreadable` 那一筆，或新增一筆）；一份超過 200 行、一份有很長的一行、一份空的、一份讀不到的存檔；一份帶像憑證字串的存檔
  - 可觀察完成狀態：1.3 的讀取器對 `seed/run-logs/` 讀得出每一種情況的預期結果（測試逐一斷言）；帶憑證字串的那一份在輸出裡看不到原字串；`contract.json` 是合法 JSON、`allowance` 多了輪的時間欄、原有的項目沒少
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_
  - _Boundary: 預覽初始資料_

- [ ] 2. 畫面與說明
- [ ] 2.1 api 與 hook
  - `src/web/api.ts` 加 `fetchRuns`、`fetchRunLog`；新增 `src/web/detail/useRunLogs.ts`：只在 `enabled` 時讀一次 `runs`，預設選最新一輪讀它的 log，不輪詢，換任務重來，晚到的回應丟掉
  - 可觀察完成狀態：測試以假計時器跑 5 分鐘：有容器時 `runs` 請求數為 0；沒有容器時 `runs` 為 1、`log` 為 1 且不隨時間增加；選三次輪 `log` 增加 3；換任務後舊任務晚到的回應不進畫面
  - _Requirements: 2.2, 2.3, 5.7_
  - _Boundary: 畫面與說明_
- [ ] 2.2 `SavedRuns` 接進 container 那一塊
  - 新增 `src/web/detail/SavedRuns.tsx`，`ContainerSlot.tsx` 在沒有容器或讀不到 Docker 時放它，拿掉「跑完的容器不留 log」那一句；`styles.css` 加選單與來源標籤
  - 可觀察完成狀態：測試（狀態由外面給）涵蓋六種情況；四句「這一輪沒有存 log」「這一筆任務沒有存下來的 log」「還沒有輸出」與讀不到的原因各自出現、不混；完全沒有存檔時仍有最後一輪成敗那一行；只有一輪不畫選單；多輪時最新在前且預設選最新；成敗有文字加圖示；來源標籤寫「存下來的檔案，不是 Docker」；`total_exceeds` 或 `cut_head` 時有「只顯示最後 200 行」的提示；log 以文字節點渲染（含 `<script>` 的行不會變成元素）；那一塊沒有任何 `button` 會啟動、停止、重起或刪除；有容器時不渲染 `SavedRuns`；畫面上不再出現「跑完的容器不留 log」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 4.3, 4.5, 4.6, 5.1, 6.1_
  - _Boundary: 畫面與說明_
- [ ] 2.3 決定頁那一句與名詞表
  - `GateContainerAlert.tsx` 的 `goneNotice` 改成「這一輪的容器已經不在，log 在任務頁看存下來的檔案」，保留指向任務頁 `container` 塊的連結；`CONTEXT.md` 的「container」與「關卡的 container 警示」兩條區塊說明改寫；改 `container.test.tsx` 與 `GateContainerAlert.test.tsx` 裡舊那一句的斷言
  - 可觀察完成狀態：決定頁測試斷言新那一句出現、舊那一句不再出現、連結的 `data-block-target` 仍是 `container`、決定頁不發 `runs` 請求；`CONTEXT.md` 裡「跑完的容器不留 log」出現 0 次，兩條都寫明新做法；「container」問號的說明文字與 `CONTEXT.md` 一致（既有的 blockHelp 測試通過）；「工廠運作」那一節沒有任何改動
  - _Requirements: 6.2, 6.3, 6.4, 6.5_
  - _Boundary: 畫面與說明_
## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`（對方改 `preview.*`，這一份只加 `allowance` 一項） | 不用等 |

- 驗證站證據：預覽裡錄六種情況：容器在跑；站結束有存檔且多輪、選另一輪；這一輪沒有存 log；這一筆完全沒有存檔；讀不到 Docker 而有存檔；log 很長、有很長的一行、帶憑證字串（畫面看不到原字串）。再錄決定頁的新那一句與連過去的位置。
