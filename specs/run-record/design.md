# 設計文件 — run-record

## 1. Overview

新增一條讀取路由 `GET /api/tasks/:number/runs/:n/record`，回「一輪的紀錄」：把 `.factory/runs/<stem>.jsonl`（動作、token、總額、總結）、同名 `.log`（失敗那一行的訊息）與 Docker 的狀態合成一份。現有的 `/runs` 與 `/runs/:n/log` 一個字都不動。沒有畫面，畫面是 #1748。

這一份假設 `.jsonl` 的格式是 `.factory/worker/stream-view.py` 寫出來的七種事件：`init`、`tool_use`、`tool_result`、`turn`、`result`。每一行一個 JSON。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一輪一份合成紀錄，步驟以 `.jsonl` 為準 | 畫面（#1748） |
| 每一步的 token 與約略費用 | 改 `stream-view.py`、`run-worker.sh`（#1578 已做完） |
| 失敗與被擋的錯誤訊息 | 改現有兩條路由的回應 |
| 還在不在跑，向 Docker 問 | 補 309 輪舊 `.log`、清舊檔案 |
| 遮憑證、拿掉 worktree 路徑 | 寫或刪任何檔案 |
| `seed/` 的預覽資料 | |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 型別與合成 | `src/shared/run-record.ts` 的型別，加上讀兩個檔案、合成步驟、算費用、配錯誤訊息的純函式 |
| 2 | 還在不在跑與 Docker 退路 | 向 Docker 問這一輪的工人還在不在，兩個檔案都空時讀 Docker log |
| 3 | 路由、初始資料與接線 | 新路由、`seed/run-records/`、`seed-verify` 的涵蓋檢查、`app.ts` 接線 |

第 2 塊依賴第 1 塊的型別。第 3 塊依賴前兩塊。

## 4. Architecture

```mermaid
flowchart LR
  R[路由 record] --> C[合成 run-record.ts]
  C --> J[讀 .jsonl]
  C --> L[讀 .log]
  C --> A[docker-run-state.ts]
  A --> D[Docker ps inspect logs]
  R --> S[seed 版本]
```

| 元件 | 說明 |
|---|---|
| 路由 | 驗編號，source 是 seed 走 seed 版本，否則走真的 |
| 合成 | 讀檔、解行、配對、遮憑證、截斷、回結果 |
| Docker | 唯一碰 Docker 的地方，只下 `ps`、`inspect`、`logs` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/run-record.ts` | 新增 | 1 |
| `src/server/runs/run-record.ts` | 新增 | 1 |
| `src/server/runs/run-record.test.ts` | 新增 | 1 |
| `src/server/runs/run-logs.ts` | 小改：把 `scanRuns`、`NAME_RE`、`reasonOf` 加 `export`，內容不動 | 1 |
| `src/server/docker/run-state.ts` | 新增 | 2 |
| `src/server/docker/run-state.test.ts` | 新增 | 2 |
| `src/server/runs/run-record-seed.ts` | 新增 | 3 |
| `src/server/routes/run-record.ts` | 新增 | 3 |
| `src/server/routes/run-record.test.ts` | 新增 | 3 |
| `src/server/app.ts` | 改：註冊新路由 | 3 |
| `seed/run-records/` | 新增 | 3 |
| `scripts/seed-verify.mjs` | 改：檢查四種情況都有 | 3 |
| `docs/tech-spec.md` | 改：目錄結構與資料模型各加一列 | 3 |

## 6. Components & Interfaces

### 6.1 型別與合成（Full Block）

型別 `RunRecordResult`：

| 狀態 | 欄位 |
|---|---|
| `ok` | `record: RunRecord` |
| `no-record` | `reason: string`（兩個檔案與 Docker 都沒東西時，寫明讀不到的原因） |
| `unreadable` | `reason: string`（讀不到 `.factory/runs/`） |

`RunRecord`：

| 欄位 | 型別 | 來源 |
|---|---|---|
| `station` | `Station` | 檔名的 skill，用 `stationOfSkill` |
| `started_at` | `string \| null` | 檔名，沿用 `run-logs.ts` 的 `startedAt` |
| `model` | `string \| null` | `init` 事件的 `model` |
| `outcome` | `"success" \| "failure" \| "other" \| null` | `result` 事件：`is_error` 或 `subtype` 不是 `success` 是 `failure`；沒有 `result` 事件是 `null` |
| `summary` | `string \| null` | `result.result`；沒有就 `null` |
| `total` | `{ cost_usd, duration_ms, tokens } \| null` | `result` 事件。沒有 `result` 事件整個是 `null`（需求 1.4） |
| `alive` | `"running" \| "gone" \| "unknown"` | 第 6.2 塊 |
| `source` | `"files" \| "docker"` | 兩個檔案都空才是 `docker` |
| `steps` | `RunStep[]` | 見下 |
| `docker_lines` | `LogLine[] \| null` | 只在 `source` 是 `docker` 時有 |

`RunStep`：一次模型呼叫一步，指令放在 `calls`。

| 欄位 | 型別 | 來源與規則 |
|---|---|---|
| `calls` | `RunCall[]` | 該步裡的 `tool_use`，依出現順序（需求 2.2） |
| `tokens` | `StepTokens \| null` | 對應的 `turn` 事件的 `usage`；找不到是 `null`（需求 2.6） |
| `cost_usd` | `number \| null` | 見下。永遠標「約」，用一個固定欄位 `cost_approx: true` 表達，不另外分欄 |

`StepTokens`：`input`、`output`、`cache_read`、`cache_creation`，缺的是 0，不是 `null`；這四個是 `usage` 裡同名的數字欄位。

`RunCall`：

| 欄位 | 來源 |
|---|---|
| `name` | `tool_use.name` |
| `input` | `tool_use.input`，轉成字串後遮憑證，再截斷，再拿掉 worktree 路徑 |
| `status` | `tool_result` 配對：`ok`、`failed`、`blocked`；沒有結果（還在跑）是 `pending` |
| `error` | `{ kind: "text", text } \| { kind: "not-saved" } \| null`。`ok` 與 `pending` 是 `null` |

**怎麼分步：** `.jsonl` 的事件順序是 `init`、若干 `tool_use`／`tool_result`、`turn`……。`stream-view.py` 在換 message id、出現 `user` 或 `result` 時才寫 `turn`，所以 `turn` 出現在它那一次呼叫的 `tool_use` 之後。合成時依序走一遍：把兩個 `turn` 之間的 `tool_use` 歸給後一個 `turn`；最後一批 `tool_use` 後面沒有 `turn`，那一步的 `tokens` 是 `null`。有 `partial` 時 `turn` 寫在 `message_delta`，同一個呼叫的 `tool_use` 都在它前面，規則一樣。

**費用攤法：** 單價比例固定一組（只用來算比例，不當帳單）：`input` 1、`output` 5、`cache_creation` 1.25、`cache_read` 0.1。每一步權重 = 各 token 數乘以上面的比例再加總；`cost_usd = total.cost_usd * 這一步的權重 / 全部有 `turn` 的步驟的權重和`。沒有 `turn` 的步驟是 `null`，不分到錢。整輪沒有 `total` 時全部是 `null`（需求 2.7）。浮點數不四捨五入，加總誤差在千分之一美分內（需求 2.5）。**這組比例是我的建議，不是模型的實際單價**，猜錯了只影響每步的分攤，不影響總額。

**錯誤訊息配對：** 依出現順序，把 `tool_result` 裡 `is_error` 為真的事件，與 `.log` 裡以 `  失敗：` 或 `  被擋：` 開頭的行一一對起來（`stream-view.py` 的寫法；兩者數量與順序一致）。不看時間（需求 3.3）。`.log` 空或沒有：全部 `not-saved`（3.4）。`.log` 失敗行較少：後面對不上的 `not-saved`（3.5）。`.log` 的訊息已經是遮過、合併空白、截到 2000 字的結果，這裡再遮一次也無害。

**讀檔：**

| 項目 | 規則 |
|---|---|
| 檔案大小 | 沿用 `RUN_LOG_MAX_BYTES`（1 MiB）。`.jsonl` 超過就讀尾端，並丟掉第一行不完整的 |
| 寫到一半 | 最後一行解不開就略過（需求 4.5）。中間壞行也略過 |
| 符號連結 | 沿用 `defaultReadTail` 的 `O_NOFOLLOW` |
| 兩個檔案 | 一次請求最多各讀一個（需求 7.5） |

**遮憑證與截斷順序（需求 5）：** 對每個字串：去 ANSI → `maskSecrets`（`docker/mask.ts`，跟 `.log` 同一套）→ 拿掉 worktree 路徑 → 截斷。`input` 截 300 字元（跟 `INPUT_MAX_CHARS` 同），`summary` 截 4000，錯誤訊息截 2000。回傳資料不帶 `.jsonl` 的原始行與任何沒列在上面表裡的欄位（5.4）。

**worktree 路徑：** 把字串裡 `.../.worktrees/<名稱>/` 與 `.../.factory/.../worktrees/<名稱>/` 這種前綴換成空字串，只留相對路徑。樣式用寫死的一條 regex，不接受使用者輸入。

### 6.2 還在不在跑與 Docker 退路（Full Block，碰 Docker）

`src/server/docker/run-state.ts` 匯出兩個函式，都接 `DockerRun`，沿用 `docker.ts` 的 `defaultDockerRun`、逾時與輸出上限、`runErrorReason`、`failedReason`、`readLog`；因此要在 `docker.ts` 把 `runErrorReason`、`failedReason`、`ID_RE` 加 `export`。

| 函式 | 做什麼 |
|---|---|
| `findRunContainer(task, skill, startedAt, run)` | `ps -a --filter label=fac.task=<n>`，再 `inspect`；挑 `fac.skill` 相符、`StartedAt` 不早於這一輪開始時間減 60 秒、而且最早的那一個。回 `{ status: "found", id, running }`、`{ status: "absent" }` 或 `{ status: "unreadable", reason }` |
| `dockerLogOf(id, run)` | 直接用 `readLog`，回最後 200 行 |

規則：

| 情況 | `alive` |
|---|---|
| 找到而且 `State.Status` 是 `running`、`restarting`、`paused` 或 `created` | `running` |
| 找到但已結束，或沒有符合的容器 | `gone` |
| `ps` 或 `inspect` 失敗（連不上、逾時、太大） | `unknown`（需求 4.4），不當成 `gone` |

這裡不用 `mapState`：它把正常結束的容器當成「不列」，這一塊只要問「還在不在」。

**一次請求的 Docker 查詢（需求 7.5）：** 一組 `ps` + `inspect`；只有兩個檔案都空時才多一次 `logs`。容器 id 只用 Docker 回的值並過 `ID_RE`。下的子指令只有 `ps`、`inspect`、`logs`（需求 7.3），寫死在這個檔案與 `docker.ts`，沒有函式收子指令當參數。

**一輪跟容器怎麼對：** `.jsonl` 檔名只有時間、skill、任務；容器沒有存檔名。所以用 skill 加時間對。同一筆任務同一站同時有兩個容器時，挑最早啟動且不早於這一輪的那一個。猜錯的影響只在 `alive` 與 Docker 退路的那一段，列進第 11 節。

### 6.3 路由、初始資料與接線（Summary Only）

新路由 `GET /api/tasks/:number/runs/:n/record`：驗編號（跟現有兩條路由同一組 `DIGITS` 檢查）、`Cache-Control: no-store`、沒這一輪回 404「沒有這一輪」（需求 1.5）。任務沒有任何存下來的輪時，`/runs` 本來就回空清單，這一條不受影響（需求 7.4）。source 是 `seed` 時走 `run-record-seed.ts`，從 `seed/run-records/<stem>.jsonl`、`.log`、`docker.json` 讀同樣形狀，**不呼叫 Docker**（需求 6.3）；`docker.json` 內放事先寫好的 `alive` 與退路用的行。初始資料四種：成功、有失敗與被擋、正在跑、`.log` 是空；加一種兩個檔案都空的 Docker 退路，順便給 3.6 用。輪的清單沿用 `seed/run-logs/index.json` 的鍵與順序，不改它；`seed-verify.mjs` 加一段檢查這幾種都有，並檢查沒有真實的憑證或路徑樣式。**測試不寫死筆數**，從 `seed/run-records/` 列出來比。

## 7. Data Models

見 6.1。型別放 `src/shared/run-record.ts`，server 與日後的畫面共用。不存任何狀態。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 畫面
  participant R as 路由
  participant C as 合成
  participant F as 檔案
  participant D as Docker
  U->>R: GET record
  R->>C: task, n
  C->>F: 列目錄，讀 jsonl 與 log
  C->>D: ps 與 inspect
  D-->>C: 還在不在
  C-->>R: RunRecord
  R-->>U: JSON
```

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| record 路由 | 日後畫面打開一輪時一次，不輪詢（#1748 自己決定要不要輪詢正在跑的那一輪；這一筆不替它定） | 列一次目錄（走 `listDirCached`）、讀兩個檔各最多 1 MiB、一組 `ps`+`inspect`；沒內容時多一次 `logs` |
| 每一次的成本 | | 與現有 `/runs/:n/log` 同級，多了 Docker 兩個指令 |

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `run-record.test.ts` | 分步、同一步多指令放同組、費用攤法加總、沒有 `turn` 與沒有總額的 `null`、錯誤訊息配對（多、少、`.log` 空）、寫到一半的最後一行、遮憑證在截斷之前、worktree 路徑被拿掉、回傳沒有原始行 |
| `run-state.test.ts` | 用注入的假 `DockerRun`：在跑、不在、讀不到是 `unknown`、只下 `ps`／`inspect`／`logs`；兩個檔案都有內容時不下 `logs` |
| 路由測試 | 編號不合法、沒有這一輪回 404、seed 模式不呼叫 Docker（假的 `DockerRun` 被叫就紅）、現有兩條路由的回應跟以前逐字相同（拿既有測試的資料） |
| **請求預算測試** | 一次請求：`.jsonl` 與 `.log` 各最多開一次，Docker 查詢最多一組；超過就紅（需求 7.5）。跑在 `npm test` 裡 |
| 唯讀 | 測試掃 `run-record.ts` 與 `run-state.ts`，不含寫檔、刪檔或 `docker` 其他子指令 |

`npm run check:fs-reads` 要綠：讀檔走 `fs-cache` 或沿用 `defaultReadTail` 的同一種方式，新檔案不直接 `readFileSync`。

## 10. Integration & Migration Notes

只新增，不改現有行為。上線順序是第 1 塊、第 2 塊、第 3 塊。第 3 塊合併前路由不存在，所以畫面（#1748）要等第 3 塊。不需要遷移。

## 11. Open Questions / Risks

| 風險 | 影響 | 猜錯了要改哪裡 |
|---|---|---|
| 一輪跟容器用 skill 加時間對 | 同站同任務同時有兩個容器，可能挑錯，`alive` 與 Docker 退路的那一輪不準 | `run-state.ts` 的挑選規則 |
| 單價比例是建議值，不是真單價 | 每步費用的分配不準，總額不受影響；畫面上標「約」 | `run-record.ts` 的一組常數 |
| `.log` 的失敗行辨認依賴 `stream-view.py` 的前綴 `  失敗：`、`  被擋：` | 那支改了寫法，錯誤訊息全部變 `not-saved`，不會報錯 | 前綴常數；測試用 `.log` 範例釘住它 |
| `.jsonl` 超過 1 MiB 只讀尾端 | 很長的一輪看不到前面的步驟 | 沿用現有上限；要放大是另一筆任務 |

沒有需要廠主先答的題目。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3、1.4 | 6.1 `RunRecord` 欄位與「怎麼分步」 |
| 1.5 | 6.3 路由 404 |
| 2.1、2.2、2.6 | 6.1「怎麼分步」、`RunStep.tokens` |
| 2.3、2.4、2.5、2.7 | 6.1「費用攤法」、`cost_approx` |
| 3.1、3.2、3.3、3.4、3.5 | 6.1 `RunCall.status`、`error`、「錯誤訊息配對」 |
| 3.6、3.7 | 6.1 `source`、`no-record`；6.2 `dockerLogOf` |
| 4.1、4.2、4.5 | 6.1「讀檔」 |
| 4.3、4.4 | 6.2 `findRunContainer` 與 `alive` 規則 |
| 5.1、5.2、5.3、5.4 | 6.1「遮憑證與截斷順序」「worktree 路徑」 |
| 6.1、6.2、6.3 | 6.3 seed 版本、`seed/run-records/` |
| 7.1 | 5 檔案表（現有檔案只加 `export`）；9 路由測試 |
| 7.2、7.3 | 6.2 子指令寫死；9 唯讀測試 |
| 7.4 | 6.3 |
| 7.5 | 6.2 查詢數；9 請求預算測試 |

塊對不到驗收條件：無。
