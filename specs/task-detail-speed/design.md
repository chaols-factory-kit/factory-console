# 技術設計 — task-detail-speed

## 1. Overview

`/api/tasks/:number`（`src/server/routes/read.ts`）每次都讀全部任務、全部 PR、全部規格，再讀這一筆的時間軸與合併佇列。正式環境量到 57 到 75 秒。

這一筆不改回傳的欄位與值，只改讀法：

1. 讀這一筆用 `getTask`，不讀 `listTasks`。
2. 規格檔內容的讀取（`listSpecFiles`、`listSpecFilesLight`）從一個等一個改成同時發、有上限。
3. 暖的時候沿用快取層已有的暫存（已合併或已關的 PR、已關任務的時間軸、規格檔樹）。
4. 加請求預算與固定延遲的測試。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 讀單筆不讀全部任務 | 進度條、讀取畫面（#1872） |
| 規格檔內容同時讀，有上限，順序不變 | 其他慢頁（#1874） |
| 請求預算與段數測試 | 開著的 PR 細節進暫存（會讓畫面落後 GitHub，不變量 4） |
| 查清楚每一段的請求數與等待方式（第 8 節） | 改 `/api/tasks`、`loadTask`、`/api/tasks/:number/queue`、`/pull-detail` 的讀法 |
| | 把時間軸分頁改成同時發（見第 11 節） |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| A. 規格檔同時讀 | `github.ts` 的 `listSpecFiles`、`listSpecFilesLight`、`overlaySpecBranches` 讀內容改成同時發、有上限 | 無 |
| B. 單筆任務讀法 | `read.ts` 的 `/api/tasks/:number` 改用 `getTask` | 無 |
| C. 速度與請求預算測試 | 兩個測試：路由的請求預算、`github.ts` 的固定延遲 | A、B |

三塊的檔案互不重疊（見第 5 節）。C 要驗 A 與 B 的結果，所以排在最後。

## 4. Architecture

```mermaid
flowchart LR
  R["/api/tasks/:number"] --> GT["getTask"]
  R --> LP["listPulls"]
  R --> LS["listSpecFiles"]
  R --> TL["getTimeline"]
  R --> MQ["getMergeQueue"]
  LS --> GH["github.ts 規格讀取"]
  LP --> CA["cached.ts 暫存"]
```

| 元素 | 說明 |
|---|---|
| `getTask` | `ReadSource` 已有的介面，輪詢在用。404、410 與編號是 PR 回 `deleted`，轉址回 `moved` |
| `listPulls`、`listSpecFiles`、`getTimeline` | 介面不變。快取層（`cached.ts`）已經暫存它們，這一筆不改快取層 |
| 規格檔同時讀 | 只改 `github.ts` 裡讀內容那一段。限流用 `limited`（同時在飛上限 `MAX_RELATION_INFLIGHT`，目前 50）|

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/source/github.ts` | 改：規格檔內容同時讀 | A |
| `src/server/source/github.test.ts` | 改：固定延遲、順序、失敗、請求數的測試 | A |
| `src/server/routes/read.ts` | 改：`/api/tasks/:number` 用 `getTask` | B |
| `src/server/routes/read.test.ts` | 改：既有的請求計數斷言換成新的預算 | B |
| `src/server/routes/task-detail-budget.test.ts` | 新增：路由的請求預算 | C |

## 6. Components & Interfaces

### 6.1 A. 規格檔同時讀（Full Block）

**介面不變：** `listSpecFiles(onProgress?)`、`listSpecFilesLight(known)` 的簽名與回傳型別都不動。

**行為：**

| 項目 | 規定 |
|---|---|
| 要讀的集合 | `listSpecFiles`：列出來的每個檔。`listSpecFilesLight`：sha 不在 `known` 裡的 blob。`overlaySpecBranches`：分支檔案樹裡 sha 不在 `known` 裡的 |
| 同時在飛 | 每個內容請求都走 `limited`，上限是 `MAX_RELATION_INFLIGHT` |
| 順序 | 輸出順序與輸入（列表）順序相同，跟一個一個讀的結果逐項相等。同時發、依序收 |
| 失敗 | 任何一個失敗，整個函式 reject，與現在一樣。不回一半 |
| 進度 | `listSpecFiles` 的 `onProgress` 先 `(0, 總數)`，每完成一個加一，最後 `(總數, 總數)`。完成順序不保證，計數是單調的 |
| 重複的 sha | 同一個 sha 在同一輪只讀一次（同一份內容的兩個路徑共用一個請求） |
| 空 | 沒有要讀的檔：不發請求，回空陣列 |

**邊界條件：**

- `listSpecTree` 列目錄仍是遞迴、一層等一層。目錄數是個位數，不是瓶頸，這一筆不改。
- `tree.truncated` 時 `listSpecFilesLight` 退回 `listSpecFiles`，行為不變，退回的那一條也用同時讀。
- `overlaySpecBranches` 裡逐分支的 `isMerged`、`tree` 讀取維持一個等一個。分支數是個位數，且有 `mergedMemo`。這一筆只改內容那一段。

欄位來源（4.4）：這一塊沒有畫面。

### 6.2 B. 單筆任務讀法（Full Block）

**介面不變：** `GET /api/tasks/:number`。

| 步驟 | 規定 |
|---|---|
| 1 | 同時發 `getTask(number)`、`listPulls()`、`listSpecFiles()` |
| 2 | `getTask` 回 `deleted` 或 `moved`：回 404「找不到」，與現在一樣 |
| 3 | `found`：用它的 `issue`，後面照舊 `readQueueInput(…, [issue], pulls)`、`getTimeline(number)`、`toTask` |
| 4 | 任何一步丟例外：回 502「讀取失敗：…」，與現在一樣 |

`getTask` 失敗而其他兩個還在飛時，整個請求回 502（`Promise.all` 的行為，與現在一樣）。

| `Task` 欄位 | 從哪來 |
|---|---|
| `number`、`title`、`body`、`state`、`closed_at` | `getTask` 回的 `IssueRef` |
| `status_labels`、`kind_labels`、`gate_labels`、`severity` | 同上的 `labels` |
| `line`、`place`、`decisions`、`label_events`、`dispatch_stopped` | 時間軸、PR、規格，與現在一樣 |
| `cached_at` | `line.cachedAt`，與現在一樣 |

**一致性：** `getTask` 讀的是同一個 GitHub issues 端點的單筆版本，欄位由同一個 `toIssueRef` 組。清單版與單筆版回的 `labels`、`body`、`state` 是同一份資料。測試鎖「同一筆任務兩種讀法組出的 `Task` 逐欄相等」。

**快取層的副作用：** `cached.ts` 的 `getTask` 會標記狀態、並在開著時清掉那一筆的時間軸與關係暫存。它比 `listTasks` 清得少（只清這一筆），而這一筆是剛好要讀的那一筆，行為正確。

**seed 來源：** `seed.ts` 與 `poll/overlay.ts` 已實作 `getTask`，沿用。預覽的 `?seed-cache`、`?seed-fail` 不受影響。

欄位來源（4.4）：這一塊沒有畫面。

### 6.3 C. 速度與請求預算測試（Summary Only）

兩個測試，都跑在 `npm test` 裡，也就是 `checks.json` 的 `commands.test`。

1. **路由預算**（`task-detail-budget.test.ts`）：用計數的假 `ReadSource` 打 `/api/tasks/:number`，數每一個介面被叫幾次。
2. **固定延遲**（`github.test.ts`）：用每個請求固定延遲的假 octokit，驗規格檔內容請求同時在飛，且總時間不隨檔案數增加。

數字見第 9 節。

## 7. Data Models

沒有新的型別或欄位。`ReadSource`、`Task`、`SpecFile` 都不變。

## 8. System Flows

一筆 `/api/tasks/:number` 現在與改後的請求，照段落列。「等待方式」是這一段內部的，不是段與段之間的。

| 段 | 改前的請求 | 改後 | 等待方式（改後） |
|---|---|---|---|
| 這一筆任務 | `listTasks`：`state=all` 全部頁，每頁 100 筆 | `getTask`：1 個請求 | 1 個 |
| PR 清單 | 清單 `state=all` 的全部頁，再逐個 PR 的細節（見下） | 不變 | 頁碼一頁一頁。細節同時發 |
| 每個 PR 的細節 | 每個 PR 讀 reviews、comments、check-runs、status | 已合併或已關的：`updated_at` 沒變就用暫存，0 個請求。開著的：照舊每次讀 | 每個 PR 內部同時發，PR 之間同時發（`Promise.all`） |
| 規格檔樹 | 預設分支 1 個、`git/trees` 1 個 | 不變 | 1 個接 1 個 |
| 規格檔內容 | 每個檔 1 個請求，**一個等一個** | 暖：樹快取沒過期就 0 個。冷：每個沒看過的 blob 1 個，**同時發** | 同時，上限 50 |
| 規格分支疊加 | branches 清單、每條 `spec/<n>` 的 compare 與 tree，再讀內容 | 內容那一段同時發 | 分支一條等一條（個位數），內容同時 |
| 時間軸 | `getPaged` 一頁等一頁 | 不變。已關的任務暖的時候 0 個，開著的每次讀 | 頁碼一頁一頁 |
| 合併佇列 | `getMergeQueue`：1 個 GraphQL、1 個規則；`getQueueTrail`：只有帶 `fac-evidence` 且 PR 開著的才讀 | 不變 | 內部同時 |

### 8.1 多久被叫一次 × 一次多貴

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `/api/tasks/:number` | 廠主打開一筆任務時一次。任務頁沒有輪詢它（`/api/tasks/:number` 只在開詳細頁時打） | 見上表。改後暖的時候約：1（getTask）+ PR 清單頁數 + 每個開著的 PR 4 個 + 樹 2 個 + 規格分支幾個 + 佇列 2 個 |
| 規格檔內容讀取（共用） | 輪詢每輪一次、各 API 各一次 | 冷：每個沒看過的 blob 1 個，同時在飛上限 50。暖：0 個（樹快取） |

規格檔讀取是共用的：其他 API 與輪詢會一起變快。這是改動的副作用，不是這一筆的目標（requirements「不包含」第 3 條）。

### 8.2 時鐘與資料時間

`line.cachedAt` 是「上一次拿到資料的時間」，只在時間軸從快取回時變。`/api/tasks/:number` 沒有計時器，沒有「畫面上的現在」。

## 9. Testing Strategy

| # | 測試 | 驗什麼 | 對到 |
|---|---|---|---|
| T1 | `task-detail-budget.test.ts`：計數的假來源，打一次 `/api/tasks/:number`。`listTasks` 次數必須是 0；`getTask`、`listSpecFiles`、`listPulls`、`getTimeline`、`getMergeQueue` 各不超過 1 | 請求預算。寫死上限，超過就紅 | Req 1.1、Req 4.1 |
| T2 | 同檔：假來源回 `deleted`、`moved`，回 404；`getTask` 丟例外，回 502 | 404 與 502 照舊 | Req 1.2、1.3 |
| T3 | 同檔：同一筆任務，清單版（`listTasks`）與單筆版（`getTask`）組出的 `Task` `toEqual` | 欄位與值不變 | Req 1.4 |
| T4 | `github.test.ts`：假 octokit 每個請求固定延遲 D。列出 N 個檔（N = 10 與 100），量 `listSpecFiles` 與 `listSpecFilesLight`：在飛的最大值大於 1 且不超過 50；總時間不超過 `D × 4`（列目錄與樹的固定段數加內容的一段），N 從 10 變 100 時總時間不增加超過 `D × 2` | 同時發與上限；不隨檔案數增加 | Req 2.1、4.2 |
| T5 | 同檔：輸出順序與一個一個讀的結果逐項相等；同一個 sha 只讀一次 | 順序與內容不變 | Req 2.2、2.4 |
| T6 | 同檔：N 個檔裡第 k 個失敗，函式 reject | 失敗照舊 | Req 2.3 |
| T7 | `read.test.ts`：已合併 PR 的 `updated_at` 沒變，第二次讀時它的細節請求是 0 個；開著的 PR 兩次都讀；開著任務的時間軸兩次都讀 | 暖的時候不重讀，開著的不蓋 | Req 3.1、3.3、3.4 |
| T8 | 同檔：兩個開著的 PR、每個細節固定延遲 D，總時間小於 `2 × D` | 開著的 PR 同時讀 | Req 3.2 |

**固定延遲的做法：** 假來源用 fake timers 或可控的 promise，不用真的睡。上限寫成數字，不是「比較快」。

**上限的由來：** T1 的上限是改後設計的數字（getTask 1、listTasks 0、其他各 1）。它們是介面叫用次數，不依賴正式環境快慢。T4 的段數是 `listSpecFiles` 的固定段：預設分支 1、列 `specs` 與 `docs/update-log` 的目錄、內容 1 段、branches 1 段。實作時照實際的固定段數寫死，不放寬。

**預覽量不到：** 預覽沒有權杖，量不到 5 秒（Req 4.3）。證據指向測試。

## 10. Integration & Migration Notes

| | |
|---|---|
| 順序 | A 與 B 互不依賴，可以並行。C 在兩者之後 |
| 上線 | 沒有資料遷移，沒有設定。好撤銷：還原那兩個 commit 就回到改前 |
| 快取檔 | `DiskSnapshot` 版本不變。不需要清快取 |
| 改前讀過的 | 沒有。這一筆不改回傳形狀 |
| 5 秒目標 | 廠主在自己的機器上、同一份資料上量。量不到不算沒做完，另開一筆（Req 4.3） |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 主因沒有量到 | 工人碰不到正式環境。四條讀法（單筆、規格內容、暫存、開著的 PR）都改。若主因是別的段（例如 PR 清單頁碼一頁一頁，或時間軸分頁），這一筆不夠，要另開一筆。requirements 已寫明 |
| PR 清單與時間軸分頁一頁等一頁 | 這一筆不改。`getPagedConcurrent` 已存在，要套到 PR 清單與時間軸是小改動。不在驗收條件裡，所以不做；廠主量完發現就是這一段，另開一筆 |
| 單筆版與清單版的欄位差 | 兩者都經 `toIssueRef`，應該一致。T3 鎖它。若 GitHub 兩個端點對 `labels` 或 `body` 有差異，T3 會紅 |
| 同時發的限流 | 同時 50 個請求可能撞 GitHub 的次級限流。`limited` 已被關係讀取用在同樣量級上。撞到時失敗整個請求回 502（Req 2.3），不回一半 |
| 快照服務同時在跑 | 不處理（requirements 已寫明） |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1.1 | 6.2（B）、T1 |
| Req 1.2 | 6.2（B）步驟 2、T2 |
| Req 1.3 | 6.2（B）步驟 2、T2 |
| Req 1.4 | 6.2（B）一致性、T3 |
| Req 2.1 | 6.1（A）、T4 |
| Req 2.2 | 6.1（A）順序、T5 |
| Req 2.3 | 6.1（A）失敗、T6 |
| Req 2.4 | 6.1（A）要讀的集合：三個函式同一套、T5 |
| Req 3.1 | 第 4 節：沿用 `cached.ts` 的 PR 暫存（不改）、T7 |
| Req 3.2 | 第 8 節 PR 細節那一列：`listPulls` 既有的 `Promise.all`（不改）、T8 |
| Req 3.3 | 第 4 節：沿用 `cached.ts` 的時間軸暫存（開著的任務每次清掉）、T7 |
| Req 3.4 | 第 2 節：不做開著的 PR 暫存、T7 |
| Req 4.1 | 6.3（C）、T1 |
| Req 4.2 | 6.3（C）、T4 |
| Req 4.3 | 第 10 節：廠主自己量，預覽量不到 |

塊對驗收條件：A 對 Req 2、B 對 Req 1、C 對 Req 4，沒有塊沒人要。

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，在這裡一個編號一列。目前還沒跑，沒有重疊要寫。
