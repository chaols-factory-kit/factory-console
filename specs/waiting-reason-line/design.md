# 技術設計 — waiting-reason-line

## 1. Overview

派工每一輪把每一筆任務為什麼往下走或沒往下走，寫進 `.factory/dispatch-waiting.json`。控制台新讀這個檔案。伺服器端在組每一筆任務時，拿檔案裡那一筆跟任務現在的狀態標籤對，對得上才算數，算出一個小欄位 `waiting_note` 放在任務上。前後端共用的 `taskHandling` 看到它就可能改判親自決定；共用的一個純函式 `waitingLine` 把它變成第三行的字。四個畫面都吃同一個函式，不各自判。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 讀派工的等待檔；自動的卡片在四種情境寫第三行；工人失敗、PR 不見了、停手三種改判親自決定並寫要做什麼；四處畫面、筆數、清單分段、分頁標題、通知同一個判斷；預覽有資料可看；名詞表同步 |
| Non-Goals | 改派工寫檔的方式與代號（共用零件，走外迴圈）；規格關卡、整座工廠停著、準備退回、沒標自動、已標「合併中」的第三行；控制台自己推論派工為什麼停；狀態欄位（`StatusCard`）的第三行 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 讀等待檔並算 `waiting_note` | 伺服器讀檔、比對標籤、截長、放進任務 |
| 2 | 分法與四處顯示 | `taskHandling` 認它；`waitingLine` 給字；四個畫面寫第三行 |
| 3 | 預覽資料 | 初始資料多一份等待檔與幾筆任務，涵蓋每一種代號與極端長度 |
| 4 | 名詞表 | `CONTEXT.md` 補第三行與分法的字 |

順序：1 → 3 → 2（2 要錄畫面，要的初始資料在 3）。4 獨立。

## 4. Architecture

```mermaid
flowchart LR
  A[dispatch-waiting.json] --> B[waiting.ts 讀檔與比對]
  B --> C[Task.waiting_note]
  C --> D[taskHandling]
  C --> E[waitingLine]
  D --> F[待決定卡與頁]
  D --> G[分頁標題數字]
  D --> H[通知]
  E --> I[產線圖卡片]
  E --> J[待決定清單]
  E --> K[決定頁]
  E --> L[手機]
```

| 圖上 | 意思 |
|---|---|
| 讀檔與比對 | 只在伺服器做。標籤比對與截長都在這裡，前端不再判新舊 |
| `taskHandling` | 前後端共用的純函式，已經是筆數、分段、標題、通知的唯一來源 |
| `waitingLine` | 新的共用純函式，代號對字的表只放這一處，四個畫面不各抄 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/server/local/dispatch-waiting.ts` | 新增。`readDispatchWaiting`、`dispatchWaitingPath` | 1 |
| `src/server/routes/read.ts` | 改。`LineContext` 加 `waitingRecords`；`toTask` 填 `waiting_note` | 1 |
| `src/server/main.ts` | 改。`createLineContext` 接上 `waitingRecords` | 1 |
| `src/shared/model.ts` | 改。`Task` 加 `waiting_note?`，新增型別 `WaitingNote` | 1 |
| `src/shared/handling.ts` | 改。`taskHandling` 認 `waiting_note` | 2 |
| `src/shared/waitingLine.ts` | 新增。`waitingLine(task, handling)` | 2 |
| `src/web/state/AutoMark.tsx` | 改。`noteText` 與 `HandlingNote` 用 `waitingLine` | 2 |
| `src/web/map/MapCard.tsx` | 改。標題那一行下面加第三行 | 2 |
| `src/web/styles.css` | 改。第三行小字、淡色、單行截斷 | 2 |
| `seed/dispatch-waiting.json` | 新增。每一種代號各一筆 | 3 |
| `seed/issues.json` | 改。加對應的任務 | 3 |
| `scripts/seed-verify.mjs` | 改。檢查等待檔涵蓋每一種代號 | 3 |
| `CONTEXT.md` | 改。「這個產品」補一列 | 4 |

待決定清單（`WaitingList.tsx`）、手機（`MobileHome.tsx`）、決定頁（`decide/Header.tsx`）本來就呼叫 `TaskHandlingNote`，字由 `noteText` 給，不用改自己的檔。

## 6. Components & Interfaces

### 6.1 讀等待檔並算 `waiting_note`（Full Block）

碰檔案內容與標籤比對（誰算數），所以寫到介面。

| 項 | 內容 |
|---|---|
| 檔案格式 | `{ at, halt, tasks: [{ number, label, code, human, reason, at }] }`，派工整份覆寫。`label` 可為 `null` |
| 函式 | `readDispatchWaiting(path)` 回 `Record<number, WaitingRecord>`；檔案不存在、讀不出來、形狀不對一律回空 `{}`，不丟例外（R1.6） |
| 路徑 | `dispatchWaitingPath({ source, local_path, seedDir })`：seed 模式是 `seed/dispatch-waiting.json`，其他是 `<local_path>/.factory/dispatch-waiting.json` |
| 讀法 | `readJsonCached`（過 `fs-cache`，`check:fs-reads` 擋直接讀檔） |
| 型別 | `WaitingNote = { code: string; human: boolean; reason: string }` |

`toTask` 的規則：

| 步驟 | 做什麼 |
|---|---|
| 1 | 任務關掉，不填 |
| 2 | 取 `line.waitingRecords()[issue.number]`；沒有，不填（R1.6） |
| 3 | 比標籤：檔案的 `label` 要等於任務現在唯一的狀態標籤；任務沒有狀態標籤時，`label` 要是 `null`。不等，不填（R1.5、R2.5） |
| 4 | 欄位型別不對（`code` 不是字串、`human` 不是布林）一律不填 |
| 5 | `reason` 取第一行、去頭尾空白，超過 80 字截斷補「…」。它是資料，只當字串，不 eval、不當 HTML（R2.7） |

欄位來源（4.4）：

| 畫面欄位 | 從哪來 |
|---|---|
| 第三行的字（自動四種） | `Task.waiting_note.code` 加 `Task.status_labels`，經 `waitingLine` 對表，不用 `reason` |
| 第三行的字（工人失敗、PR 不見了） | 同上，固定字 |
| 第三行的字（停手） | `Task.waiting_note.reason`，新增，由 `toTask` 填 |
| 親自決定的判斷 | `Task.waiting_note.human`、`code`，新增 |
| 任務是否已標「合併中」 | 既有的 `isMerging(task)`（`MapCard.tsx` 用的那一個） |

### 6.2 分法與四處顯示（Full Block）

`taskHandling` 的新規則，放在 `dispatch_stopped` 那一條之後、看 `waiting_items` 之前：

| 條件 | 回 |
|---|---|
| `waiting_note.human === true` | `owner`（R2.4） |
| `code === "worker-failed"`（任何標籤） | `owner`（R2.1） |
| 標籤含 `fac-evidence` 且 `code` 是 `pr-missing` 或 `held` | `owner`（R2.2、R2.3） |
| 其他 | 不動，照原本的判斷（含 `waiting_note` 不存在） |

`waitingLine(task, handling)` 回 `string | null`，唯一的對表處：

| 條件 | 字 |
|---|---|
| 任務已標「合併中」，或沒有 `waiting_note` | `null`（R1.2、R1.6） |
| `handling` 是 `owner` 且 `worker-failed` | 工人失敗，看留言 |
| `handling` 是 `owner`、標籤 `fac-evidence`、`pr-missing` | PR 不見了，看要重做還是關掉 |
| `handling` 是 `owner`、標籤 `fac-evidence`、`held` | `reason`；`reason` 空的回 `null` |
| `handling` 是 `auto`、`fac-review-flagged`、`slots-full` | 工人忙線 |
| `handling` 是 `auto`、`fac-evidence`、`ci-running` | CI 進行中 |
| `handling` 是 `auto`、`fac-evidence`、`mergeable-pending` | GitHub 檢查衝突中 |
| `handling` 是 `auto`、`fac-evidence`、`merged` 或 `main-checkout-busy` | 準備上線 |
| 其他（含代號不在表、`parked`） | `null`（R1.2） |

四個畫面：

| 畫面 | 怎麼接 |
|---|---|
| 待決定清單、決定頁、手機 | 都經 `TaskHandlingNote`。`noteText` 加一個欄位 `reason`（`waitingLine` 的結果）。`HandlingNote` 的文字：owner 時 `what` 優先用 `reason`（有才用）；auto 時 `reason` 有就寫它，沒有才寫「停在<關卡>，等派工」（R1.3、R1.6） |
| 產線圖卡片 | `MapCard` 在標題那一行（`mc-head` 與標題之間不動）下面加一行 `data-waiting-line`，有 `waitingLine` 才畫。不影響原有的「自動」標記，也不擠掉「合併中」（R1.7） |
| 單行截斷 | 第三行 CSS 單行、`overflow: hidden`、`text-overflow: ellipsis`、`min-width: 0`；完整字放 `title`（R1.7） |
| 同一句字 | 四處都從 `waitingLine` 拿，沒有任何一處自己寫字（R1.4） |

筆數、清單分段、分頁標題數字、通知：它們現在呼叫 `taskHandling`（`standing/cells.ts`、`notify/useGateWatch.ts`、`gate-notify.ts`、`server/notify/derive.ts`、`TaskPage.tsx`、`PipelineMap.tsx`），不用改。第 9 節各排一條測試確認（R2.6）。

### 6.3 預覽資料（Summary Only）

`seed/dispatch-waiting.json` 照派工寫檔的形狀，每一個代號（`slots-full`、`ci-running`、`mergeable-pending`、`merged`、`main-checkout-busy`、`worker-failed`、`pr-missing`、`held`）各一筆，另加一筆理由超過 80 字的 `held`、一筆 `label` 跟任務現在標籤對不上的、一筆代號不在表上的、一筆 `human: true` 的、一筆已標「合併中」的。`seed/issues.json` 補對應的任務；已有可用的任務就沿用，不重複新增。`scripts/seed-verify.mjs` 檢查上列每一種都有。

### 6.4 名詞表（Summary Only）

`CONTEXT.md`「這個產品」那一節補一列：第三行，與「自動的卡片才有；要動手的拿掉自動」。

## 7. Data Models

```
Task.waiting_note?: { code: string; human: boolean; reason: string }
```

沒有就不填。舊資料沒有它，當作沒有理由，照舊。精簡版（slim）的任務保留它，因為它很小，前端分法要靠它。

## 8. System Flows

一筆請求：`toTask` 組任務 → `line.waitingRecords()` → 比標籤 → 填欄位。沒有新的 GitHub 請求。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 跟任務清單組裝同一個頻率（輪詢），每一筆開著的任務每一次組裝一次 |
| 一次做多少事 | 一個 `fs-cache` 的檔案讀取（檔案沒變就吃快取），之後在記憶體裡查一個編號 |

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `readDispatchWaiting` 單元 | 檔案不存在、壞掉、形狀不對回空；正常檔回對的鍵（R1.6） |
| `toTask` 的 `waiting_note` 單元 | 標籤對得上才有；對不上沒有；任務沒標籤而 `label` 是 `null` 有；`reason` 截 80 字；欄位型別不對沒有（R1.5、R2.5、R2.7） |
| `taskHandling` 單元 | `worker-failed` 任何標籤、`fac-evidence` 加 `pr-missing` 或 `held`、`human: true` 回 owner；其他代號與沒有 `waiting_note` 照舊 |
| `waitingLine` 單元 | 第 6.2 表每一列各一條，含「合併中」回 `null`、代號不在表回 `null`（R1.1、R1.2、R2.1–2.3） |
| 四處同一句 | 同一筆任務餵給卡、清單、決定頁、手機，第三行字相同；有第三行時不含「停在…，等派工」（R1.3、R1.4） |
| 單行截斷 | 很長的 `held` 理由，第三行單行、有 `title`，標題旁的標記還在（R1.7） |
| 五處一致 | 同一筆任務餵給筆數、清單分段、分頁標題數字、通知，都算親自決定（R2.6） |
| 資料當字串 | `reason` 含 `<script>` 與像指令的字，畫面只有文字節點（R2.7） |
| 請求預算 | `toTask` 組一批任務，數 GitHub 請求次數與檔案讀取次數：請求跟沒有這個功能時一樣，等待檔最多多一次讀取（上限寫死） |
| `seed:verify` | 初始資料涵蓋每一種代號（6.3） |
| 名詞表 | `CONTEXT.md` 含第三行那一列 |

## 10. Integration & Migration Notes

順序：1 先合併（欄位選填，CI 不受影響），3 其次，2 最後，4 隨時。沒有資料搬移。這一筆等 #1465 合併之後開工，#1465 已在預設分支上（`73b4d4d`）。

## 11. Open Questions / Risks

| | |
|---|---|
| 代號是共用零件（`dispatch.py` 的 `WAIT_CODES`）的字，派工改代號，控制台就認不得 | 認不得時第三行不出現、照舊寫「停在<關卡>，等派工」，分法照原本，不會誤判。改代號要走外迴圈同步 |
| 停手的第三行用 `reason`，派工自己的註解說「控制台讀代號，不讀理由那一句」，print 的字之後可能改 | 範圍是廠主定的（「兩次比對不一致，要你看差異圖」）。理由空的就不寫第三行，分法仍是親自決定 |
| 等待檔整份覆寫，派工停著時檔案會舊 | 靠標籤比對擋掉大部分舊資料；同標籤下的舊理由無法分辨，接受 |
| 設定 `human: true` 但代號不在 R2 列的幾種 | 只改分法，第三行不出現，分頁數字與清單仍正確 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1430 update-log | 不是，只是改同一個檔案 `src/server/routes/read.ts`。它加的是 `GET /api/update-log` 路由，這一份加的是 `LineContext.waitingRecords` 與 `toTask` 的 `waiting_note` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| 1.1 | 6.2 `waitingLine` 表（自動四列） |
| 1.2 | 6.2 `waitingLine` 表最後一列與第一列 |
| 1.3 | 6.2 四個畫面 `HandlingNote` |
| 1.4 | 6.2 四個畫面「同一句字」 |
| 1.5 | 6.1 規則 3 |
| 1.6 | 6.1 規則 2、函式；6.2 `HandlingNote` |
| 1.7 | 6.2 單行截斷 |
| 2.1 | 6.2 `taskHandling`、`waitingLine` |
| 2.2 | 6.2 `taskHandling`、`waitingLine` |
| 2.3 | 6.2 `taskHandling`、`waitingLine`；6.1 規則 5 |
| 2.4 | 6.2 `taskHandling` 第一列 |
| 2.5 | 6.1 規則 3 |
| 2.6 | 6.2 筆數、分段、標題、通知 |
| 2.7 | 6.1 規則 5 |
