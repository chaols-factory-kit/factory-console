# 技術設計 — load-open-first

## 1. Overview

打開控制台時，`/api/load` 的第一步 `tasks` 要約 25 秒。原因是 `state=all` 的任務清單拿不到總頁數，一頁一頁讀 24 頁。「每筆任務走過的路」又等它讀完才開始。

這一筆做三件事：

1. 快取那一層（`cached.ts`）記住上一次的任務清單。之後的 `listTasks` 只讀開著的與 `since=` 有變動的，合併回手上的清單。
2. 開著的任務一讀回來，`/api/load` 就開始讀它們的「每筆任務走過的路」。
3. 查 PR 與 CI 狀態慢的原因，結果寫進 PR 內文。原因相同才改。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 增量讀任務清單，與完整讀法結果相同 | 把任務清單存磁碟（重啟後第一次照舊全讀） |
| 刪掉、轉走的任務 30 分鐘內拿掉，單筆讀到時立刻拿掉 | 「讀合併佇列與組任務」那約 5 秒（#2400） |
| 開著的任務先讀走過的路 | 改讀取畫面的步驟與文字 |
| 一個請求數上限測試 | 改 `/api/poll` 的讀法 |
| 查 PR 與 CI 的原因 | 原因不同時修它（另開一筆） |

## 3. Boundary Commitments

| 塊 | 內容 |
|---|---|
| 塊 1：增量任務清單 | `github.ts` 加讀 `since=` 的方法；`cached.ts` 記清單、合併、30 分鐘完整對照、單筆找不到就拿掉；請求數上限測試 |
| 塊 2：開著的先讀走過的路 | `listTasks` 加「開著的讀回來」的回呼；`load.ts` 與 `read.ts` 用它提早開始讀 |
| 塊 3：PR 與 CI 狀態 | 量測、寫進 PR 內文；原因相同才改 `listPulls` 的分頁 |

順序：塊 1 → 塊 2（塊 2 用塊 1 加的回呼介面，要等它）。塊 3 與塊 1 都碰 `github.ts`，但只是加不同的東西，見第 10 節。塊 3 不等別塊。

## 4. Architecture

```mermaid
flowchart LR
  load[load.ts] --> cached[cached.ts]
  cached --> gh[github.ts]
  cached --> map[(手上的任務清單)]
  gh --> api[GitHub issues]
```

| 層 | 做什麼 |
|---|---|
| `load.ts` | 呼叫 `listTasks`，拿到開著的就開始讀走過的路 |
| `cached.ts` | 手上有清單就走增量，否則或超過 30 分鐘就走完整 |
| `github.ts` | 原本的完整讀、只讀開著的，加上讀 `since=` |

不碰憑證與前端。全是 server 端既有的 GitHub 讀取。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/source/types.ts` | `ReadSource.listTasks` 加選用的 `onOpen` 回呼；加 `listTasksSince` |
| `src/server/source/github.ts` | 加 `listTasksSince`（`state=all`、`since=`）；塊 3 若原因相同才改 `listPulls` |
| `src/server/source/cached.ts` | 手上的清單、增量合併、30 分鐘完整、`getTask` 找不到就拿掉 |
| `src/server/source/seed.ts` | 預覽用的讀取來源跟著加 `listTasksSince`（回空）與接受 `onOpen` |
| `src/server/poll/overlay.ts` | 包一層的 reader 要把 `onOpen` 與 `listTasksSince` 傳下去 |
| `src/server/routes/load.ts` | 用 `onOpen` 提早開始讀走過的路 |
| `src/server/routes/read.ts` | `readTimelines` 接受已開始讀的那幾筆 |
| `src/server/source/cached.test.ts` | 增量、完整、拿掉的測試 |
| `src/server/source/github.test.ts` | 請求數上限測試（夾具 1000 筆以上已關、`Link` 無 `rel="last"`） |
| `src/server/routes/load.test.ts` | 開著的先讀、事件順序不變 |

## 6. Components & Interfaces

### 6.1 增量任務清單（Full Block）

`github.listTasksSince(since: string): Promise<IssueRef[]>`：`GET issues`，`state=all`、`since=<ISO>`，排掉 PR，用既有的 `getPagedConcurrent`。

`cached.listTasks(onOpen?)` 的流程：

| 條件 | 做什麼 |
|---|---|
| 手上沒有清單，或距離上一次完整超過 30 分鐘 | `inner.listTasks()` 整份讀，**取代**手上的清單，記下完整的時間。拿不在新清單裡的任務就是被拿掉了 |
| 否則 | 記下開始時間 `t0`，同時發 `inner.listOpenTasks()` 與 `inner.listTasksSince(上次的開始時間減 60 秒)`。開著的先到就呼叫 `onOpen`。兩邊合併進手上的清單，同一筆後者蓋前者，已關而沒有變動的沿用 |
| 補讀任何一邊失敗 | 丟例外，原因照原文；手上的清單與「上次的開始時間」都不動 |

| 規則 | 說明 |
|---|---|
| 順序 | 回傳依任務編號由大到小排。完整讀法 GitHub 預設依建立時間新到舊，任務與 PR 共用編號，所以兩者相同 |
| 減 60 秒 | 時鐘有誤差，多讀一點只多回幾筆，結果一樣 |
| `states`、`updatedAt`、timelines、relations | 沿用現在 `listTasks` 的處理：用合併後的清單重建 `states`；開著的丟掉走過的路與關係的快取 |
| 開始時間 | 用 `t0`（讀之前），不用讀完的時間，否則讀的這段時間內的變動會漏 |

`cached.getTask(n)` 得到 `deleted` 或 `moved` 時，同時把 n 從手上的清單拿掉（現在只拿掉 `states`）。

欄位來源（4.4）：這一塊沒有畫面。

### 6.2 開著的先讀走過的路（Summary Only）

`listTasks(onOpen?: (open: IssueRef[]) => void)`。增量路徑開著的讀回來就呼叫；完整路徑整份讀完才呼叫一次（沒有加速，也不變慢）。`load.ts` 在回呼裡對開著的每一筆開始讀走過的路，存成一個「編號 → Promise」；`tasks` 那一步完成後送 `run timeline`，`readTimelines` 對已經在讀的直接接它的結果，其餘的才新讀。進度數字照舊從 0 數到 `issues.length`。事件順序、文字不變。

提早開始的那幾筆在 `timeline` 步驟開始前就可能失敗：先接一個空的 `catch`（同現在 `relationsP` 的做法），真正的失敗仍在 `timeline` 步驟照原文送 `fail`。

### 6.3 PR 與 CI 狀態（Summary Only）

先量：`listPulls` 現在用 `getPaged` 一頁一頁讀，再對每一個 PR 讀細節（CI 狀態）。工人碰不到正式環境，所以用夾具量：數修前各讀了幾次請求、哪一類請求最多，判斷慢在分頁還是細節。「花多久」寫夾具的次數乘上 2026-12-22 在正式環境量到的約 1 秒一頁（廠主對話裡的數字），不自己去量正式環境。原因是分頁（取不到總頁數）才改成同一套讀法；是細節就寫進 PR 內文並另開任務。

## 7. Data Models

| 東西 | 內容 |
|---|---|
| 手上的任務清單 | `Map<number, IssueRef>`，只在記憶體 |
| `lastFullAt` | 上一次完整讀的時間 |
| `lastReadStart` | 上一次成功補讀的開始時間 |

不存磁碟，不進 `snapshot`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant L as load.ts
  participant C as cached.ts
  participant G as GitHub
  L->>C: listTasks(onOpen)
  C->>G: 開著的
  C->>G: since 有變動的
  G-->>C: 開著的
  C-->>L: onOpen
  L->>G: 開著的走過的路
  G-->>C: 有變動的
  C-->>L: 合併後的清單
```

| 路徑 | 多久一次 | 一次做多少 |
|---|---|---|
| `/api/load` 的增量讀 | 每次打開控制台一次 | 2 個請求（開著的一頁、`since=` 一頁），各自超過 100 筆才多頁 |
| 完整讀 | 重啟後第一次，之後每 30 分鐘最多一次（要有人打開才會觸發） | 約 24 個請求，一頁一頁 |
| 其他呼叫 `listTasks` 的路由（`read.ts`） | 看各自的使用 | 同上，自動變快 |

`/api/poll` 走 `listOpenTasks`，不經過這裡，次數不變。

## 9. Testing Strategy

| 測試 | 檢查 |
|---|---|
| 請求預算（`github.test.ts`） | 夾具 1000 筆以上已關任務、`Link` 沒有 `rel="last"`。先完整讀一次，再讀一次：第二次向 issues 清單的請求不超過 3，超過就紅並印出實際與上限。跑在 `npm test`，CI 擋得到 |
| 兩種讀法結果相同 | 同一份夾具，增量與完整得到同樣的任務、同樣的順序 |
| 開著變已關、已關變開著 | 合併後顯示新的狀態 |
| 30 分鐘 | 假時鐘過 30 分鐘，下一次走完整，拿掉不在的 |
| 單筆找不到、轉走 | 立刻從清單拿掉 |
| 補讀失敗 | 丟例外、原文原因，手上的清單不變 |
| `load.test.ts` | 開著的在已關讀完之前就開始讀走過的路；事件順序與文字不變；走過的路失敗照原文 |

## 10. Integration & Migration Notes

先塊 1 再塊 2。塊 1 合併後 `cached.listTasks` 已經快，塊 2 再把開著的往前提。沒有資料遷移。

### 跟別的規格重疊

`push-spec.sh` 若印出重疊，在這裡每個編號一列。目前沒有寫。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `since=` 的語意 | GitHub 的 `since` 依 `updated_at`；改標籤、留言都會更新它。假設關閉與重開也會。測試用夾具驗，正式環境第一次上線要看 PR 的量測 |
| 漏掉的變動 | 理論上有，被 30 分鐘完整對照與「減 60 秒」蓋住 |
| PR 與 CI 原因未知 | 塊 3 先量；原因不同就只寫進 PR 內文 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| R1.1–1.3、1.8 | 6.1 增量任務清單 |
| R1.4、1.5 | 6.1 完整路徑 |
| R1.6 | 6.1 `getTask` 拿掉 |
| R1.7 | 6.1 補讀失敗 |
| R2.1–2.4 | 6.2 開著的先讀走過的路 |
| R3.1–3.3 | 6.3 PR 與 CI 狀態 |
| R4.1–4.4 | 第 9 節請求預算測試（塊 1） |
