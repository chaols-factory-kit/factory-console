# 設計文件 — finished-run-log

## 1. Overview

任務頁「container」那一塊，現在只讀 Docker。這一筆讓它在沒有容器時（或讀不到 Docker 時）改讀 #1578 存在 `.factory/runs/` 的 `.log`。server 新增兩條只讀的路由：列出這一筆任務的每一輪、讀某一輪的 log。畫面在現有那一塊裡加一個「存下來的 log」區，有輪的選單。關卡決定頁那一句話改掉，`CONTEXT.md` 兩條說明跟著改。預覽的初始資料補六種情況。

「輪」的來源是 `.factory/runs/<YYYYMMDD-HHMMSS>-<skill>-<任務>.jsonl`（每一輪一定有，#1578 之前就有）。有同名 `.log` 才有 log。成敗取自動作紀錄：`traces/` 底下同 stem 的 `.json`（`trace.py` 用同一個 stem 命名）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 容器不在時讀 `.log`，先遮再截，純文字顯示 | 寫、刪、清 `.log`（#1578 的事） |
| 列出每一輪，預設最後一輪，可選 | 在決定頁再做一份 log |
| 「沒存 log」「沒有存下來的 log」「讀不到」三句分開 | 結束碼、搜尋、下載、手機版、任何按鈕 |
| 預覽初始資料涵蓋六種情況 | 改 `.factory/` 底下的任何東西 |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 讀存檔的 server | 共用型別與常數、`run-logs.ts`（列輪與讀 log）、seed 版、兩條路由、`app.ts` 註冊、server 測試（含請求預算） |
| 2 | 畫面與說明 | `api.ts`、`useRunLogs`、`SavedRuns`、`ContainerSlot` 接上、決定頁那一句、`CONTEXT.md` 兩條、樣式、畫面測試 |
| 3 | 預覽初始資料 | `seed/run-logs/`、`contract.json` 的容許清單 |

第 2 塊要打第 1 塊新增的介面（`/api/tasks/:n/runs`、型別），所以**等第 1 塊**。第 3 塊的檔案是第 1 塊的 seed 讀取器要讀的格式，所以也**等第 1 塊**；第 3 塊與第 2 塊可並行。第 2 塊的驗證站證據要有初始資料才錄得到六種情況，所以**第 2 塊也等第 3 塊**（5.3 第三關）。順序：1 → 3 → 2。

## 4. Architecture

```mermaid
flowchart LR
  B[瀏覽器] -->|任務編號| R1[GET runs]
  B -->|任務編號 加 第幾輪| R2[GET runs n log]
  R1 --> L[run-logs.ts]
  R2 --> L
  L -->|列目錄| D[.factory/runs/]
  L -->|讀成敗| T[.factory/traces/]
  L -->|讀一個 .log 的尾端| D
  L --> M[maskSecrets]
```

| 決定 | 理由 |
|---|---|
| 瀏覽器只給任務編號與「第幾輪」 | 不能指名檔案或路徑。檔名由 server 從目錄列出來，用寫死的樣式過濾 |
| 兩條路由，不併進現有的 containers | 列輪便宜（只列目錄），讀 log 才讀檔。分開才能「選輪不重載整頁」，也守得住一次請求最多讀一個檔 |
| 輪由 `.jsonl` 認 | `.jsonl` 每一輪都有。以 `.log` 認的話，#1578 之前的輪就不存在，R3.1 就寫不出來 |
| 第幾輪從最舊算起、1 起算 | 新輪進來時舊的編號不變。列表顯示最新在前 |
| seed 模式讀 `seed/run-logs/`，不碰 `.factory/runs/` | R1.6。預覽碰不到真的紀錄 |
| 不快取檔案內容 | 檔案可能還在長（進行中的輪）。列目錄用既有的 `listDirCached` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/run-log.ts` | 新增：型別、`RUN_LOG_MAX_BYTES`、`RUNS_LIST_MAX` | 1 |
| `src/server/runs/run-logs.ts` | 新增：`listRuns`、`readRunLog` | 1 |
| `src/server/runs/seed.ts` | 新增：seed 版 `listSeedRuns`、`readSeedRunLog` | 1 |
| `src/server/routes/run-logs.ts` | 新增：兩條 GET 路由 | 1 |
| `src/server/app.ts` | 改：註冊上面的路由 | 1 |
| `src/server/local/traces.ts` | 改：匯出 `resultOf` 已有；新增 `readRunResult(traceDir, stem)` 小函式 | 1 |
| `src/server/runs/run-logs.test.ts` | 新增 | 1 |
| `src/server/routes/run-logs.test.ts` | 新增 | 1 |
| `src/web/api.ts` | 改：`fetchRuns`、`fetchRunLog` | 2 |
| `src/web/detail/useRunLogs.ts` | 新增 | 2 |
| `src/web/detail/SavedRuns.tsx` | 新增 | 2 |
| `src/web/detail/ContainerSlot.tsx` | 改：沒有容器或讀不到時放 `SavedRuns`，拿掉舊那一句 | 2 |
| `src/web/gate/GateContainerAlert.tsx` | 改：那一句換成新的 | 2 |
| `src/web/styles.css` | 改：輪的選單與來源標籤 | 2 |
| `CONTEXT.md` | 改：「container」與「關卡的 container 警示」兩條區塊說明 | 2 |
| `src/web/detail/container.test.tsx`、`src/web/gate/GateContainerAlert.test.tsx` | 改：舊那一句的斷言換成新的 | 2 |
| `src/web/detail/savedRuns.test.tsx`、`src/web/detail/savedRuns.budget.test.tsx` | 新增 | 2 |
| `seed/run-logs/index.json` | 新增：每一筆任務的輪清單 | 3 |
| `seed/run-logs/*.log` | 新增：各情況的 log 內容 | 3 |
| `.factory/contract.json` | 改：`allowance` 加輪的時間欄（任務內文寫明改這一份） | 3 |

`CONTEXT.md` 只改「區塊說明」那一節，不碰「工廠運作」。

## 6. Components & Interfaces

### 6.1 型別與常數（`src/shared/run-log.ts`）— Full Block

| 名稱 | 內容 |
|---|---|
| `RUN_LOG_MAX_BYTES` | 1,048,576。一次最多讀的檔案大小 |
| `RUNS_LIST_MAX` | 50。列輪最多回幾輪（最新的 50 輪） |
| `RunEntry` | `{ n: number; station: Station; started_at: string \| null; result: "success" \| "failure" \| "other" \| null; log: "saved" \| "none" \| "unreadable" }` |
| `RunsResult` | `{ status: "ok"; runs: RunEntry[]; more: boolean }`，或 `{ status: "unreadable"; reason: string }` |
| `RunLogResult` | `{ status: "ok"; lines: LogLine[]; total: number; total_exceeds: boolean; cut_head: boolean }`，或 `{ status: "empty" }`，或 `{ status: "none" }`，或 `{ status: "unreadable"; reason: string }` |

`RunEntry` 畫面欄位從哪來（4.4）：

| 畫面欄位 | 來源 |
|---|---|
| 第幾輪 `n` | 新：`listRuns` 依檔名時間排序，從最舊 1 起算 |
| 站 `station` | 檔名的 skill 經既有 `stationOfSkill` |
| 開始時間 `started_at` | 新：檔名的 `YYYYMMDD-HHMMSS` 當本機時間轉 ISO（`.jsonl` 的時間；與 trace 的 `started_at` 差幾秒，不拿來比對，只拿來顯示）。解不出來是 null |
| 成敗 `result` | 既有 `resultOf`，經新增的 `readRunResult(traceDir, stem)` 讀 `traces/<stem>.json` 的根 span。沒有 trace 檔是 null |
| log 狀態 `log` | 新：有同名 `.log` 且是一般檔（不是符號連結）是 `saved`；沒有是 `none`；有但 `lstat` 失敗或不是一般檔是 `unreadable` |
| log 行 `LogLine` | 既有型別。`at` 一律 null（行首已經有 `HH:MM:SS`，在文字裡） |

### 6.2 `listRuns(runsDir, traceDir, task)` — Full Block

| 項目 | 行為 |
|---|---|
| 輸入 | 任務編號（整數）。目錄由 server 設定給，不來自請求 |
| 過濾 | 檔名符合 `^(\d{8}-\d{6})-(fac-[a-z0-9-]+)-(\d+)\.(jsonl\|log)$`，第三組等於任務編號。其他一律略過。`fac-12` 不會誤中 `fac-123`，因為整數比對而不是子字串 |
| 輪 | 以 `.jsonl` 的 stem 為一輪。只有 `.log` 沒有 `.jsonl` 的不算一輪（log 不憑空造出輪） |
| 順序 | 依 stem 字串（時間在前）。回傳最新在前，只取最新 `RUNS_LIST_MAX` 輪，超過 `more: true` |
| 目錄不存在 | `ok`，`runs: []`（沒跑過）。目錄存在卻讀不到：`unreadable`，原因寫「讀不到 .factory/runs/」。不洩漏絕對路徑 |
| 讀成敗 | 每一輪最多讀一個 trace 檔（既有 `readJsonCached`，單檔上限沿用 `MAX_FILE_BYTES`）。讀不到或壞掉是 `result: null`，不讓整份列表失敗 |

### 6.3 `readRunLog(runsDir, task, n)` — Full Block

| 步驟 | 行為 |
|---|---|
| 1 | `n` 要是正整數，否則 400（路由擋）。用跟列輪同一個函式重算清單，取第 n 輪；沒有這一輪回 404 |
| 2 | 該輪 `.log` 沒有：`{status:"none"}`。`lstat` 是符號連結或不是一般檔：`unreadable`，原因「不是一般檔案」 |
| 3 | 開檔、`fstat`，只讀尾端最多 `RUN_LOG_MAX_BYTES`，**一次請求一個檔、一次 open**。大於上限時 `cut_head: true`，並丟掉讀到的第一個不完整的行 |
| 4 | 讀失敗：`unreadable`，原因只寫 `EACCES` 一類的中文說法（「沒有讀取權限」「檔案讀到一半不見了」），不寫路徑 |
| 5 | 以 UTF-8 解碼（壞位元組換成替代字元）、去 ANSI、**先 `maskSecrets` 整段**，再按行切，再取最後 200 行（`CONTAINER_LOG_LINES`），每行超過 20,000 字截斷。**順序固定：遮 → 切行 → 截行數 → 截行長** |
| 6 | 全空（或只有空白行）：`{status:"empty"}`。否則 `total` 是讀到的行數，`total_exceeds` 在 `cut_head` 為 true 時也為 true（總數不可知） |

純文字：回的是 JSON 字串，畫面用文字節點渲染，不經 `dangerouslySetInnerHTML`。log 的內容不進任何會被解讀的路徑（不當 markdown、不當連結、不當指令）。

### 6.4 路由（`src/server/routes/run-logs.ts`）— Full Block

| | |
|---|---|
| `GET /api/tasks/:number/runs` | `:number` 要全數字，否則 400。回 `RunsResult`。`Cache-Control: no-store`。query 一律忽略 |
| `GET /api/tasks/:number/runs/:n/log` | `:number`、`:n` 都要全數字且 n ≥ 1，否則 400。回 `RunLogResult`；沒有這一輪回 404。query 一律忽略 |
| 方法 | 只有 GET。不送任何 GitHub 事件，不依賴 reader，沒有憑證也註冊 |
| source | `seed` 走 `seed.ts`，否則走 `run-logs.ts`；跟 containers 路由同一個分法 |

CSP 不動。回應是 JSON，不加任何標頭以外的東西。

### 6.5 seed 版（`src/server/runs/seed.ts`）— Summary Only

`seed/run-logs/index.json` 以任務編號為鍵，值是 `RunEntry` 的清單（最舊在前，`n` 由讀取器依位置補）與一個檔名欄位。log 內容讀 `seed/run-logs/<檔名>`，檔名同樣用樣式驗證，只在 `seed/run-logs/` 底下。清單裡標 `unreadable` 的輪，讀取器直接回 `unreadable`，不真的去製造權限錯誤。讀取同樣先遮再截，用同一個函式（共用 6.3 第 5 步），seed 檔裡放像憑證的字串才證明得了「顯示前已遮」。

### 6.6 畫面（`SavedRuns.tsx`、`useRunLogs.ts`）— Full Block

| 項目 | 行為 |
|---|---|
| 放哪 | `ContainerSlotView` 裡。`r.containers.length > 0`：照舊，不放。沒有容器（`ok` 空）或 Docker `unreadable`：取代原本那句「跑完的容器不留 log」，放 `SavedRuns`。「讀不到 Docker」那張警示照舊在上面，並加一句「這不等於沒有容器在跑」（已有） |
| 載入 | `useRunLogs(number, enabled)`：`enabled` 為真時讀一次 `runs`；預設選最新一輪、讀它的 log。**不輪詢**。換任務就重來，晚到的回應丟掉。`enabled` 為假（有容器）不發請求 |
| 選輪 | 有一輪以上才列選單，最新在前，每列：站、絕對時間、成敗（文字加圖示）、沒存 log 的標「沒有存 log」。只有一輪不畫選單，只標是哪一輪。選另一輪只發一次 `runs/:n/log`，不重載頁面 |
| 來源標籤 | 「存下來的檔案，不是 Docker」。Docker 那一塊維持「來自 Docker，不是 GitHub」 |
| 四種字 | `none` 且該輪列表有輪：「這一輪沒有存 log」。完全沒有輪也沒有容器：「這一筆任務沒有存下來的 log」加既有 `lastRound` 那一行（保留最後一輪成敗）。`unreadable`：寫原因，不寫成沒有。`empty`：「還沒有輸出」。四句不合併 |
| 截斷提示 | `total_exceeds` 或 `cut_head`：「只顯示最後 200 行，共 N 行」（總數不可知時寫「共超過 N 行」） |
| log 區 | 沿用 `LogView`：固定高度、自己捲動、長行換行、文字節點 |
| 按鈕 | 沒有啟動、停止、重起、刪除。選單是唯一互動，而且只換顯示 |
| 失敗 | `runs` 請求失敗：寫原因，不寫成沒有存下來的 log。log 請求失敗：只影響那一區 |

### 6.7 決定頁那一句（`GateContainerAlert.tsx`）— Summary Only

`goneNotice` 那一行改成「這一輪的容器已經不在，log 在任務頁看存下來的檔案」，後面接既有指向任務頁 `container` 塊的連結（已有 `data-block-target="container"`），不另外讀 log、不發新請求。

### 6.8 名詞與說明（`CONTEXT.md`）— Summary Only

「container」那一條：沒有容器時改讀存下來的 log，拿掉「跑完的容器不留 log」。「關卡的 container 警示」那一條：輪失敗而容器已不在時，log 在任務頁看存下來的檔案。問號說明讀的是 `CONTEXT.md`，所以兩邊自動一致；測試確認畫面上不再出現舊那一句。

## 7. Data Models

| 資料 | 形狀 |
|---|---|
| `.log` | 純文字，`HH:MM:SS  …` 一行一行，UTF-8（#1578 定的）。這一筆只讀 |
| 輪的檔名 | `<YYYYMMDD-HHMMSS>-<skill>-<任務>.jsonl／.log`。只認 6.2 那個樣式 |
| `seed/run-logs/index.json` | `{ "<任務編號>": [ { file: "<stem>", station, started_at, result, log: "saved\|none\|unreadable" } ] }` |

沒有新的持久化，不寫任何檔案。

## 8. System Flows

| 動作 | 流程 |
|---|---|
| 打開任務頁 | 既有 `containers` 輪詢照舊。沒有容器或讀不到 Docker 時，`SavedRuns` 讀一次 `runs`，再讀最新一輪的 `log` |
| 選另一輪 | 一次 `runs/:n/log` |
| 有容器 | 不發 `runs` 請求 |
| 容器跑完、列表變空 | `enabled` 由假變真，這時才讀一次 `runs` |

**多久被叫一次 × 一次多貴：**

| 路由 | 多久一次 | 一次做多少事 |
|---|---|---|
| `runs` | 每次打開任務頁一次，加上「有容器變成沒有容器」一次。**不輪詢** | 列一個目錄（既有快取）、最多讀 50 個小的 trace 檔（既有快取） |
| `runs/:n/log` | 打開一次，每選一輪一次。**不輪詢** | 重列一次目錄、讀一個檔的最後 1 MiB |

進行中的輪，log 還在長，但這一筆不輪詢它：廠主要看最新的內容，重新整理或換任務再進來（不新增計時器）。這跟「沒有容器」是同一個情境：容器在跑時走 Docker，那一邊本來就輪詢。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 列輪：只認自己的任務、`fac-12` 不中 `fac-123`、只有 `.log` 不成輪、排序與編號穩定、超過 50 輪 `more` | `run-logs.test.ts`，用暫存目錄 |
| 路徑：任務編號與 n 的怪值（`../`、`%2e%2e`、負數、很大的數、小數）都落在 400 或 404，沒有任何讀檔落在 `.factory/runs/` 之外；符號連結指到外面的 `.log` 回 `unreadable` | 路由測試 + `run-logs.test.ts` |
| 遮蔽與順序：一個權杖跨過 200 行邊界與位元組邊界，輸出沒有殘片；ANSI 去掉；純文字（含 `<script>`）原樣在字串裡 | `run-logs.test.ts` |
| 大小：1 MiB 以上只取尾端、`cut_head` 為真、丟掉第一個不完整行 | `run-logs.test.ts` |
| 六種情況與四句字不混 | `savedRuns.test.tsx`，狀態由外面給 |
| 沒有按鈕、沒有 `dangerouslySetInnerHTML`、舊那一句不再出現 | `savedRuns.test.tsx`、既有 container 與決定頁測試改斷言 |
| 只有 GET、不送事件、CSP 不動 | `routes/run-logs.test.ts` |
| **請求預算** | `savedRuns.budget.test.tsx`：用假計時器跑 5 分鐘，有容器時 `runs` 請求數為 0；沒有容器時 `runs` 為 1、`log` 為 1，不隨時間增加；選三次輪 `log` 增加 3。上限寫死在測試裡。server 側：一次 `log` 請求只 `open` 一個檔（測試用注入的讀檔函式數次數） |
| seed | `seed.test.ts`：六種情況都讀得到，seed 模式不讀真的 `.factory/runs/`（目錄指到不存在的路徑，結果不變） |
| 驗證站證據 | 驗證站錄六種情況（沒有核取方塊，見 tasks） |

## 10. Integration & Migration Notes

1. 先合第 1 塊（server 路由，畫面還沒接，無害）。
2. 第 3 塊（初始資料與容許清單）。
3. 第 2 塊（畫面、決定頁、`CONTEXT.md`）。畫面接上的同時，舊那一句消失。
4. #1578 已關。它的映像要重建，容器裡的工人才會存 `.log`：那是廠主在 #1578 之後的事，不在這一筆。沒重建前，新輪都顯示「這一輪沒有存 log」，這是設計過的行為，不是壞掉。
5. 沒有 migration，不改任何既有檔案格式。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。對方改 `preview.up_command` 與 `preview.scenarios`，這一份只在 `allowance` 加一項 | 不用等 |

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 開始時間用檔名的本機時間 | 檔名是 `date` 的本機時間。控制台與派工在同一台機器，所以對得上；跨時區搬動檔案就會差。只用來顯示與排序，不拿來對 trace |
| 成敗靠 trace 檔存在 | `trace.py` 寫不成時那一輪沒有成敗，畫面寫「成敗不明」，不猜 |
| 進行中的輪沒有更新 | 不輪詢。容器在跑時看 Docker，那邊輪詢。兩個狀態切換的瞬間可能看到舊的一份，重新整理即可 |
| 1 MiB 上限 | 一輪極長（數萬行）只看得到尾端 200 行，且 `cut_head` 時總數不可知。可接受：廠主查的是最後出事的地方 |
| 遮蔽只認已知樣式 | 同 `mask.ts`，不擴大。#1578 存檔時也遮一次，這一筆是第二道 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.6「放哪」：有容器照舊 |
| R1.2、R1.3 | 6.2、6.3、6.6 |
| R1.4 | 6.6 來源標籤 |
| R1.5、R5.1、R5.2 | 6.4 只有 GET、6.6 沒有按鈕、不存第二份 |
| R1.6 | 6.5、第 4 節 |
| R2.1、R2.4 | 6.2 順序、6.6 選輪 |
| R2.2、R2.3、R2.5 | 6.6 載入與選輪 |
| R2.6、R2.7 | 6.2 過濾、6.4 路由參數、第 4 節 |
| R3.1、R3.2、R3.3、R3.4、R3.5 | 6.3 步驟 2、4、6；6.6 四種字 |
| R4.1、R4.2 | 6.3 步驟 5 |
| R4.3、R4.4 | 6.3 末段純文字、6.6 log 區 |
| R4.5、R4.6 | 6.3 步驟 3、6；6.6 截斷提示 |
| R5.3、R5.7 | 6.2、6.3、第 8 節預算、第 9 節 |
| R5.4、R5.5、R5.6 | 6.4 不動 CSP；第 9 節 `npm test`、`check:secrets` |
| R6.1、R6.4 | 6.6、6.7 |
| R6.2、R6.3、R6.5 | 6.8 |
| R7.1–R7.6 | 6.5、第 5 節 `seed/run-logs/` |
| R7.7 | 第 5 節 `contract.json` 的 `allowance` |

| 塊 | 對到的驗收條件 |
|---|---|
| 1 | R1.1–1.3、1.5、1.6、R2.1、2.4、2.6、2.7、R3.1–3.5（server 一側）、R4.1–4.2、4.5、4.6、R5.2、5.3、5.7 |
| 2 | R1.4、R2.2、2.3、2.5、R3（畫面一側）、R4.3、4.4、R5.1、5.4–5.6、R6.1–6.5 |
| 3 | R7.1–7.7 |
