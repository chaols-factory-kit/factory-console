# 實作任務 — task-decide-page

- [x] 1. 預覽情境
- [x] 1.1 seed 加兩筆待裁決任務並登記情境
  - `seed/issues.json`、`seed/timeline`、`seed/pulls.json`、`seed/run-logs` 加兩筆待裁決任務，任務編號挑沒用過的 9 開頭編號
  - 第一筆資料齊全：派工貼的提問（有「要廠主決定」標題、副標、「工人說」、題目與選項、CI job 網址與行號）、一個 PR 與紅的 CI、一輪執行紀錄；驗證站證據之後貼過又被退回
  - 第二筆資料不齊：派工貼的提問認不出標題與副標，沒有 CI 網址
  - `.factory/contract.json` 的 `preview.scenarios` 加兩條：`decide-ci-red`、`decide-partial`，各寫 `how` 與 `from`
  - 可觀察完成狀態：預覽起來後，任務清單裡有那兩筆，標籤都是 `fac-needs-decision`；齊全那一筆有 PR、紅的 CI 與一輪執行紀錄；`preview.scenarios` 有那兩個 `name`；現有的測試與 seed 檢查全過
  - 驗證：沒有可操作的畫面（待裁決的新排版在第 5 塊才有），證據指向測試
  - _Requirements: 8.1, 8.2_
  - _Boundary: 預覽情境_

- [x] 2. 提問來源與出處欄位
- [x] 2.1 留言與時間線事件帶 id 與連結
  - `src/shared/model.ts` 的 `Comment` 加選填 `id`、`url`
  - `src/server/source/types.ts`、`github.ts` 的 `commented`、`labeled`、`unlabeled` 事件帶 `id`
  - `src/server/line/comments.ts` 留言帶 `id`、`url`（`https://github.com/<repo>/issues/<n>#issuecomment-<id>`）；舊資料沒有就缺值
  - 先確認 `/api/load` 的測試與 `mergeSlim.test.tsx` 不因多兩個選填欄位而變；有影響就把 `id`、`url` 只放 `/history` 的回應，不放進 `/api/load`，並在 PR 內文寫明
  - 可觀察完成狀態：測試看得到留言有 `id` 與 `url`、舊資料缺值時不出錯；`/api/load` 的回應測試與 `mergeSlim.test.tsx` 照舊全過
  - _Requirements: 7.1, 5.1_
  - _Boundary: 提問來源與出處欄位_
  - _偏離原計畫：`url` 在 `derive.ts` 產（要 owner/repo），所以 `LineContext` 與 `LineInput` 加選填 `repo`，只有 github 模式給；seed 模式只有 `id`、沒有 `url`。`/api/load` 的測試與 `mergeSlim.test.tsx` 不受影響，`id`、`url` 留在 `/api/load`。_
- [x] 2.2 提問來源改抓派工那一則
  - `src/web/actions/decision.ts` 的 `pickSource`：挑站名註記是 `dispatch`、而且第一行之後有「要廠主決定」標題的最新一則；挑不到回 `null`
  - `src/web/task/stations/Implement.tsx` 只放實作站那一輪的結果，不放證據全文
  - `src/web/task/stations/verifySteps.ts`：任務曾經有證據、現在證據被退回（標籤回 `fac-ready`）時，左欄驗證寫「證據已收回」，不寫「待派工」
  - 可觀察完成狀態：測試看得到：證據留言比派工留言晚貼，仍挑派工那一則；沒有派工那一則回 `null`；有證據時「實作」那一步不出現證據全文；證據被退回時左欄驗證是「證據已收回」
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 1.6_
  - _Boundary: 提問來源與出處欄位_
  - _偏離原計畫：「證據已收回」寫在左欄的 `src/web/task/steps.ts`，不是 `verifySteps.ts`（左欄的字從那裡來；`verifySteps.ts` 是中欄的步驟）。`Implement.tsx` 與 `implementSteps.ts` 本來就不取證據留言，沒有改程式，只補了測試。_

- [x] 3. 完整歷史讀出
- [x] 3.1 歷史形狀、併行與新來源的讀取
  - `src/shared/history.ts`：`HistoryEntry` 改成一行，帶 `parts[]`（`at` 帶秒、`text`、`ref`）與 `run`；`ref` 三種：`github`、`local`、`none`；`HISTORY_SOURCES` 由五種變七種（`status`、`pr`、`ci`、`run`、`decision`、`spec`、`ship`）
  - `src/server/history/build.ts`：先收原始紀錄，再把同一秒、同一起因的併成一行；派工推算出來的併進它根據的那一筆
  - `src/server/history/ci.ts`、`specs.ts` 新增：CI 的 run 與 job、規格三道核准與上線，讀成原始紀錄
  - `src/server/source/types.ts` 的 `ReadSource` 加 CI 與 PR commit 的方法；`github.ts`、`seed.ts` 實作
  - 一個來源讀不到，只有它進 `failed`，其他照畫
  - 可觀察完成狀態：測試看得到：同一秒的標籤與派工留言併成一行、不同秒不併；七種來源各有一行的樣子；一個來源丟錯時其他來源照出且 `failed` 只有它；沒有任何紀錄時 `entries` 是空陣列
  - _Requirements: 4.1, 4.3, 4.4, 4.5, 6.3, 3.1_
  - _Boundary: 完整歷史讀出_
  - _偏離原計畫：(1) `ReadSource` 加的四個方法（`listCiRuns`、`listCiJobs`、`listPullCommits`、`getJobLog`）是選填，舊的測試替身不用跟著改；CI 拆成「run 清單」與「每個 run 的 job」兩個方法，這樣跑完的 run 的 job 才能只讀一次。(2) 規格三道核准讀的是任務上的核准留言（已經解成 decisions），不是 spec.json 的 commit：spec.json 沒有每一道的時間，而讀 commit 歷史每一版要多打好幾次請求。所以規格的核准從 `decision` 移到 `spec`，`decision` 只剩其他站的決定。(3) 上線讀 `.factory/deploy/status.json`，檔裡 `issues` 寫了這一筆才列，沒寫不猜；預覽沒有這個檔，所以預覽沒有上線列。(4) 派工推算的等待與停手併進同一秒的標籤那一行；`dispatch` 不再是來源。(5) 預覽的 CI 與 commit 放在新檔 `seed/ci.json`（只有 #2381）。(6) `run` 的出處這一塊先是 `none`，本機紀錄的行號是第 4 塊。_
- [x] 3.2 快取與失敗 log 路由
  - `src/server/history/cache.ts`：以 run id 為鍵，`completed` 的 run 永久快取，只存記憶體
  - `src/server/routes/ci-log.ts`：`GET /api/ci/jobs/:id/failure`，`:id` 必須是純數字，只回失敗的那幾行（最多 40 行），只讀；`app.ts` 掛上
  - `src/server/routes/history.ts` 回新形狀
  - 可觀察完成狀態：測試看得到：跑完的 run 第二次不打來源、還在跑的每次重讀；`:id` 不是純數字回 400；回的行數不超過 40；沒有人呼叫它時不打 GitHub；請求預算測試：開頁加三次重讀內，打 GitHub 的次數與讀檔次數不超過寫死的上限，且開頁沒有呼叫 `/api/ci/jobs/*`
  - _Requirements: 7.2, 7.4, 7.5, 7.6_
  - _Boundary: 完整歷史讀出_

- [x] 4. 出處與本機紀錄
- [x] 4.1 讀執行紀錄的動作
  - `src/server/runs/run-actions.ts`：讀 `.factory/runs/*.jsonl`，逐行解析，記行號、動作種類、指令、結束碼；輸出只留 `is_error` 與大小
  - 讀檔、找檔、載入 skill 收成一行「另外 N 個」；跑的指令、寫的檔案、commit、push、結束各自一行
  - server 回 `.factory/runs/` 的絕對路徑；本機沒有那份檔就回缺值
  - 可觀察完成狀態：測試看得到：一份 jsonl 解出每個動作的行號；讀檔三次收成「另外 3 個」；輸出內容不在結果裡；檔案不存在時回缺值而不是丟錯
  - _Requirements: 4.7, 5.4, 6.4_
  - _Boundary: 出處與本機紀錄_
- [x] 4.2 出處標記與複製
  - `src/web/task/history/Source.tsx` 新增：`github` 畫紫色「任務 ↗」「PR ↗」「CI ↗」「測試檔 ↗」新分頁開；`local` 畫黃色「本機紀錄」、「第 N 行」與「複製」
  - 複製的是 `sed -n '<行>p' <絕對路徑>`，只用 `sed`；行號清單不是純數字就不拼
  - `HistoryRow.tsx` 與 `history.module.css`：三層（第一眼一行、展開列原始紀錄帶秒、出處）；每一行都有出處標記；展開失敗的 CI 時才呼叫失敗 log 路由；本機沒有那份紀錄時寫「這台機器上沒有這一輪的紀錄」；用 Mantine 元件
  - 可觀察完成狀態：測試看得到：`github` 的連結帶 `href` 且新分頁開；複製的字串只有 `sed`、行號含非數字時不產生指令；每一行都有出處標記；沒有展開時不呼叫 `/api/ci/jobs/*`，展開失敗的 CI 才呼叫一次；本機沒有紀錄時畫出指定那句
  - _Requirements: 5.1, 5.2, 5.3, 5.5, 6.4, 7.6, 4.5_
  - _Boundary: 出處與本機紀錄_
  - _偏離原計畫：(1) `/history` 的回應多一個選填的 `runsDir`（`.factory/runs/` 的絕對路徑，只有 github 模式給），複製指令用它拼。(2) 第 3 塊的 `run` 出處還是 `none`，這一塊沒有把 `run-actions.ts` 接進歷史讀出，所以畫面上 `local` 的標記有，但真實資料裡執行那一行還是顯示「這台機器上沒有這一輪的紀錄」；接進去留給後面。(3) 每一行第一眼的出處取第一筆原始紀錄的出處；展開按鈕是每一行自己的。_

- [x] 5. 待裁決任務頁排版
- [x] 5.1 工人的字拆解與判斷用不用新排版
  - `src/web/task/decide/WorkerText.ts` 新增：第一個 `#` 標題為標題、其後第一個段落為副標、單獨一行以「工人說」開頭的行為「工人說」；認不出任何一個整份回 `null`
  - `src/web/task/stations/triageScene.ts`：標籤是 `fac-needs-decision`、不是 `parked`、而且 `pickSource` 挑得到，才用新排版；待核准規格、看風險說明、看證據與挑不到的照舊
  - 可觀察完成狀態：測試看得到：認得出、認不出（整份 `null`）、只認出一部分各一個；待核准規格、看風險說明、看證據與 `parked` 不走新排版；挑不到派工那一則不走新排版
  - _Requirements: 1.4, 1.5, 3.2, 3.3, 6.1, 6.5_
  - _Boundary: 待裁決任務頁排版_
  - _偏離原計畫：判斷函式叫 `decideLayout`，放在 `triageScene.ts`；「分辨站停下來問的不套用」（#2653 留言）由 `TaskPage.tsx` 的 `Panel` 用「等你決定的站不是分辨」排除，不在 `decideLayout` 裡。標題的認法：第一個 `#` 標題若只是「要廠主決定」，標題取它後面第一行；「問題 N」的標題不當成工人的標題。_
- [x] 5.2 中欄、經過與紅的那一條、右欄
  - `TriageScene.tsx`、`decide/Passage.tsx`、`decide/decide.module.css`：中欄由上而下為字頭（誰、幾點、等了多久）、標題、副標、虛線框（經過、紅的那一條）、「工人說」、題目與選項、回答與按鈕、每一輪；不出現設計稿 0.2 列的任何一項；經過在底色上看得出來
  - `Triage.tsx`：回答與按鈕跟在題目後面，不浮動
  - 紅的那一條只在停下原因有 CI 紅時畫；沒有 job 網址與行號就不畫第一行；標題、副標、題目先畫，經過等 `/history` 回來才畫
  - `InfoRail.tsx`：筆數數 `entries.length`，最新一筆是 `entries[0].text`
  - `help/coverage.test.ts` 視情況補說明清單；用 Mantine 元件，不用原生控件
  - 可觀察完成狀態：測試看得到：新排版的元素順序與設計稿 0.3 到 0.5 一致，0.2 列的項目一個都不出現；資料不齊時全文從頭顯示、虛線框在全文上面、不畫「工人說」；沒有 CI 紅時不畫紅的那一條；右欄最新一筆等於完整歷史第一眼的第一行；`/history` 還沒回來時標題、副標、題目已經畫出
  - 驗證站證據：用情境 `decide-ci-red` 截一張，與畫面稿並排，逐條對設計稿 0.2 到 0.5
  - 驗證站證據：用情境 `decide-partial` 截一張，照設計稿 0.6
  - _Requirements: 1.1, 1.2, 1.3, 1.7, 3.4, 3.5, 4.2, 4.6, 6.1, 6.2, 7.3, 8.1, 8.2_
  - _Boundary: 待裁決任務頁排版_
  - _偏離原計畫：(1) 桌面中欄實際接在 `TaskPage.tsx` 的 `Panel`（`TriageScene.tsx` 只有手機版與詳細頁在用，手機版照舊），所以新排版元件 `DecideScene` 放在 `TriageScene.tsx`，由 `Panel` 在「等你決定的站不是分辨、`decideLayout`、`triageAvailable`」時用，每一輪（實作站的 stepper）當 children 放在問題下面。(2) `Triage.tsx`（actions）加 `page` 參數：拿掉標題、副標、「工人說」那幾行（行數不變），回答列的 sticky 在 `[data-decide-page]` 底下關掉（`styles.css`）。(3) 經過取「廠主上一次回答之後（沒有就從頭）、最新的 12 行」，由舊到新；規格沒寫起訖，這是我定的。(4) 紅的那一條：job 網址認 `…/actions/runs/N/job/M`，行號認網址後的 `#step:步:行` 或同一行的「第 N 行」；第二行寫 PR 編號與 head，來自任務資料。(5) 右欄筆數本來就數 `entries.length`、最新一筆本來就是 `entries[0].text`，只把「筆」改成「件事」（設計稿 0.3）。(6) `help/coverage.test.ts` 不用補。_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案（`.factory/contract.json`），加的不是同一個東西。不用等 |
| #2598 seed-one-file-each | 只是改同一個檔案（`seed/issues.json`、`seed/pulls.json`、`src/server/source/seed.ts`），加的不是同一個東西。不用等 |
| #2602 review-clean-at-gate | 只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`），加的不是同一個東西。不用等 |
| #2634 subtask-title-format | 只是改同一個檔案（`seed/issues.json`），加的不是同一個東西。不用等 |
| #2643 design-folder-preview | 只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`、`src/shared/model.ts`、`src/server/source/types.ts`、`github.ts`、`seed.ts`），加的不是同一個東西。不用等 |
