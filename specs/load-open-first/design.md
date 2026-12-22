# 設計文件 — load-open-first

## 1. Overview

打開控制台時，`/api/load` 的任務清單與 PR 清單各要十幾二十幾秒，原因都在「清單怎麼讀」。這一筆改三處：

1. 任務清單：手上已有清單時，只讀開著的與 `since=` 之後有變動的。
2. 讀取流程：開著的任務一讀回來，馬上開始讀它們的「每筆任務走過的路」。
3. PR 清單：沒有清單時其餘頁同時發；已有清單時照最近更新由新到舊往回讀，讀到比上次舊的就停。

三處都做在讀取來源那一層（`src/server/source/`）與讀取流程（`src/server/routes/load.ts`），不動畫面。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 任務清單、PR 清單的請求次數有寫死的上限 | 把清單存到磁碟（重啟後第一次照舊全讀） |
| 刪掉、轉走的任務定期拿掉 | 讀合併佇列與組任務（#2400） |
| 兩種讀法內容相同 | 改 `/api/poll`、改畫面 |
| | 驗收條件裡寫正式環境的秒數 |

## 3. Boundary Commitments

| # | Boundary | 完成之後 |
|---|---|---|
| 1 | 增量任務清單 | `listTasks` 在手上有清單時只發開著的與 `since=` 的請求 |
| 2 | 開著的先讀走過的路 | `/api/load` 的「每筆任務走過的路」在開著的任務讀回來時就開始 |
| 3 | PR 清單 | 從頭讀其餘頁同時發；已有清單時往回讀到舊的就停 |

三塊改的檔案有重疊（`github.ts`、`cached.ts`、`types.ts`），但各自加不同的東西，可以並行。

## 4. Architecture

```mermaid
flowchart TD
  L[load 路由] --> C[快取層 cached.ts]
  C -->|第一次或每 30 分鐘| F[完整任務清單]
  C -->|其餘時候| O[開著的任務]
  C -->|其餘時候| S[since= 有變動的已關任務]
  C -->|第一次| PF[PR 清單 同時發]
  C -->|已有清單| PO[開著的 PR]
  C -->|已有清單| PU[最近更新往回讀]
  F --> G[GitHub]
  O --> G
  S --> G
  PF --> G
  PO --> G
  PU --> G
```

| 區塊 | 說明 |
|---|---|
| 快取層 | 新增兩份只在記憶體的清單：任務、PR。重啟就沒有，所以第一次一定讀完整的 |
| 讀取來源 | 新增兩個可有可無的方法。沒有的來源（seed）退回現在的讀法 |
| load 路由 | 把「開著的任務」拆成第一步，已關的補進來 |

## 5. File Structure Plan

| 檔案 | 改什麼 | 哪一塊 |
|---|---|---|
| `src/server/source/types.ts` | 加 `listTasksSince`、`listPullsUpdated` 兩個可有可無的方法 | 1、3 |
| `src/server/source/github.ts` | 實作那兩個方法；`listPullsLight` 從頭讀改同時發 | 1、3 |
| `src/server/source/cached.ts` | 手上的任務清單與 PR 清單、合併、30 分鐘完整讀、單筆找不到就拿掉 | 1、3 |
| `src/server/routes/load.ts` | 先讀開著的，再補已關的 | 2 |
| `src/server/routes/read.ts` | `readTimelines` 能分兩批讀並合成一個進度（若需要） | 2 |
| `src/server/source/github.test.ts` | 請求次數上限與 `rel="last"` 同時發的測試 | 1、3 |
| `src/server/source/cached.test.ts` | 兩種讀法內容相同、拿掉刪掉的任務 | 1、3 |
| `src/server/routes/load.test.ts` | 開著的先讀、進入訊號與現在相同 | 2 |

## 6. Components & Interfaces

### 6.1 增量任務清單 — Full Block

**新方法**（`ReadSource`，可有可無）：

```
listTasksSince?(since: string): Promise<IssueRef[]>
```

向 GitHub 讀 `issues?state=closed&since=<since>`，濾掉 PR，轉成 `IssueRef`。`since` 是 ISO 8601。注意 GitHub 的 `since` 是以 `updated_at` 算，會同時回開著與已關的；這裡只用 `state=closed`，開著的另外讀。

**快取層狀態**（只在記憶體）：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `taskList` | `Map<number, IssueRef>` | 手上的任務清單 |
| `fullAt` | `number` | 上一次完整讀的時間，`now()` 的值 |
| `sinceMark` | `string` | 下一次 `since=` 要用的時間：上一次讀取**開始前**的時間，減一個重疊的秒數（見邊界條件） |

**`listTasks()` 的流程**：

| 條件 | 做 |
|---|---|
| `taskList` 是空的、或 `fullAt` 距今超過 30 分鐘、或來源沒有 `listTasksSince` | 讀完整清單（現在的讀法）。整份換掉 `taskList`，設 `fullAt`、`sinceMark` |
| 其他 | 同時發 `listOpenTasks()` 與 `listTasksSince(sinceMark)`。兩份都回來才動 `taskList`：開著的整批換掉原本「開著」的那一組；`since` 回來的逐筆蓋過；然後設 `sinceMark` |

**邊界條件**：

| 情況 | 做 |
|---|---|
| 任務從開著變已關 | 它在 `since` 那份裡（`updated_at` 變了），蓋過手上開著的那一筆 |
| 任務從已關變開著 | 它在開著那份裡，蓋過 |
| 兩份都有同一筆 | 以 `updated_at` 較新的為準，相同以開著那份為準 |
| 手上開著、這一輪開著那份沒有、`since` 那份也沒有 | 那一筆被刪或轉走。拿掉。不等 30 分鐘 |
| 補讀其中一份失敗 | 丟例外，原文原樣。`taskList`、`sinceMark` 都不動 |
| 順序 | 輸出時依 `created_at` 由新到舊、同時間依編號由大到小，與 GitHub 完整讀法一致 |
| 重疊 | `sinceMark` 取讀取開始前的時間再減 5 秒，避免兩次讀取之間剛好改的那一筆漏掉。多讀到的由「以 `updated_at` 為準」吸收 |
| `getTask` 得到 `deleted` 或 `moved` | 已經有的 `states.delete`，加上同時從 `taskList` 拿掉 |
| 快取層其他既有的行為（`states`、`timelines`、`relations`、`noteUpdated`） | 對輸出的整份清單照現在的方式跑一次，不變 |

**畫面欄位來源**：這一塊沒有畫面。

### 6.2 開著的先讀走過的路 — Full Block

`routes/load.ts` 的 `run()`：

| 步驟 | 現在 | 之後 |
|---|---|---|
| 任務 | 一個 `stage("tasks", listTasks)` | 先 `reader.listOpenTasks()`，同時開始 `listTasks()`；`tasks` 那一類照舊在 `listTasks()` 完成時 `done`，總數是完整清單的數 |
| 走過的路 | `listTasks()` 完成後，讀全部 | 開著的一讀回來就對它們 `readTimelines`；`listTasks()` 完成後，只讀還沒讀的（已關的），合起來依完整清單的順序 |
| 進入訊號 | 四類都 done 才送 `ready` | 不變：`timeline` 兩批都讀完才算 done，才送 `ready` |
| 進度 | `counter("timeline")` 的 done、total | 兩批共用一個計數：total 是完整清單的數；開著的先加上去，已關的接著加 |
| 失敗 | 失敗原因原文 | 開著那批失敗：送 `timeline` 的 fail，原文，與現在相同。已關那批失敗：同上 |
| `filterBoard`、`noMajor` | 套在 `listTasks` 的結果 | 不變。開著那批用同一個條件濾 |

多一次 `listOpenTasks()` 是刻意的：它讓第一批不用等 `listTasks()`。快取層沒有 `taskList` 時（第一次）`listTasks()` 仍要讀完整清單，但「走過的路」已經在跑，所以第一次也受益。這一次多讀的開著那一頁（一個請求）計入 Requirement 4 第 1 條之外：上限算的是 `listTasks()` 自己發的。

**畫面欄位來源**：沒有新欄位。讀取畫面的步驟與文字不動。

### 6.3 PR 清單 — Full Block

**新方法**（`ReadSource`，可有可無）：

```
listPullsUpdated?(memo: PullMemo, stopBefore?: string): Promise<PullInfo[]>
```

讀 `pulls?state=all&sort=updated&direction=desc`，一頁一頁往回讀，**每一頁讀完看這一頁最後一筆的 `updated_at`**：比 `stopBefore` 舊就停（這一頁已經讀進來的照留，只是不再往下一頁）。沒給 `stopBefore` 就是從頭讀完：第一頁讀完有 `rel="last"` 就把其餘頁同時發（沿用 `getPagedConcurrent` 的作法），沒有就一頁一頁讀。

**`listPullsLight` 改動**：現在用 `getPaged`（一頁一頁）。改成沒給 `stopBefore` 時走同時發，不改回傳內容。

**快取層狀態**：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `pullList` | `Map<number, PullInfo>` | 手上的 PR 清單 |
| `pullMark` | `string` | 上一次讀到的 PR 裡最新的 `updated_at` |

**`listPulls()` 的流程**（來源有 `listPullsUpdated` 時）：

| 條件 | 做 |
|---|---|
| `pullList` 是空的 | `listPullsUpdated(memo)` 從頭讀完，其餘頁同時發。整份換掉，設 `pullMark` |
| 其他 | 同時發 `listOpenPullsLight(memo)`（開著的，CI 照現在每次重讀，因為 CI 變了不會動 PR 的 `updated_at`）與 `listPullsUpdated(memo, pullMark)`（有變動的）。合起來蓋過 `pullList`，更新 `pullMark` |
| 輸出 | 依編號由大到小（PR 編號就是建立順序，與完整讀法一致） |

**邊界條件**：

| 情況 | 做 |
|---|---|
| PR 被刪 | GitHub 不刪 PR，不處理 |
| 往回讀停下時 `updated_at` 相同的那幾筆 | 用「比 `stopBefore` 嚴格較舊」才停，相同的照讀。memo 會擋住重讀 CI |
| 一個 PR 開著變已關 | 它在有變動那份裡，蓋過開著那份 |
| 讀其中一份失敗 | 丟例外，原文。`pullList`、`pullMark` 不動 |
| 來源沒有 `listPullsUpdated`（seed） | 退回現在的 `listPullsLight` |

**畫面欄位來源**：沒有畫面。`PullInfo` 的欄位不變，`updated_at` 已經在（`toPull` 寫進去）。

### 6.4 讀取次數的測試 — Summary Only

用假的 GitHub 回應（夾具）數請求。任務夾具：1000 筆以上已關、`Link` 只有 `rel="next"`。PR 夾具：`Link` 有 `rel="last"`。第 9 節寫排的測試。

## 7. Data Models

沒有新的持久資料。兩份清單只在記憶體：

| | 鍵 | 值 | 壽命 |
|---|---|---|---|
| `taskList` | 任務編號 | `IssueRef` | 到重啟 |
| `pullList` | PR 編號 | `PullInfo` | 到重啟 |

## 8. System Flows

打開控制台，手上已有清單：

```mermaid
sequenceDiagram
  participant B as 瀏覽器
  participant L as load 路由
  participant C as 快取層
  participant G as GitHub
  B->>L: 打開
  L->>G: 開著的任務
  L->>C: listTasks
  C->>G: 開著的任務 與 since= 已關
  L->>G: 讀開著那幾筆的走過的路
  C-->>L: 完整清單
  L->>L: 已關的走過的路從快取
  L-->>B: ready
```

### 會被反覆叫的東西

| 塊 | 多久被叫一次 | 一次做多少事 | 合起來 |
|---|---|---|---|
| 任務清單 | 每次打開控制台，與有人用 `/api/load` 時。不是輪詢 | 手上有清單：2 個請求（開著的約 1 頁、`since=` 約 1 頁）。沒有：約 24 頁 | 平常 2 個請求。30 分鐘內第一次打開的人付一次完整讀 |
| PR 清單 | 同上 | 手上有清單：2 個清單請求（開著的、往回讀約 1 頁）加開著的 PR 每個 3 個請求（審查、留言、CI）。沒有：14 頁同時發 | 平常 2 個清單請求，開著的 PR 的細節照現在 |
| 完整任務清單 | 每 30 分鐘最多一次，只在有人打開時才觸發 | 約 24 頁（一頁一頁） | 每 30 分鐘最多約 24 個請求 |

沒有計時器，沒有新輪詢。`/api/poll` 不動。

## 9. Testing Strategy

| 測試 | 驗什麼 | 對到 |
|---|---|---|
| 任務清單請求預算 | 夾具 1000+ 筆已關、`Link` 沒有 `rel="last"`。第一次讀完整清單；第二次（沒有變動）發的任務清單請求不超過 3 次，超過就紅，訊息印實際次數與上限 | R4 1、3、5 |
| 任務清單兩種讀法相同 | 同一份資料，增量讀法與完整讀法得到同樣的任務、同樣的順序 | R1 8 |
| 任務狀態變動 | 開著變已關、已關變開著，讀完顯示現在的狀態 | R1 3 |
| 30 分鐘完整讀與拿掉 | 時鐘撥過 30 分鐘，下一次讀完整清單；完整清單裡沒有的任務被拿掉 | R1 5 |
| 單筆找不到 | 假的 `getTask` 回 `deleted`，該筆從清單拿掉 | R1 6 |
| 補讀失敗 | 其中一份丟例外，原文向上，清單不變 | R1 7 |
| 開著的先讀 | 假的 `listTasks` 刻意慢，驗開著那幾筆的走過的路在它之前就開始讀 | R2 1 |
| 進入訊號 | 開著與已關的走過的路都讀完才送 `ready`；步驟與文字不變 | R2 2、3 |
| 走過的路失敗 | 開著那批失敗，送 `timeline` 的 fail，原文 | R2 4 |
| PR 同時發 | `Link` 有 `rel="last"`：第一頁回來之後其餘頁同時發出（用延遲的假回應看最大同時數大於 1，總時間不是頁數相加） | R3 1、R4 6 |
| PR 沒有 `rel="last"` | 退回一頁一頁 | R3 2 |
| PR 往回讀停下 | 有清單、沒有變動：清單請求不超過 2 次，超過就紅，訊息印實際次數與上限 | R3 3、4、R4 2、3 |
| PR 兩種讀法相同 | 增量與完整得到同樣的 PR、同樣的順序 | R3 6 |
| PR 重讀 CI | 更新時間變了的 PR 重讀 CI；沒變的不讀 | R3 5 |
| PR 失敗 | 讀失敗，原文向上，清單不變 | R3 7 |

所有測試跑在 `npm test`（`.factory/checks.json` 的 `commands.test`），CI 擋得到。上限數字寫在測試檔裡。

正式環境的秒數不在測試裡。上線之後，在對話裡量 `/api/load`，與 #2399 內文的數字（任務清單約 25 秒、PR 約 19 秒）比，貼回 #2399。

## 10. Integration & Migration Notes

| | |
|---|---|
| 順序 | 三塊沒有硬的先後。建議 1、3 先合併，2 最後，因為 2 的效果在 1 之後才完整 |
| 資料遷移 | 沒有。清單只在記憶體 |
| 回滾 | 還原 PR 即可。沒有新的持久資料 |
| 重啟之後 | 第一次打開照舊全讀，與現在相同 |

## 11. Open Questions / Risks

| | |
|---|---|
| `since=` 與 GitHub 的 `updated_at` 精度 | 重疊 5 秒吸收。若 GitHub 延後索引更新，可能漏掉；由 30 分鐘的完整讀補上 |
| 開著的 PR 的 CI | 不靠 `updated_at`，每次重讀，與現在相同。若開著的 PR 很多，成本是它們的 3 倍請求，沒有比現在多 |
| 任務清單 30 分鐘內「轉走」的任務 | 要等單筆被讀到或 30 分鐘完整讀才拿掉。可接受，已寫進 requirements |
| 完整讀法會變慢嗎 | 不會，第一次與每 30 分鐘的完整讀與現在相同 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2400 load-queue-parallel | 不是，只是改同一批檔案。這一筆在 `types.ts` 加 `listTasksSince`、`listPullsUpdated`，#2400 加 `MergeGroupRun`、`getMergeGroupRuns`、`getQueueTrail` 的第二個參數，名字與值都不同。`load.ts` 兩邊都改 `run()`：這一筆改 `issuesP` 與走過的路那一段，#2400 改 `queueP` 與 `ready` 那一段，不是同一行 | 不用等。後合併的那一個自己處理文字衝突。`load.test.ts` 兩邊各加自己的案例 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| R1 1、2、3 | 6.1 |
| R1 4、5 | 6.1（流程表） |
| R1 6 | 6.1（`getTask` 那一列） |
| R1 7 | 6.1（補讀失敗） |
| R1 8 | 6.1（順序）、9 |
| R2 1、2、3、4 | 6.2 |
| R3 1、2 | 6.3（`listPullsUpdated`、`listPullsLight`） |
| R3 3、4、5 | 6.3（流程表） |
| R3 6 | 6.3（輸出）、9 |
| R3 7 | 6.3（邊界條件） |
| R4 1、2、3、4、5、6 | 6.4、9 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1 全部 |
| 6.2 | R2 全部 |
| 6.3 | R3 全部 |
| 6.4 | R4 全部 |
