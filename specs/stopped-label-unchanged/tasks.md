# 實作任務 — stopped-label-unchanged

- [x] 1. 預覽情境
- [x] 1.1 seed 加五筆任務並登記情境
  - `seed/issues.json`、`seed/dispatch-waiting.json`、`seed/timeline`、`seed/run-logs` 加五筆任務，任務編號 9200 到 9204（先查沒人用過）
  - 9200 工人失敗：等待代號 `worker-failed`，有派工留言（第一句寫結束碼、下面有 `~~~~text` 的最後輸出）
  - 9201 工人停了沒寫問題：代號 `worker-stopped`，有派工留言與最後輸出
  - 9202 記成往前了標籤沒變：代號 `advanced-stuck`，**沒有派工留言**，有一輪執行紀錄
  - 9203 連續被砍掉：標籤 `fac-needs-decision`，有派工留言（第一句含「跑到一半被砍掉」，沒有「要廠主決定」標題）
  - 9204 還在等派工：代號 `slots-full`，給需求 5.2 對照
  - `.factory/contract.json` 的 `preview.scenarios` 加五條：`stopped-failed`、`stopped-quiet`、`stopped-stuck`、`stopped-cut`、`stopped-still-waiting`，各寫 `how` 與 `from`（任務內文寫明「改 `contract.json` 的 `preview.scenarios`」）
  - 可觀察完成狀態：預覽起來後任務清單有那五筆；前四筆讀得到上述的等待代號與留言（9202 沒有派工留言）；`preview.scenarios` 有那五個 `name`；`contract.json` 是合法 JSON；現有測試與 `npm run seed:verify` 全過
  - 驗證：沒有可操作的畫面（新排版在子任務 3 才有），證據指向測試
  - _Requirements: 5.1, 5.2_
  - _Boundary: 預覽情境_

- [x] 2. 認種類與組字
- [x] 2.1 等待時間欄位
  - `src/shared/model.ts` 的 `WaitingNote` 加選填 `at`；`src/server/local/dispatch-waiting.ts` 讀 `at`、`src/server/routes/read.ts` 的 `toWaitingNote` 帶出，只收字串，其他型別當作沒有
  - 可觀察完成狀態：測試看得到：`at` 是字串時帶出、不是字串時沒有這個欄位；`/api/load` 的測試與 `mergeSlim.test.tsx` 照舊全過
  - _Requirements: 1.3, 4.4, 4.5_
  - _Boundary: 認種類與組字_
- [x] 2.2 認種類與組字的純函式
  - `src/web/actions/decision.ts` 加 `isDispatchComment`，與 `isDispatchQuestion` 共用站名註記的判斷
  - `src/shared/stoppedKind.ts`：`stoppedKind(task)` 回 `failed`、`stopped`、`stuck`、`cut` 或 `null`；前三種只認 `waiting_note.code`；`cut` 認標籤只有 `fac-needs-decision` 且最新一則派工貼的留言含固定片語；任務關了、分辨站、「還在等派工」的代號一律 `null`；`cut` 比 #2636 的 `decideLayout` 先判
  - `src/shared/stoppedText.ts`：`stoppedText(task, kind, now)` 回字頭、標題、副標、「要你做什麼」、最後輸出；標題與步驟寫死；副標是派工留言第一句原文（300 字上限）加標籤那一句，沒有留言就只有標籤那一句；最後輸出取第一組 `~~~~text` 之間的原文，拆不出回 `null`
  - 「要你做什麼」只寫文字，不放按鈕；`stuck` 的「一行能複製的指令」先讀 `.factory/dispatch.py` 的 `signature` 與簽名清掉的條件，驗得出才放，驗不出來只放文字，PR 內文寫明
  - `src/shared/handling.ts`：`worker-stopped`、`advanced-stuck` 也算要介入；`src/shared/waitingLine.ts` 補三個代號與被砍掉的第三行
  - 可觀察完成狀態：測試看得到：三個代號各認出一種；「還在等派工」的代號、分辨站、關掉的任務回 `null`；`cut` 認得出與留言沒有那個片語、不是派工貼的各一筆；`cut` 與 #2636 的提問標題同時存在時回 `cut`；四種的標題與步驟與 design 6.2、6.3 的表一致；沒有派工留言時副標不補字；最後輸出拆得出與拆不出各一筆；`taskHandling` 對三個代號回 owner；`stoppedKind` 與 `stoppedText` 不呼叫任何來源（請求預算）
  - 驗證：沒有可操作的畫面，證據指向測試
  - _偏離原計畫：`stuck`「一行能複製的指令」驗不出來。`dispatch.py` 的 `signature` 只看標籤，沒有清簽名的入口，`--only` 繞不過；只有手改 `dispatch-state.json` 一條路，不能確定那一行真的能讓派工再派。照 design 6.3 只放文字（換標籤再換回來），不放指令。_
  - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.4, 1.6, 1.7_
  - _Boundary: 認種類與組字_

- [x] 3. 任務頁排版
- [x] 3.1 中欄
  - `src/web/task/stopped/StoppedScene.tsx`、`Todo.tsx`、`LastOutput.tsx` 新增，`decide/decide.module.css` 加樣式；中欄由上而下：字頭、標題、副標、虛線框（只有經過，`Passage` 的 `red` 給 `null`）、最後的輸出（收合，沒有就不畫）、要你做什麼、每一輪；`failed` 與 `cut` 的標題標紅
  - `src/web/task/TaskPage.tsx` 的 `Panel` 多一個分支，放在 `decideLayout` 分支之前：`stoppedKind(task) !== null` 就畫它，每一輪當 children
  - 不畫「題目與選項」「回答框」「按鈕」；用 Mantine 元件，不用原生控件；`help/coverage.test.ts` 視情況補
  - 可觀察完成狀態：測試看得到：四種各畫出字頭、標題、副標、經過、要你做什麼、每一輪，順序與畫面稿一致；有最後輸出時收合、沒有時整格不畫；沒有題目、回答框、按鈕；「還在等派工」的任務沒套用；經過等 `/history` 回來才畫、其餘先畫；請求預算：開四種頁面打 `/api/load` 與 `/history` 的次數不超過 #2636 待裁決頁的上限
  - 驗證站證據：用情境 `stopped-failed` 截一張，與畫面稿 `ui/four-cases.html` 的第一個分頁對照
  - 驗證站證據：用情境 `stopped-quiet` 截一張，對照第二個分頁
  - 驗證站證據：用情境 `stopped-stuck` 截一張，對照第三個分頁；沒有派工留言時不畫那一行
  - 驗證站證據：用情境 `stopped-cut` 截一張，對照第四個分頁
  - 驗證站證據：用情境 `stopped-still-waiting` 截一張，證明沒有套上這個排版
  - _偏離原計畫：測試只到 `StoppedScene`、`steps`、`InfoRail` 這一層。整頁（`TaskPage`）掛起來的「還在等派工沒套用」與請求預算沒有另外寫測試：`Panel` 只多一層包裝，沒有新請求，`/history` 照舊由 `useHistoryOf` 讀一次。`help/coverage.test.ts` 沒補，整份 `src/web` 與 `src/shared` 的測試跑過，只有一筆「不准直接寫 `<ol>`」失敗，已改用 Mantine 的 `List`。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 3.1, 3.2, 3.3, 3.4, 3.5, 4.3, 4.5, 5.1, 5.2_
  - _Boundary: 任務頁排版_
- [x] 3.2 左欄與右欄
  - `src/web/task/steps.ts`：左欄那一站照種類名寫，不寫「待派工」
  - `src/web/task/InfoRail.tsx`：「誰處理」多寫種類名；歷史最新一筆是 `entries[0].text`，`stuck` 沒有派工留言時，先查那一行長什麼樣，不是停手那一行就只補字、不改併行規則
  - 可觀察完成狀態：測試看得到：四種的左欄那一站各寫出種類名、不寫「待派工」；右欄「誰處理」寫出種類名；右欄最新一筆等於完整歷史第一眼的第一行；「還在等派工」的任務照現在畫
  - 驗證站證據：用同一批情境截右欄與左欄，對照畫面稿
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 任務頁排版_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案（`.factory/contract.json`），加的不是同一個東西。不用等 |
| #2598 seed-one-file-each | 只是改同一個檔案（`seed/issues.json`），加的不是同一個東西。不用等 |
| #2667 task-queued-step | 只是改同一個檔案（`.factory/contract.json`、`src/web/task/TaskPage.tsx`），加的不是同一個東西。不用等 |
| #2670 article-lightbox | 只是改同一個檔案（`.factory/contract.json`），加的不是同一個東西。不用等 |
| #2676 task-run-log | 只是改同一個檔案（`.factory/contract.json`），加的不是同一個東西。不用等 |
