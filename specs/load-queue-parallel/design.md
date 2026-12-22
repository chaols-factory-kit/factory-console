# 技術設計 — load-queue-parallel

## 1. Overview

打開控制台那一次（`/api/load`），合併佇列現在排在走過的路之後才讀。改成任務與 PR 一讀完就開始讀，與走過的路同時進行。合併佇列的經過每個 PR 各讀一次合併組的執行清單，改成共用一份。另外把合併佇列與組任務各花幾毫秒記進本機日誌。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 合併佇列與走過的路同時讀 | 改組任務的演算法 |
| 多個 PR 共用一份合併組執行清單 | 改 `/api/tasks/:number/load` |
| 記兩個毫秒數 | 改 10 秒重讀 |
| 請求預算與先後順序的測試 | 把合併佇列結果存起來跨次使用 |
| | 改任何畫面 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成 |
|---|---|---|
| 執行清單只讀一次 | 讀取來源多一個「讀合併組執行清單」，經過讀取改用共用的那一份 | 是。不碰 `load.ts` |
| 合併佇列早一步讀 | `/api/load` 在任務與 PR 讀完就起合併佇列的讀取 | 是。與上一塊沒有檔案依賴 |
| 兩個毫秒數進日誌 | 量合併佇列與組任務的用時，寫一行進本機日誌 | 要等上一塊：兩塊都改 `load.ts` |

## 4. Architecture

```mermaid
flowchart LR
  A[任務] --> C[合併佇列]
  B[PR] --> C
  A --> D[走過的路]
  C --> E[組任務]
  D --> E
  E --> F[送出可以進入]
```

| 節點 | 說明 |
|---|---|
| 任務、PR | 擋進入，兩個同時讀 |
| 合併佇列 | 任務與 PR 都到了就開始。不等走過的路 |
| 走過的路 | 任務到了就開始，照舊 |
| 組任務 | 合併佇列與走過的路都到了才做 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/source/types.ts` | 加 `MergeGroupRun` 型別；`ReadSource` 加選用的 `getMergeGroupRuns`；`getQueueTrail` 加選用的第二個參數 |
| `src/server/source/github.ts` | 實作 `getMergeGroupRuns`；`getQueueTrail` 有第二個參數就用它，沒有就自己讀 |
| `src/server/source/cached.ts` | 透傳 `getMergeGroupRuns` 與新的 `getQueueTrail` 簽名 |
| `src/server/source/seed.ts` | 兩處讀取來源加 `getMergeGroupRuns`（回空清單），`getQueueTrail` 忽略第二個參數 |
| `src/server/line/queue.ts` | `readQueueInput` 要讀經過時先起一次執行清單，共用給每個 PR |
| `src/server/routes/load.ts` | 合併佇列提前；量兩個毫秒數並寫日誌 |
| `src/server/app.ts` | 把日誌寫入器傳給 `registerLoadRoutes` |
| `src/server/monitor-log/record.ts` | `checkLine` 多認一種「用時行」 |
| `src/server/monitor-log/summarize.ts` | 用時行不算進 `lines`，另放一欄 |
| `src/server/line/queue.test.ts` | 新增。執行清單只讀一次 |
| `src/server/routes/load.test.ts` | 加合併佇列開始時間點的測試與用時行的測試 |
| `src/server/monitor-log/record.test.ts` | 加用時行的合格與不合格 |
| `src/server/monitor-log/summarize.test.ts` | 加用時行不進 `lines` |

（重疊的規格見最後一節。）

## 6. Components & Interfaces

### 6.1 執行清單共用（Full Block）

深度：Full Block。有多種做法，而且碰讀取來源的介面。

```ts
interface MergeGroupRun { branch: string; at: string; url: string }

// ReadSource 新增（選用，沒有的來源當作沒有執行清單）
getMergeGroupRuns?(): Promise<MergeGroupRun[]>;
// 簽名改為
getQueueTrail(pull: number, runs?: Promise<MergeGroupRun[]>): Promise<QueueTrail>;
```

| 規則 | 說明 |
|---|---|
| `getMergeGroupRuns` 不丟例外 | 讀不到回空清單，對應 Requirement 2 第 3 條「只是不連 CI」 |
| `getQueueTrail` 的 `runs` | 傳 Promise：時間線的讀取與執行清單同時進行，不多等一輪 |
| `runs` 沒傳 | 照現在自己讀一次。單一 PR 的經過路由（`read.ts`）不改 |
| 比對 | 照現在：`branch` 含 `/pr-<編號>-`，取最早且不早於移出時間的那一筆 |

`readQueueInput`：算出 `wanted` 之後，`wanted.size` 為 0 就不讀執行清單（Requirement 2 第 2 條）；大於 0 就呼叫 `getMergeGroupRuns` 一次，把那個 Promise 傳給每一次 `getQueueTrail`。reader 沒有 `getMergeGroupRuns` 就不傳第二個參數。

畫面欄位：沒有。這一塊不畫任何東西（4.4 不適用）。

### 6.2 合併佇列提前（Full Block）

深度：Full Block。動到擋進入的順序與失敗規則。

在 `load.ts` 的 `run()` 裡，`issuesP` 與 `pullsP` 都有了就起 `queueP`：

```ts
const queueP = Promise.all([issuesP, pullsP]).then(([issues, pulls]) => readQueueInput(...));
queueP.catch(() => {});   // 走過的路先失敗時，queueP 沒人等，不能變成沒處理的 rejection
```

| 情況 | 行為 | 對應 |
|---|---|---|
| 正常 | `Promise.all([afterTasks, pullsP, queueP])` 都到了才送 `ready`，內容與現在相同 | R1 第 1、2、5 條 |
| 合併佇列讀不到 | `readQueueInput` 自己記成 `unreadable`，不丟例外，照常送 `ready` | R1 第 3 條 |
| 走過的路失敗 | `stage` 已送 `fail` 並丟 `STOP`；`Promise.all` 立刻拒絕，不等 `queueP` | R1 第 4 條 |
| 預覽的 `seed-fail=queue` | 照舊走 `failSeedQueue(reader)` | 不變 |

`seed-load-slow` 的等待：合併佇列的讀取不套（現在也沒有套）。

### 6.3 用時日誌（Full Block）

深度：Full Block。碰本機日誌的格式，受 `SPEC.md` 不變量 12 管。

兩個數字的量法：

| 數字 | 起點 | 終點 |
|---|---|---|
| `queue_ms` | 呼叫 `readQueueInput` 之前 | 它回來 |
| `assemble_ms` | 呼叫第一次 `assembleTasks`（送 `ready` 的那一次）之前 | 它回來 |

`queue_ms` 是合併佇列自己讀了多久，**不是**它讓進入多等了多久。提前之後兩者不同，所以日誌只記前者；有沒有真的縮短，看打開控制台的總時間。

寫法：`ready` 送出之後（或組任務丟例外時）寫一行。**不放進中介層那一行**：中介層在回應一回就寫，那時串流還沒讀完，兩個數字還不存在。

```ts
// 用時行：與一般行分開
{ t, path: "/api/load#用時", status: 200, kind: "", queue_ms: number, assemble_ms: number }
```

| 規則 | 說明 |
|---|---|
| 欄位 | 在原本四個欄位上多兩個，都是非負整數毫秒 |
| `path` | 固定字串 `/api/load#用時`，是常數，不含請求內容 |
| `checkLine` | 認兩種：四欄位的一般行；六欄位且 `path` 為上面那個常數的用時行。其他一律不合格 |
| `summarize` | 用時行放進新的 `timings`，不進 `lines`。流量與錯誤統計不會多算一次 `/api/load` |
| 寫入器沒傳 | 不寫，不報錯（測試與預覽沒有日誌） |
| 寫入失敗 | `writer.write` 本來就吞掉 |

畫面欄位：沒有（4.4 不適用）。

## 7. Data Models

| 型別 | 變動 |
|---|---|
| `MergeGroupRun` | 新增。`branch`、`at`、`url` |
| `MonitorLogLine` | 變成聯集：一般行，或帶 `queue_ms`、`assemble_ms` 的用時行 |
| `QueueTrail`、`QueueInput`、`LoadEvent`、`Task` | 不動 |

## 8. System Flows

打開控制台一次：

1. 任務、PR 同時讀（照舊）。
2. 任務到了：走過的路與關係開始（照舊）。
3. 任務與 PR 都到了：合併佇列開始（新）。若有要讀經過的 PR，讀一次執行清單，同時每個 PR 讀時間線。
4. 走過的路與合併佇列都到了：組任務，送 `ready`，寫用時行。

**多久被叫一次 × 一次多貴：**

| | 多久 | 一次做多少事 |
|---|---|---|
| 合併佇列清單 | 打開一次（照舊） | GraphQL 一次、ruleset 一次 |
| 執行清單 | 打開一次，且只有 `wanted` 不空才讀。**以前是每個要看的 PR 一次** | 一次，`per_page` 一頁 |
| 每個 PR 的時間線 | 打開一次，每個要看的 PR 一次（照舊） | GraphQL 一次 |
| 用時行 | 打開一次 | 追加一行 |

10 秒的重讀也經過 `readQueueInput`（`poll/light-read.ts`），所以它同樣受益，行為不變。

## 9. Testing Strategy

| 測試 | 守什麼 | 對應 |
|---|---|---|
| `line/queue.test.ts`：N 個（1、3、10）要讀經過的 PR，計 `getMergeGroupRuns` 次數 | 大於 1 就紅 | R4 第 1 條、R2 第 1 條 |
| 同上，0 個 PR | 次數是 0 | R2 第 2 條 |
| 同上，執行清單讀失敗 | 經過照常、`ci_url` 為空 | R2 第 3 條 |
| 同上，有共用與沒有共用的結果逐個 PR 相同 | 事件相同 | R2 第 4 條 |
| `load.test.ts`：走過的路用 `timelineDelayMs` 拖慢，記 `getMergeQueue` 被呼叫的時間，早於走過的路完成 | 先後順序 | R4 第 2 條、R1 第 1 條 |
| `load.test.ts`：`ready` 帶的任務與提前之前相同（用現有 fixture 比對） | 內容不變 | R1 第 5 條 |
| `load.test.ts`：合併佇列讀不到時仍送 `ready`；走過的路失敗時不等合併佇列（合併佇列永不完成也收得到 `fail`） | 失敗規則 | R1 第 3、4 條 |
| `load.test.ts`：打開一次後日誌多一行用時行，兩個欄位是非負整數 | 記下來 | R3 第 1 條 |
| `monitor-log/record.test.ts`、`wiring.test.ts` | 用時行只含六個欄位，不含任務內容；一般行仍是四個 | R3 第 2 條 |
| `monitor-log/summarize.test.ts` | 用時行不進 `lines` | 6.3 |

請求預算的兩條（次數、先後）跑在 `checks.json` 的 `commands.test`，CI 擋得到。

## 10. Integration & Migration Notes

| | |
|---|---|
| 順序 | 第 1 塊與第 2 塊可以並行（沒有共同檔案）。第 3 塊等第 2 塊 |
| 相容 | 日誌舊的檔案裡只有一般行，照常合格。新讀者讀新檔案，舊讀者（沒更新的 CLI）會把用時行當不合格略過，計入 `skipped_lines` |
| 回滾 | 三塊各自可以撤銷。不動資料、不動畫面 |
| 預覽 | 不新增情境，`contract.json` 不動 |

## 11. Open Questions / Risks

| | |
|---|---|
| 這一筆不一定能縮到想要的程度 | 任務寫 5 秒裡兩者各占多少「沒有數字」。提前只能讓合併佇列與走過的路重疊；若大頭是組任務，要等日誌的數字再另開一筆（已寫進不包含） |
| 用時行是新的一種行 | 它與一般行同檔。我選分開一行加固定路徑，不改一般行的格式。代價是 `checkLine` 與 `summarize` 要認兩種 |
| 執行清單只讀一頁 | 與現在相同（`per_page` 一頁）。經過很久以前的 PR，找不到 CI 連結，不是新的問題 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.2 |
| R1.2 | 6.2 |
| R1.3 | 6.2 |
| R1.4 | 6.2 |
| R1.5 | 6.2 |
| R2.1 | 6.1 |
| R2.2 | 6.1 |
| R2.3 | 6.1 |
| R2.4 | 6.1 |
| R3.1 | 6.3 |
| R3.2 | 6.3 |
| R4.1 | 6.1（測試在第 9 節） |
| R4.2 | 6.2（測試在第 9 節） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R2.1–2.4、R4.1 |
| 6.2 | R1.1–1.5、R4.2 |
| 6.3 | R3.1、R3.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2381 | 不是，只是改同一個檔案（`app.ts`）。它註冊一條歷史路由，這一筆只是把日誌寫入器傳給 `registerLoadRoutes` | 不用等 |
| #2399 | 不是，只是改同一批檔案。它加 `listTasks` 的 `onOpen` 與 `listTasksSince`，這一筆加 `getMergeGroupRuns` 與 `getQueueTrail` 的第二個參數，名字與值都不同。`load.ts` 兩邊都改 `run()`：它改走過的路何時開始，這一筆加合併佇列何時開始，兩處相鄰但不是同一行 | 不用等。`load.test.ts` 兩邊各加自己的案例 |
