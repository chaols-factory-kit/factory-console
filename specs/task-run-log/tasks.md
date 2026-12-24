# 實作任務 — task-run-log

順序：1 與 2 先（互不依賴），3 等 1 與 2，4 等 3，5 等 1 到 4。每一筆合併之後 `npm test` 都綠。

- [x] 1. B1 動作文字
- [x] 1.1 動詞、目標、總覽的字
  - 新增 `src/web/task/run/callText.ts`：`describeCall`、`summaryLine`、`formatTokensShort`，規則照 design 第 6 節 B1
  - 新增 `src/web/task/run/callText.test.ts`
  - 可觀察完成狀態：測試涵蓋原稿動詞表每一列（Skill、Read、Glob、Grep、`grep`、Edit、Write、`gh`、`git`、`vitest`、`npm test`、其他指令、認不得的）；input 是被截斷的 JSON 字串時不拋例外，目標用字串本身；`vitest` 沒有範圍寫「全部」；總覽失敗 0 不寫失敗那一段、模型或 token 或費用是 null 不寫那一段、跑著時寫「token 還在算」而不寫 token 與費用；100 萬以上寫「N 萬」。`npm test` 綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.2, 1.5, 1.6, 1.7, 4.2_
  - _Boundary: B1 動作文字_

- [x] 2. B4 預覽情境
- [x] 2.1 在預覽造出新版要錄的幾種輪
  - _偏離原計畫：規格寫「改 seed 的輪資料（`seed-traces.ts`）」，實際沒有這個檔案，輪的資料在 `seed/run-logs/index.json`、`seed/run-records/`、`seed/issues.json`、`seed/dispatch-running.json`，測試放新檔 `src/server/runs/seed-run-log.test.ts`。另外「讀不到」的輪原本造不出來（單輪只會是 no-record），在 `run-record-seed.ts` 加了預覽專用的 `docker.json` 欄位 `unreadable`。_
  - 改 seed 的輪資料（先 grep `src/server/seed-traces.ts` 與它的測試確認實際檔案）：加做完含失敗與被擋且超過 12 個動作的一輪、工人剛起來沒有動作的一輪、讀不到的一輪、沒有存紀錄的一輪、跑著而最後一個動作是進行中的一輪
  - 改 `.factory/contract.json` 的 `preview.scenarios`：每一種各登記一條，`name`、`how`、`from` 寫 `specs/task-run-log/`（任務內文寫明這句，實作站才准改那一份）
  - 可觀察完成狀態：seed 測試斷言五種輪各存在，形狀分別是（26 個動作、含 1 個 `failed`、1 個 `blocked`、有 `summary`、`model`、`total`）、（`alive: "running"` 且沒有動作）、（unreadable）、（no-record）、（`alive: "running"` 且最後一個動作 `pending`）；`contract.json` 是合法 JSON，`preview.scenarios` 有五條 `from` 為 `specs/task-run-log/`；`npm test` 與 `npm run seed:verify` 綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 2.1, 2.2, 2.3, 3.1, 4.1, 4.3, 5.2, 5.3_
  - _Boundary: B4 預覽情境_

- [x] 3. B2 動作清單
- [x] 3.1 新版 `RunCalls`
  - _偏離原計畫：規格寫 B5 才改的舊測試（`stations.test.tsx`、`StationRunningLog*.test.tsx`、`runningLog.cost.test.tsx`、`Spec.live.test.tsx`、`triage.budget.test.tsx`、`RunView.test.tsx`），因為換上新版後那些測試對舊的列樣式與 300 列斷言會紅，這一筆只做最小改動讓它們綠（類別名、列數改 12、拿掉內層捲動與只看失敗的斷言）。B5 照原計畫再改。_
  - 改 `src/web/task/run/RunCalls.tsx`：一行一個動作（編號、動詞、目標、狀態）、點列展開、失敗列預設展開、被擋、進行中、12 個上限與「看前面 N 個動作」、總覽的失敗數按鈕、工人最後說與總覽（有帶 `record` 才畫）、刪掉「只看失敗」
  - 改 `src/web/styles.css`：新列樣式、失敗紅底、拿掉內層捲動框、手機寬度一列不換行並截斷加「…」
  - 新增 `src/web/task/run/RunCalls.test.tsx`
  - 舊的呼叫端只傳 `steps`，要照樣編譯、能跑
  - 可觀察完成狀態：測試斷言失敗列預設展開並顯示錯誤文字、`not-saved` 寫「沒有存錯誤訊息」、被擋列寫「被擋」且 `data-status` 與失敗不同、點列切換 `aria-expanded`、26 個動作只畫 12 列且有「看前面 14 個動作」，點了畫 26 列、編號不重編、點總覽的失敗數後全部展開並對第一個失敗呼叫 `scrollIntoView`、畫面沒有「只看失敗」、`styles.css` 的執行紀錄清單沒有固定高與 `overflow`、最後一列 `pending` 時寫「進行中」、沒有動作而跑著時寫「工人起來了，還沒有動作」。`npm test` 綠
  - 驗證站證據：用 B4 登記的「做完、含失敗、超過 12 個動作」情境，錄 390 寬一列不換行並截斷加「…」、失敗紅底
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 4.1, 4.3, 7.1, 7.2_
  - _Boundary: B2 動作清單_

- [x] 4. B3 骨架
- [x] 4.1 新版讀取中骨架
  - 新增 `src/web/task/run/RunLogSkeleton.tsx` 與測試；樣式放 `src/web/styles.css`
  - 可觀察完成狀態：測試斷言畫出輪數一條、圓點與標題、右邊兩塊時間、總覽三塊、8 列（每列有編號、動詞、目標三塊，目標寬度不全相同）；沒有亂數；`npm test` 綠
  - 驗證：沒有可操作的畫面（B5 接上才看得到）
  - _Requirements: 5.1_
  - _Boundary: B3 骨架_

- [x] 5. B5 接線
- [x] 5.1 各站與 run 段頁換用新版
  - _偏離原計畫：規格沒列，但拿掉 `RUNNING_LOG_FALLBACK_AT` 等常數後，只量測它們的 `runningLog.cost.test.tsx` 與 `runningLog.test.ts` 失去對象，一併刪掉。`Spec.live.test.tsx` 的三條舊斷言（讀取中文字、還沒有動作、只列最近的）對新版會紅，照新版改。`WritingLog` 不再用 `pickLog`，`liveLog.ts` 留著沒動。`RunView` 的舊總覽表（結果、開始、跑多久）拿掉，由 `RunCalls` 的一行總覽取代。_
  - 改 `StationRunningLog.tsx`、`Triage.tsx`（`Running`、`DoneRun`）、`SpecSteps.tsx`（`WritingLog`、`DoneRun`）、`DoneRun.tsx`、`RunView.tsx`：拿掉重複標題與「工具呼叫」，`RunCalls` 傳 `record`，讀取中換成 `RunLogSkeleton`，讀不到寫紅字原因，沒存寫「這一輪沒有存執行紀錄」
  - 改 `runningLog.ts`：拿掉 300 個動作的退回線與沒人引用的量測常數，留 `RECENT_CALLS`
  - 改測試：`StationRunningLog.test.tsx`、`StationRunningLog.budget.test.tsx`（改成數 fetch 次數為零新增、300 個動作畫的列不超過 12）、`RunView.test.tsx`、`stations.test.tsx`
  - 可觀察完成狀態：測試斷言分辨、規格、實作、審查、驗證、上線六站的執行紀錄與 run 段頁都沒有第二個「執行紀錄」標題與「工具呼叫」；讀取中畫骨架；讀不到畫紅字原因而其他步驟照常；沒存畫「這一輪沒有存執行紀錄」；請求預算測試在換新版前後 `fetch` 次數相同；`npm test` 綠
  - 驗證站證據：用 B4 登記的情境各錄一次：做完含失敗（失敗數可點、看前面 N 個）、跑著（轉圈進行中、token 還在算）、工人剛起來、讀不到、沒有存紀錄；加 `?seed-load-slow=3000` 錄骨架；每一個情境桌面寬度各一張，手機寬度 390 做完那一輪一張
  - _Requirements: 1.1, 5.1, 5.2, 5.3, 6.1, 6.2_
  - _Boundary: B5 接線_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2636 task-decide-page | 不是，只是改同一個檔案（`.factory/contract.json`），各加各的情境 | 不用等 |
| #2643 design-folder-preview | 不是，只是改同一個檔案（`.factory/contract.json`），各加各的情境 | 不用等 |
