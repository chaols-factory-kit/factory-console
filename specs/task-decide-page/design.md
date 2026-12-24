# 技術設計 — task-decide-page

來源任務：#2636。需求見 `requirements.md`，畫面照 `docs/design/task-decide/`（必須遵循，不重畫）。承接 `specs/decide-answer/`（題目與選項的拆法）與 `specs/task-full-history/`（完整歷史）。

## 1. Overview

任務停在待裁決、問題是某一站的工人寫的，任務頁中欄改成畫面稿的排版。要動四件事：抓對工人問的那一則；完整歷史補上 CI、規格、上線與 PR 的 push、commit、合併，並把原始紀錄併成「一件事一行」；每一行連回出處；中欄照稿排版。

全部是讀取與畫面。不新增動作、不送 GitHub 事件、不碰 `/api/load`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 題目來源改成派工貼的那一則（站名註記是派工） | 工人那一端怎麼寫（腳手架 #323） |
| 完整歷史七種來源、三層、出處 | 子任務標題改字（#2634） |
| 經過是完整歷史的一段，另外讀、後畫 | 待核准規格、看風險說明、看證據的頁 |
| 跑完的 CI 快取，失敗的 log 按展開才抓 | 手機版（廠主：「照你建議」，選 A） |
| 資料不齊照 0.6，不猜 | 模型摘要工人的字 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 等什麼 |
|---|---|---|---|
| 1 | 預覽情境 | seed 加兩筆待裁決任務：資料齊全（CI 紅）、資料不齊；登記進 `preview.scenarios` | 無 |
| 2 | 提問來源與出處欄位 | 留言與時間線事件帶 `id` 與連結；提問來源改抓派工那一則；實作那一步不放證據；左欄「證據已收回」 | 無 |
| 3 | 完整歷史讀出 | 補 CI、規格、上線、PR push、commit；併成一件事一行；展開的原始紀錄；快取；失敗 log 路由 | 2（要 `id`） |
| 4 | 出處與本機紀錄 | 每一行的出處標記與連結；執行紀錄的行號與 `sed` 指令；「另外 N 個」收合 | 3 |
| 5 | 待裁決任務頁排版 | 中欄照稿；經過與紅的那一條；資料不齊的顯示；右欄最新一筆與筆數 | 1、2、3、4 |

第 1 塊在最前面：驗證站要有東西可以錄（5.3 第三關）。第 2 塊與第 1 塊互不相干，可以並行。

## 4. Architecture

形狀不變：server 讀 GitHub 與本機，算好交給前端；前端不持有憑證。

| 層 | 改什麼 |
|---|---|
| `src/shared/` | `Comment` 加 `id`、`url`。`HistoryEntry` 改成「一行」，底下帶原始紀錄清單（第 7 節） |
| `src/server/source/` | 時間線事件帶 `id`；新增讀 CI run 與 job、讀 PR 的 commit 與 push 的方法 |
| `src/server/history/` | 合成改成：先收原始紀錄，再按「同一秒、同一起因」併成行 |
| `src/server/routes/` | `history` 路由回新形狀；新增一條按需讀失敗 log 的路由 |
| `src/web/actions/decision.ts` | 提問來源的挑法 |
| `src/web/task/` | 待裁決的中欄、完整歷史的三層 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `seed/issues.json` | 改：加兩筆待裁決任務 | 1 |
| `seed/timeline` | 改：兩筆的留言與標籤事件 | 1 |
| `seed/pulls.json` | 改：齊全那一筆的 PR 與紅的 CI | 1 |
| `seed/run-logs` | 改：齊全那一筆的一輪執行紀錄 | 1 |
| `.factory/contract.json` | 改：`preview.scenarios` 加兩條 | 1 |
| `src/shared/model.ts` | 改：`Comment` 加 `id`、`url` | 2 |
| `src/server/source/types.ts` | 改：`TimelineEvent` 的 `commented`、`labeled`、`unlabeled` 加 `id` | 2 |
| `src/server/source/github.ts` | 改：timeline 帶 `id` | 2 |
| `src/server/line/comments.ts` | 改：留言帶 `id`、`url` | 2 |
| `src/web/actions/decision.ts` | 改：`pickSource` | 2 |
| `src/web/task/stations/Implement.tsx` | 改：不放證據全文 | 2 |
| `src/web/task/stations/verifySteps.ts` | 改：證據被退回寫「證據已收回」 | 2 |
| `src/shared/history.ts` | 改：七種來源、一行與原始紀錄 | 3 |
| `src/server/history/build.ts` | 改：併行 | 3 |
| `src/server/history/ci.ts` | 新：CI 的 run 與 job 讀成原始紀錄 | 3 |
| `src/server/history/specs.ts` | 新：規格三道核准與上線讀成原始紀錄 | 3 |
| `src/server/history/cache.ts` | 新：跑完的 CI 快取 | 3 |
| `src/server/source/types.ts` | 改：`ReadSource` 加 CI 與 PR commit 的方法 | 3 |
| `src/server/source/github.ts` | 改：實作那幾個方法 | 3 |
| `src/server/source/seed.ts` | 改：預覽版 | 3 |
| `src/server/routes/history.ts` | 改：新形狀 | 3 |
| `src/server/routes/ci-log.ts` | 新：`GET /api/ci/jobs/:id/failure`，只讀 | 3 |
| `src/server/app.ts` | 改：掛上新路由 | 3 |
| `src/server/runs/run-actions.ts` | 新：讀 `.factory/runs/*.jsonl`，回每個動作的行號 | 4 |
| `src/web/task/history/HistoryRow.tsx` | 改：三層、出處標記 | 4 |
| `src/web/task/history/Source.tsx` | 新：出處標記與「複製」 | 4 |
| `src/web/task/history/history.module.css` | 改 | 4 |
| `src/web/task/stations/triageScene.ts` | 改：判斷用不用新排版 | 5 |
| `src/web/task/stations/TriageScene.tsx` | 改：中欄排版 | 5 |
| `src/web/actions/Triage.tsx` | 改：回答與按鈕跟在題目後面 | 5 |
| `src/web/task/decide/Passage.tsx` | 新：經過與紅的那一條 | 5 |
| `src/web/task/decide/WorkerText.ts` | 新：工人的字拆標題、副標、「工人說」 | 5 |
| `src/web/task/decide/decide.module.css` | 新 | 5 |
| `src/web/task/InfoRail.tsx` | 改：最新一筆與筆數 | 5 |
| `src/web/help/coverage.test.ts` | 視情況補說明清單 | 5 |

## 6. Components & Interfaces

### 6.1 提問來源（第 2 塊，Full Block）

`pickSource(task)` 改成：從這筆任務所有留言裡，挑**站名註記是 `dispatch`** 而且**第一行之後有「要廠主決定」標題**的最新一則。挑不到回 `null`，頁面照現在畫（需求 2.4、1.5）。

| 規則 | 為什麼 |
|---|---|
| 認站名註記 `<!-- fac-station: dispatch -->`，不認站 | 現在照站排，驗證站的證據晚貼也會被當成題目（#2623） |
| 同時看標題 | 派工也貼別的字（等待、不派），不是每一則都是提問 |
| 註記只用來歸站，不代表權限 | 任何人都打得出它；這裡只是挑哪一則來「顯示」，不是授權什麼 |

欄位來源：

| 畫面欄位 | 來源 |
|---|---|
| 字頭的誰 | 該留言的站名註記，經名詞表轉成站名 |
| 字頭的幾點 | `Comment.at` |
| 字頭的等了多久 | 現在減 `Comment.at`，由前端的時鐘算 |
| 留言的出處 | 新增 `Comment.id` 與 `Comment.url` |

`Comment.id` 取 GitHub 留言的 id，`url` 是 `https://github.com/<repo>/issues/<n>#issuecomment-<id>`。舊資料沒有就缺值，出處標記不畫連結（不猜）。

實作那一步：`Implement.tsx` 只放實作站那一輪的結果。現在它出現證據，是因為留言按站歸、而證據被歸到實作；改成證據只在「驗證」那一步取（需求 2.3）。左欄驗證：任務曾經有證據、現在證據被退回（標籤回 `fac-ready`）時寫「證據已收回」，其餘維持（需求 1.6）。

### 6.2 完整歷史讀出（第 3 塊，Full Block）

`HistoryEntry` 改成一行，底下帶原始紀錄：

| 欄位 | 內容 |
|---|---|
| `at`、`source`、`text` | 一行的時間、來源、第一眼那一句 |
| `parts[]` | 組成這一行的原始紀錄，每一筆：`at`（帶秒）、`text`、`ref`（出處） |
| `run` | 第幾輪，只有執行紀錄有 |

`ref` 是下面三種之一：

| 種類 | 欄位 |
|---|---|
| `github` | `href`，指到 GitHub 那一筆的完整網址（含 `#issuecomment-…`、`#event-…`、`#step:…`） |
| `local` | `file`（`.factory/runs/` 底下的檔名）、`lines`（行號清單） |
| `none` | 讀不到出處時。畫面不畫連結 |

七種來源：`status`、`pr`、`ci`、`run`、`decision`、`spec`、`ship`。派工推算出來的（等待、不派）不單獨成一行，併進它根據的那一筆的 `parts`（需求 4.1）。

併行規則：**同一秒、同一起因**併成一行。起因取原始紀錄的來源與動作：換標籤與同一秒的派工留言併（`status`）；同一個 PR 同一秒的 push 與 commit 併（`pr`）。其餘各自一行。「一行的 `text`」取該組第一筆的白話。

新來源怎麼讀：

| 來源 | 讀哪裡 | 原始紀錄 |
|---|---|---|
| CI | 這筆任務每個 PR 的 check run 與 job（GitHub 的 Actions API） | 每次跑：workflow、job、結果；紅的：紅在哪一步與失敗的那幾行（派工留言裡有，沒有就不寫） |
| 規格 | `specs/<功能>/spec.json` 在 `spec/<任務編號>` 分支與預設分支上的 commit，與 `approve-spec` 留言 | 哪一道、誰核准、原話 |
| 上線 | 部署的 workflow run 與 `.factory/deploy/status.json` 讀得到的版本 | 哪一版、結果 |
| PR 的 push、commit、合併佇列 | PR 的 commit 清單與時間線 | sha 與訊息、進出合併佇列、合併 |

一個來源讀不到，只有它進 `failed`，其他照畫（需求 6.3）。畫面最上面寫「讀不到：<來源>」，一行。

快取：`cache.ts` 以 run id 為鍵，**跑完（`completed`）的 run 永久快取**，不再讀（需求 7.5）。還在跑的每次重讀。只存在記憶體，不寫檔、不存憑證。

失敗的 log：`GET /api/ci/jobs/:id/failure`。`:id` 必須是純數字。只在使用者展開一個失敗的 CI 時前端才呼叫。回「失敗的那幾行」（總結行與 `FAIL` 那一行，最多 40 行），不回完整 log（需求 7.4、7.6）。

### 6.3 出處與本機紀錄（第 4 塊，Full Block）

每一行與每一筆原始紀錄都有出處標記（需求 5.5）：

| 標記 | 條件 |
|---|---|
| 紫色「任務 ↗」「PR ↗」「CI ↗」「測試檔 ↗」 | `ref.kind = github`，新分頁開 `href` |
| 黃色「本機紀錄」，後面「第 N 行」與「複製」 | `ref.kind = local`，複製的是一行 `sed -n '25p;27p' <絕對路徑>`（需求 5.2、5.3） |

指令的路徑：server 回 `.factory/runs/` 的絕對路徑（它本來就知道，工廠目錄由設定給），前端只拼 `sed -n '<行>p' <路徑>`。行號清單不是純數字就不拼。**只用 `sed`**，不用 `jq`。

`run-actions.ts` 讀一份 jsonl，逐行解析，記下行號、動作種類、指令、結束碼。**只留動作，輸出只有 `is_error` 與大小**（需求 5.4）。讀檔、找檔、載入 skill 的動作收成一行「另外 N 個」（需求 4.7）；跑的指令、寫的檔案、commit、push、結束那一行各自一行。

本機沒有那份檔：不畫指令列，寫「這台機器上沒有這一輪的紀錄」（需求 6.4）。

### 6.4 待裁決任務頁（第 5 塊，Full Block）

`triageScene.ts` 判斷用新排版：標籤是 `fac-needs-decision`、不是 `parked`（先放著）、而且 `pickSource` 挑得到派工那一則（需求 1.1、1.4、1.5）。否則走舊的。

中欄由上而下：

| 位置 | 內容 | 來源 |
|---|---|---|
| 字頭 | 誰 · 幾點貼上 · 等了多久 | 6.1 |
| 標題、副標 | 工人的字，認得出才套樣式 | `WorkerText.ts` |
| 虛線框 | 上半「經過」，下半「紅的那一條」 | `Passage.tsx` |
| 「工人說」 | 工人的字裡單獨一行的判斷，原文 | `WorkerText.ts` |
| 題目與選項 | `decisionQuestions` 的結果 | 現有 |
| 回答與按鈕 | 跟在題目後面，不浮動 | `Triage.tsx` |
| 每一輪 | 移到問題下面，中間一條虛線 | 現有 `Rounds.tsx` |

`WorkerText.ts` 的認法：標題是工人的字的第一個 `#` 標題後面那一行或標題本身；副標是它後面第一個段落；「工人說」是單獨一行以「工人說」開頭的行。**認不出任何一個就整份回 `null`**，頁面從頭顯示全文，虛線框放在全文上面（需求 6.1）。不補字。

「紅的那一條」：只在派工那一則附了 CI 的 job 網址與行號時畫第一行；沒有就不畫第一行，其他行照畫（需求 6.2、3.5）。停下的原因沒有 CI 紅就整塊不畫。

右欄最新一筆與筆數（需求 1.7、4.4）：筆數數 `history.entries.length`（一行一件事），最新一筆取 `entries[0].text`。

**欄位從哪來（4.4）：**

| 畫面欄位 | 型別或介面 | 新不新 |
|---|---|---|
| 經過的每一行 | `HistoryEntry`（`entries` 前段，到停下為止） | 改 |
| 出處標記 | `HistoryEntry.parts[].ref` | 新 |
| 本機紀錄的行號與指令 | `ref.kind = local` | 新 |
| 紅的那一條的網址與行號 | 派工那一則留言裡附的 job 網址與行號，前端拆出 | 新（拆法） |
| 字頭 | `Comment.at`、站名註記 | 現有加 `id`、`url` |
| 右欄筆數 | `HistoryResponse.entries.length` | 現有 |

## 7. Data Models

只有第 6.2 節的形狀改變。`HistoryResponse` 保留 `entries` 與 `failed`；`HISTORY_SOURCES` 由五種變七種。`Comment` 加兩個選填欄位。**不碰 `/api/load` 的回應**：`Comment` 的新欄位隨它既有的形狀出現，要先確認 `/api/load` 的測試與 `mergeSlim` 讀取點清單（`src/web/poll/mergeSlim.test.tsx`）不因多兩個選填欄位而變。有影響就把 `id`、`url` 留在 `/history` 回應，不放進 `/api/load`（見第 11 節）。

## 8. System Flows

1. 使用者開待裁決任務頁。前端用 `/api/load` 已經有的任務資料畫字頭、標題、副標、題目（先畫，不等歷史）。
2. 前端另外呼叫 `GET /api/tasks/:n/history`（現有的 `useTaskHistory`），回來後畫經過與右欄筆數，後畫。
3. 展開一個失敗的 CI 時，才呼叫 `GET /api/ci/jobs/:id/failure`。

**多久被叫一次 × 一次多貴（4.6）：**

| 路由 | 多久一次 | 一次做多少事 |
|---|---|---|
| `/history` | 開頁一次；之後只在標籤事件、PR、留言三個數字任一個變了才重讀（現有 `useTaskHistory`） | 讀這筆的時間線與 PR（現有快取層）、每個 PR 的 CI run 清單一次、commit 清單一次。**跑完的 CI 讀快取**，不再打 GitHub |
| `/api/ci/jobs/:id/failure` | 只在使用者按展開；同一個 job 讀過就快取 | 讀一個 job 的 log，只回失敗的那幾行 |
| `/api/load` | 不變 | 不變 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `pickSource` | 證據留言比派工留言晚貼，仍挑派工那一則；沒有派工那一則回 `null` |
| 併行 | 同一秒的標籤與派工留言併成一行；不同秒不併 |
| 七種來源與 `failed` | 一個來源丟錯，其他照畫 |
| `WorkerText` | 認得出、認不出（整份 `null`）、只認出一部分 |
| 本機指令 | 只出現 `sed`；行號不是數字不拼 |
| 資料不齊 | 照 0.6 四種各一個測試 |
| 快取 | 跑完的 run 第二次不打來源；失敗 log 沒展開不打 |
| **請求預算** | 在測試裡數 `/history` 在開頁加三次重讀內，打 GitHub 的次數與讀檔次數，超過寫死的上限就紅。跑在 `commands.test` 裡，CI 擋得到。另有一條：開頁沒有呼叫 `/api/ci/jobs/*` |
| 守門 | 補 `mergeSlim.test.tsx` 的讀取點清單（若新增讀 `line.stations`）；用 Mantine 元件，不用原生控件；`help/coverage.test.ts` |
| 驗證站 | 見 4.5：兩個情境都在 `preview.scenarios`，第 1 塊登記 |

## 10. Integration & Migration Notes

上線順序就是第 3 節的順序：1 與 2 先，3 接在 2 後面，4 接在 3 後面，5 最後。每一塊合併之後 CI 都綠：第 2、3、4 塊只加欄位與新路由，舊的頁面照走舊的排版；第 5 塊才把待裁決頁換上新排版。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| `Comment` 加欄位可能動到 `/api/load` 與 `mergeSlim` | 第 2 塊先查；有影響就把 `id`、`url` 放在 `/history`，由第 5 塊用 `/history` 的資料拼字頭的連結 |
| 工人的字沒有固定格式（腳手架 #323） | `WorkerText` 認不出就整份回 `null`，走 0.6，不猜 |
| 紅的那一條的 job 網址與行號派工還沒附 | 照 0.6 不畫第一行；等腳手架 #323 補 |
| 上線來源讀的是本機狀態檔 | 讀不到就當「讀不到：上線」，不影響其他 |
| 時間比對（同一秒）在 GitHub 時間戳是秒的精度 | 併行用秒；同一起因才併，不會把不相干的併起來 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與它自己的情境，這一筆只加兩條情境 | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`seed/issues.json`、`seed/pulls.json`、`src/server/source/seed.ts`）。它搬任務資料的位置 | 不用等。#2598 先合併的話，第 1 塊的兩筆任務照當時的位置加 |
| #2602 review-clean-at-gate | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`）。任務編號各挑沒用過的 9 開頭編號 | 不用等 |
| #2634 subtask-title-format | 不是，只是改同一個檔案（`seed/issues.json`），加的是不同的任務 | 不用等 |
| #2643 design-folder-preview | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`、`src/shared/model.ts`、`src/server/source/types.ts`、`github.ts`、`seed.ts`）。它加 `listDesignDir` 與 `DesignDirResponse`；這一筆加 CI 與 PR commit 的讀取方法、`Comment` 的 `id` 與 `url`，名字與用途都不同 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1、1.2、1.3 | 6.4（中欄由上而下那張表）、第 5 塊 |
| Requirement 1.4、1.5 | 6.4 開頭（`triageScene.ts` 的判斷）、6.1 |
| Requirement 1.6 | 6.1（左欄「證據已收回」） |
| Requirement 1.7 | 6.4（右欄最新一筆與筆數） |
| Requirement 2.1、2.2、2.4 | 6.1（`pickSource`） |
| Requirement 2.3 | 6.1（`Implement.tsx`） |
| Requirement 3.1 | 6.2（每一筆都有 `ref`）、6.4（欄位來源表） |
| Requirement 3.2、3.3 | 6.4（`WorkerText.ts`、「工人說」原文） |
| Requirement 3.4 | 6.1（字頭欄位來源） |
| Requirement 3.5 | 6.4（紅的那一條） |
| Requirement 4.1 | 6.2（七種來源、派工併進） |
| Requirement 4.2 | 6.4（經過取 `entries` 前段） |
| Requirement 4.3、4.4 | 6.2（併行規則）、6.4（右欄筆數） |
| Requirement 4.5 | 6.2（`parts`）、6.3 |
| Requirement 4.6 | 6.4（`decide.module.css` 的底色）、第 5 塊 |
| Requirement 4.7 | 6.3（`run-actions.ts` 的收合） |
| Requirement 5.1、5.2、5.3、5.4、5.5 | 6.3 |
| Requirement 6.1 | 6.4（`WorkerText.ts` 回 `null`） |
| Requirement 6.2 | 6.4（紅的那一條） |
| Requirement 6.3 | 6.2（`failed` 與最上面一行） |
| Requirement 6.4 | 6.3 |
| Requirement 6.5 | 6.4（認不出就不補） |
| Requirement 7.1 | 第 7 節 |
| Requirement 7.2、7.3 | 第 8 節（流程 1、2） |
| Requirement 7.4、7.6 | 6.2（失敗 log 路由） |
| Requirement 7.5 | 6.2（`cache.ts`） |
| Requirement 8.1、8.2 | 第 1 塊的情境（第 5 節）、第 9 節的驗證站 |
