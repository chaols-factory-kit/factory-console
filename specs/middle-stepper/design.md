# 技術設計 — middle-stepper

## 1. Overview

任務頁分辨站的中欄（`src/web/task/stations/Triage.tsx`）現在只畫「現在是九種情境的哪一種」，以前的收在下面。這一筆把它改成一條直的 stepper：照歷史順序排輪與步驟，預設只展開最後一步。

另外把「stepper 的骨架」抽成共用元件。規格、實作、審查、驗證、上線五站（#2489 到 #2493）等這一筆合併，直接用它，只換每一站的步驟與內容。

畫面照廠主的設計稿 `docs/design/task-stepper/`（必須遵循），不重畫。左右兩欄、手機版、詳細頁不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 共用 stepper 骨架：輪分隔、步驟、圓點、展開收合 | 其他五站的內容（各自一筆） |
| 分辨站的歷史：由標籤事件、留言、輪紀錄推出輪與步驟 | 左欄、右欄 |
| 分辨站五種步驟的內容 | 手機版與詳細頁的分辨畫面 |
| 沿用 `triage-middle-states` 的情境內容與按鈕 | 新增 API、新增 GitHub 讀取、新的寫入動作 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 共用骨架 | `Stepper` 元件：輪分隔線、步驟標題（固定字、箭頭、圓點）、展開收合狀態、「目前這一步改變就展開新的」的規則；樣式 | 只加元件、樣式與測試，沒有接上任何畫面，CI 照綠。其他五站只依賴這一塊 |
| B. 分辨站歷史 | 純函式 `triageSteps`：吃任務與輪列，回「輪 → 步驟」的清單與每一步的狀態（做完、目前） | 只加純函式與測試，沒有畫面 |
| C. 分辨站接上 | 重寫 `Triage.tsx` 用 A 與 B；五種步驟的內容元件；把舊的情境畫面搬進對應步驟；初始資料補第二輪的案例 | 用到 A 與 B，所以排最後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task] --> B[triageSteps]
  R[輪列 runRows] --> B
  B --> C[Triage 中欄]
  C --> A[Stepper 骨架]
  C --> X[各步驟內容]
  X --> OLD[既有的回答框 按鈕列 動作清單]
```

| 元素 | 說明 |
|---|---|
| `triageSteps` | 純函式，不碰網路。輸入 `task.line.stations` 裡分辨站的 `label_events`、`comments`，與分辨站的輪列。輸出每一輪的步驟 |
| `Stepper` | 只管外框：輪分隔線、一步一個標題與圓點、點標題展開收合。內容由呼叫的一側以 children 傳入 |
| 各步驟內容 | 把 `triage-middle-states` 已經做好的元件（回答框、按鈕列、動作清單、路線說明）放進對應的步驟，不重寫 |

不新增 Docker 呼叫、不新增資料來源。輪列來自任務頁已經讀的輪清單（`share.list`），執行紀錄來自既有的 `share.live` 與 `useRunRecord`。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stepper/Stepper.tsx` | 新增。共用骨架 | A |
| `src/web/task/stepper/useOpenState.ts` | 新增。展開狀態 | A |
| `src/web/task/stepper/Stepper.test.tsx` | 新增 | A |
| `src/web/task/stepper/useOpenState.test.ts` | 新增 | A |
| `src/web/styles.css` | 加 stepper 的樣式 | A |
| `src/web/task/stations/triageSteps.ts` | 新增。輪與步驟的推導 | B |
| `src/web/task/stations/triageSteps.test.ts` | 新增 | B |
| `src/web/task/stations/Triage.tsx` | 重寫 | C |
| `src/web/task/stations/triageScene.ts` | 保留 `waitReason`、`sumTokens`；情境判斷改為只供「目前這一步」用 | C |
| `src/web/task/stations/triageScene.test.ts` | 跟著改 | C |
| `src/web/task/stations.test.tsx` | 跟著改 | C |
| `src/web/task/stations/stationSwitch.test.tsx` | 跟著改 | C |
| `src/web/task/TaskPage.test.tsx` | 跟著改 | C |
| `src/web/task/triage.budget.test.tsx` | 跟著改 | C |
| `seed/issues.json` | 補：分辨站問過廠主又回來（待補充、待裁決各一筆）的任務 | C |
| `scripts/seed-verify.mjs` | 改：檢查涵蓋這兩種情況 | C |

另一份規格也改到 `Triage.tsx` 或 `triageScene.ts` 時，照 `push-spec.sh` 印的處理；見最後一節。

## 6. Components & Interfaces

### 6.1 A. Stepper 骨架（Full Block）

這一塊是五站共用的介面，所以寫清楚。

```
Stepper({ rounds }): 
  rounds: { n: number; steps: StepSpec[] }[]   由舊到新
StepSpec: { key, title, state: "done" | "current", icon, children, defaultOpen?: boolean }
```

| 規則 | 說明 |
|---|---|
| 排序 | 輪由上往下，由舊到新；一輪內照 `steps` 的順序。不排序、不改順序 |
| 輪分隔 | 每一輪上面一條分隔線，寫「第 N 輪」。第 1 輪也寫 |
| 標題 | 只有 `title`（固定字）與箭頭，不放時間、輪數、摘要 |
| 圓點 | `done` 畫打勾（既有的 `Done` 圖示）；`current` 畫實心，圖示由呼叫的一側傳入 |
| 預設展開 | 只有最後一輪的最後一步展開。它是 `current` 就是目前這一步，否則是最後的結果 |
| 空的時候 | 沒有任何輪就什麼都不畫 |
| 展開收合 | 點標題切換那一步，不動其他步驟 |
| 更新 | 資料更新而最後一步的 `key` 變了，展開新的最後一步；廠主自己點開的步驟保持，不收合 |

展開狀態用 `useOpenState`：以步驟的 `key`（輪號加步驟名）當索引，存「廠主點過的」與「上一次的最後一步」。`key` 在資料更新之間要穩定，不能用陣列位置。

### 6.2 B. 分辨站歷史（Full Block）

`triageSteps(task, rows)` 回 `{ rounds }`。每一步是 `待開工`、`待派工`、`執行紀錄`、`問題`、`路線說明` 之一，加上 `state`。

**怎麼切輪。** 只看分辨站的 `label_events` 與輪列：

| 規則 | 說明 |
|---|---|
| 先放著 | 分辨站第一個標籤事件是 `fac-needs-decision`，而它之前沒有任何一輪（輪列 `started_at` 都晚於它）。這段是「待開工」，不算輪的結束 |
| 一輪的開頭 | 任務貼上 `fac-triage`（含「開始」之後、「送回分辨」之後、問過廠主之後回來） |
| 一輪的結尾 | 這一輪之後貼上 `fac-needs-info` 或 `fac-needs-decision`（先放著不算），這一輪的產出是「問題」；或離開分辨站，產出是「路線說明」 |
| 新的一輪 | 問題之後再貼上 `fac-triage` |

**一輪裡的步驟。** 由舊到新，只畫發生過的：

| 步驟 | 什麼時候有 | 狀態 |
|---|---|---|
| 待開工 | 只在第 1 輪，而且有上面的「先放著」 | 還停在先放著是 `current`；否則 `done` |
| 待派工 | 這一輪貼上 `fac-triage` 之後到第一次起工人之間有等待。現在在分辨站、沒在跑時一定有 | 現在在這一步是 `current`；否則 `done` |
| 執行紀錄 | 這一輪有輪列，或現在正在跑 | 正在跑或失敗是 `current`；否則 `done` |
| 問題 | 這一輪以待補充或待裁決收尾 | 還沒有答案是 `current`；答完是 `done` |
| 路線說明 | 這一輪以離開分辨站收尾，而且有路線說明留言 | `done` |

如果任務身上的狀態標籤不是剛好一個，照 `triage-middle-states` 的「不正常」：stepper 上面多一句說明，stepper 照常排（驗收條件 R3.10）。

沒有站名註記的留言不進來：輸入只拿 `StationView.comments`，那裡面已經是歸到分辨站的；`impersonated` 的照舊排除。

### 6.3 C. 各步驟的欄位來源（Summary Only 的塊，欄位照 4.4 列）

| 畫面欄位 | 從哪來 |
|---|---|
| 待開工的說明、開始、判定不做 | 既有的 `TriageActions part="answer"` 與 `TriageButtons scene="parked"` |
| 待開工做完之後的留言 | 分辨站 `comments`，時間在先放著與開始之間。沒有就寫「這段期間沒有留言。」 |
| 待派工的原因 | `waitReason(task)`，來自 `task.waiting_note.code` |
| 平常跑多久、token | `useStationRuns` 的中位數；`sumTokens(record)` |
| 動作清單 | 既有的 `share.live` 與 `useRunRecord`；超過 300 個動作退回最近 5 個，沿用 `runningLogMode` |
| 失敗那一個標紅 | `RunCall.status === "failed"` |
| 失敗的連結、判定不做 | 既有的 `runHref`、`TriageButtons scene="failed"` |
| 問題與選項、回答框、三顆按鈕 | 既有的 `TriageActions part="answer"` 與 `TriageButtons` |
| 答完的問題摘要與廠主的回答 | 分辨站 `comments` 裡 `classifyComment === "question"` 那一則，與它之後的廠主留言；`task.decisions` 裡 `station === "triage"` 的 `result` |
| 路線說明全文 | 分辨站 `comments` 裡 `classifyComment === "route"` 最新一則 |
| 步驟的圖示 | 待開工 `StateParked`、待派工 `StateDispatchWait`、執行紀錄 `StateRunning`；問題與路線說明用既有的 `BoxIcon` |

要新增的欄位：沒有。**不新增任何 API 欄位。**

答完的問題要的「廠主的回答」：`task.decisions` 只保留每站最近 20 筆；第 1 輪的回答可能被擠掉。擠掉時，只寫題目與選項的摘要，回答那一行不畫。見第 11 節。

## 7. Data Models

沒有新的資料。新增的只有控制台程式裡的 `StepSpec`、`RoundSpec` 型別。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 歷史 as triageSteps
  participant 骨架 as Stepper
  participant 廠主
  輪詢->>歷史: 新的 task 與輪列
  歷史->>骨架: 輪與步驟
  骨架->>骨架: 最後一步改了就展開新的
  廠主->>骨架: 點標題
  骨架->>骨架: 只切換那一步
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `triageSteps` | 每次 `task` 或輪列變就算一次，任務頁輪詢每次最多一次 | 掃分辨站的標籤事件與留言，各約幾十筆；不打網路 |
| 正在跑的動作清單 | 沿用任務頁既有的輪詢，每一次最多一次 | 讀 `share.live`，與右欄同一份，不另外請求 |
| 失敗那一輪的紀錄 | 只有現在是失敗時 | 讀一份既有的紀錄路由 |
| 平常跑多久 | 沿用 `useStationRuns`，不新增請求 | 讀一個快取 |

只有「執行紀錄」步驟是 `current`（正在跑或失敗）時才讀紀錄。收合的、做完的步驟不打請求；做完的執行紀錄被廠主展開時，才讀那一輪的紀錄（既有的 `useRunRecord`，一輪一份，快取）。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `Stepper`：排序、分隔線文字、標題只有固定字、預設只展開最後一步、點標題切換不影響別的步驟、最後一步改變時展開新的而廠主點開的不收合、沒有輪時不畫 |
| 單元（B） | `triageSteps`：#2468 的第 1 輪四步；#2323 與 #1578 的兩輪；沒有先放著的任務沒有待開工；先放著還沒開始；補充的留言（沒有註記）不出現；標籤不是剛好一個；第 3 輪 |
| 元件（C） | 每一種「現在」的情境展開哪一步、有哪幾顆按鈕；答完的問題摘要與回答；回答被擠掉時不畫回答；工人失敗；右欄不變 |
| 請求預算 | 在測試裡數：沒有 `current` 的執行紀錄步驟時，中欄一段時間內打紀錄路由的次數為 0；正在跑時每次輪詢最多 1 次，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |
| 寫入不變 | 按鈕送出的路徑與 body 跟現在一樣（R5.3） |

## 10. Integration & Migration Notes

順序：A 與 B 可以並行，C 等兩者。C 合併之前畫面不變。

#2489 到 #2493 用 A，另外各自寫自己的步驟推導，不用等 B 與 C。它們已經掛 blocked-by 這一筆，等整份規格合併。這一份把介面（6.1）寫死，是為了它們不用猜。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 切輪靠標籤事件推，不是紀錄 | 標籤事件不全或亂序（人手改過標籤）時，輪可能切錯。照舊排，不壞；標籤不是剛好一個時有說明 |
| 第 1 輪的回答被擠掉 | `task.decisions` 每站只留最近 20 筆。擠掉時回答那一行不畫。不為這個新增資料 |
| 待派工沒有結束時間 | 做完的「待派工」沒有存下當時的原因，內容照現在的 `waiting_note`，驗收條件 R3.3 寫「做完之後內容照舊」 |
| 舊任務沒有輪列 | 輪清單讀不到時，只排標籤與留言推得出的步驟，執行紀錄那一步不畫 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3、R1.4、R1.7 | 6.1 |
| R1.5 沒發生過的不畫 | 6.2 |
| R1.6 沒有註記的留言不放 | 6.2 |
| R2.1 只排自己這一站 | 6.2 |
| R2.2、R2.3、R2.4 輪數 | 6.1、6.2 |
| R3.1 步驟順序 | 6.2 |
| R3.2 待開工 | 6.2、6.3 |
| R3.3 待派工 | 6.2、6.3 |
| R3.4、R3.6 問題 | 6.2、6.3 |
| R3.5 路線說明 | 6.2、6.3 |
| R3.7、R3.8、R3.9 執行紀錄 | 6.2、6.3 |
| R3.10 標籤不是剛好一個 | 6.2 |
| R4.1、R4.2、R4.3、R4.4 | 6.1 |
| R5.1、R5.2、R5.4 | 6.3（只改中欄，不動別處） |
| R5.3 寫入不變 | 6.3（沿用既有按鈕列） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1–R1.4、R1.7、R2.2–R2.4、R4.1–R4.4 |
| 6.2 | R1.5、R1.6、R2.1–R2.4、R3.1–R3.10 |
| 6.3 | R3.2–R3.9、R5.1–R5.4 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `triage-middle-states`（已 `done`） | 不是。這一份沿用它的情境元件與按鈕列，不改它的檔案以外的行為 | 不用等 |
| #2473 chip-colors | 不是，只是改同一個檔案（`styles.css`、`Triage.tsx`）。它加標籤顏色變數與給標籤指定種類，這一份加 stepper 的樣式並重寫中欄 | 不用等。重寫 `Triage.tsx` 時沿用已有的標籤種類，不另外取名 |
| #2489 到 #2493 | 它們用這一份 A 塊的 `Stepper`，不加同名的東西 | 它們等這一筆，不用另外掛 |
