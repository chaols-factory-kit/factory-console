# 技術設計 — ship-stepper

## 1. Overview

任務頁上線站的中欄（`src/web/task/stations/Ship.tsx`）現在是部署結果在上、合併佇列的經過收合在下。這一筆把它改成一條 stepper：第 1 輪，合併佇列、待派工、執行紀錄、部署結果，預設只展開最後一步。

骨架用 middle-stepper 已經做好的 `Stepper`（`src/web/task/stepper/Stepper.tsx`），不另做一份。畫面照設計稿 `docs/design/task-stepper/`（必須遵循），不重畫。右欄、其他站、手機版與詳細頁不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 純函式 `shipSteps`：由上線站的資料推出有哪幾步、哪一步是目前 | 改 `Stepper` 的介面與樣式 |
| `Ship.tsx` 改用 `Stepper`，四步的內容放進對應的步驟 | 新增 API、新增 GitHub 讀取、新的寫入動作 |
| 還沒上線時照舊只寫「還沒上線」 | 右欄、其他站的中欄 |
| 初始資料有一筆走過上線的任務可以拍 | 上線站的第 2 輪：上線站不會被退回，只排第 1 輪 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 上線站歷史 | 純函式 `shipSteps` 與測試 | 只加純函式與測試，沒有接上畫面，CI 照綠 |
| B. 上線站接上 | `Ship.tsx` 用 `Stepper` 與 `shipSteps`；`TaskPage.tsx` 把 `share` 傳給 `Ship`；測試跟著改；初始資料補案例 | 用到 A，所以排後面 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task] --> S[shipSteps]
  R[輪列 runRows] --> S
  S --> C[Ship 中欄]
  C --> P[Stepper 骨架]
  C --> X[四步的內容]
  X --> Q[QueueTrail]
  X --> D[DoneRun Running Failed]
```

| 元素 | 說明 |
|---|---|
| `shipSteps` | 純函式，不碰網路。輸入任務與上線站的輪列，輸出一輪的步驟與每一步的狀態 |
| `Stepper` | middle-stepper 做的骨架，原樣使用 |
| 合併佇列內容 | 既有的 `QueueTrail`。`useQueueTrail` 維持掛在 `Ship` 這一層（只在走過上線時），不搬進步驟裡 |
| 待派工、執行紀錄內容 | 沿用分辨站 `Triage.tsx` 已經 export 的 `Running`、`Failed`，與做完時的紀錄元件（`DoneRun`，目前在同一支檔案，沒有 export） |
| 部署結果內容 | 既有 `Deployed` 的邏輯：上線站最新一則非冒充留言全文 |

不新增 Docker 呼叫、不新增資料來源。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/shipSteps.ts` | 新增。步驟推導 | A |
| `src/web/task/stations/shipSteps.test.ts` | 新增 | A |
| `src/web/task/stations/Ship.tsx` | 重寫中欄 | B |
| `src/web/task/stations/Triage.tsx` | 把 `DoneRun`、`stationRows` 加上 `export`，不改行為 | B |
| `src/web/task/TaskPage.tsx` | 把 `share` 傳給 `Ship` | B |
| `src/web/task/stations.test.tsx` | 跟著改 | B |
| `src/web/task/TaskPage.test.tsx` | 跟著改 | B |
| `src/web/poll/mergeSlim.test.tsx` | 檢查那一列對 `Ship.tsx` 的描述還成立，不成立就改字 | B |
| `seed/issues.json` | 補：走過上線、有部署留言的一筆；已有就不補 | B |
| `seed/run-logs/index.json` | 補：那一筆的上線輪列；已有就不補 | B |
| `scripts/seed-verify.mjs` | 檢查涵蓋那一筆 | B |

另一份規格也改到 `Triage.tsx` 或 `TaskPage.tsx` 時，見最後一節。

## 6. Components & Interfaces

### 6.1 A. `shipSteps`（Full Block）

`shipSteps(task, rows)` 回 `{ rounds }`，只有一輪（`n: 1`）或沒有輪。沒有任何輪的情況是還沒上線。

步驟標題：`合併佇列`、`待派工`、`執行紀錄`、`部署結果`。每一步帶 `key`（`1-<標題>`）、`state`（`done` 或 `current`）、與執行紀錄那一步才有的 `runN`。

| 情況 | 輸出 |
|---|---|
| 上線站沒有走過（`visited` 不是 true，或找不到上線站） | 空的輪。畫面照舊寫「還沒上線」（R3.1） |
| 走過上線 | 第 1 輪，依下表 |

一輪裡的步驟，由舊到新，只畫發生過的：

| 步驟 | 什麼時候有 | 狀態 |
|---|---|---|
| 合併佇列 | 走過上線，永遠有 | 這一筆的 PR 卡住（`prStuck`）是 `current`；否則 `done` |
| 待派工 | 沒卡住，而且（現在在上線站、沒在跑、沒失敗、也還沒有輪列，或輪列之前有等待） | 現在在這一步是 `current`；否則 `done` |
| 執行紀錄 | 沒卡住，而且有輪列，或現在正在跑或失敗 | 正在跑或失敗是 `current`；否則 `done` |
| 部署結果 | 沒卡住，而且上線站有非冒充的留言 | `done` |

卡住時只畫合併佇列：它是最後一步，由 `Stepper` 的預設展開（R2.2）。沒有卡住時最後一步是部署結果，或是還沒有部署結果時目前那一步（R1.2）。

「輪列之前有等待」的判斷：上線站第一個標籤事件的時間早於第一輪輪列的開始。標籤事件讀不到時不畫做完的待派工，只畫現在在等的那一個，見第 11 節。

### 6.2 B. 各步驟的欄位來源（Summary Only 的塊，欄位照 4.4 列）

| 畫面欄位 | 從哪來 |
|---|---|
| 合併佇列的經過 | `QueueTrail`，狀態來自既有的 `useQueueTrail(task.number, queueCache)` |
| 卡住與否 | 既有的 `prStuck(task, pull)` |
| 待派工的原因 | `waitReason(task)`，來自 `task.waiting_note.code` |
| 平常跑多久、token | `Running` 裡既有的 `useStationRuns` 與 `sumTokens`。它現在寫死分辨站，要改成吃站名參數，預設仍是分辨站，所以分辨站不變 |
| 動作清單 | 既有的 `share.live` 與 `useRunRecord`，沿用 `runningLogMode` |
| 失敗那一個標紅、失敗的連結 | `RunCall.status === "failed"`、`runHref` |
| 部署結果全文 | `task.line.stations` 裡上線站最新一則非冒充留言（跟現在的 `Deployed` 同一份） |
| 步驟的圖示 | 待派工 `StateDispatchWait`、執行紀錄 `StateRunning`；合併佇列與部署結果用既有的 `BoxIcon.上線` |

要新增的欄位：沒有。不新增任何 API 欄位。

`Ship` 要 `share`（輪清單與正在跑的紀錄）：`TaskPage.tsx` 已經有它，原本只是沒傳給 `Ship`。

## 7. Data Models

沒有新的資料。新增的只有 `shipSteps` 的回傳型別。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 歷史 as shipSteps
  participant 骨架 as Stepper
  participant 廠主
  輪詢->>歷史: 新的 task 與輪列
  歷史->>骨架: 第 1 輪的步驟
  骨架->>骨架: 最後一步改了就展開新的
  廠主->>骨架: 點標題
  骨架->>骨架: 只切換那一步
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `shipSteps` | 每次 `task` 或輪列變就算一次，任務頁輪詢每次最多一次 | 掃上線站的標籤事件、留言與輪列，各約幾十筆；不打網路 |
| `useQueueTrail` | 走過上線的任務頁打開時一次，結果存在 `queueCache`，切站不重讀 | 讀一次合併佇列的經過。跟現在一樣，這一筆不增加 |
| 動作清單 | 只有執行紀錄是 `current` 時讀 `share.live`，沿用任務頁輪詢 | 與右欄同一份，不另外請求 |
| 做完的執行紀錄 | 廠主展開才讀一次 | 一份既有的紀錄路由，一輪一份，快取 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `shipSteps`：#2470 形狀是第 1 輪四步；卡住只有合併佇列且是 `current`；還沒上線是空的；沒有輪列也沒有等待時沒有待派工；正在跑時執行紀錄是 `current`；失敗時執行紀錄是 `current`；沒有部署留言時沒有部署結果；冒充留言不算 |
| 元件（B） | 中欄第一行寫「第 1 輪」；預設只展開部署結果，內容是全文；卡住時合併佇列展開；沒卡住時合併佇列收合，點開看得到經過；還沒上線只寫「還沒上線」，不畫 stepper、不發請求；右欄不變 |
| 請求預算 | 在測試裡數：沒有 `current` 的執行紀錄步驟時，打紀錄路由的次數為 0；正在跑時每次輪詢最多 1 次；合併佇列的請求一個任務頁最多 1 次，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |

## 10. Integration & Migration Notes

順序：A，然後 B。B 合併之前畫面不變。#2486（middle-stepper）已關，`Stepper` 已在預設分支上，不用等。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 做完的待派工不一定看得出 | 它靠上線站的標籤事件比輪列的開始時間。標籤事件讀不到就不畫做完的待派工。照舊排，不壞 |
| `Running` 寫死分辨站 | 要改成吃站名。預設值維持分辨站，分辨站的測試要照過；改錯會讓分辨站的「平常跑幾分鐘」變成別站的數字 |
| 初始資料可能已經有案例 | 實作時先查 `seed/issues.json` 與 `seed/run-logs/index.json`；有就只補檢查，沒有才補資料 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 第 1 輪與四步 | 6.1 |
| R1.2 只展開部署結果 | 6.1（交給 `Stepper` 預設展開最後一步） |
| R1.3 固定標題 | 6.1 |
| R1.4 沒發生過的不畫 | 6.1 |
| R1.5 點標題展開 | 6.2（`Stepper` 既有） |
| R2.1 合併佇列收合與經過 | 6.1、6.2 |
| R2.2 卡住時展開 | 6.1 |
| R3.1 還沒上線 | 6.1 |
| R4.1 右欄與其他站不變 | 6.2（只改上線站中欄） |
| R4.2 沿用共同元件 | 4、6.2 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1–R1.4、R2.1、R2.2、R3.1 |
| 6.2 | R1.5、R2.1、R3.1、R4.1、R4.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2473 chip-colors | 不是，只是改同一個檔案（`Triage.tsx`）。它在四處呼叫端指定標籤種類；這一份只加 `export` 並讓 `Running` 吃站名 | 不用等 |
| #2486 middle-stepper（已關） | 不是。沿用它的 `Stepper` | 不用等 |
| #2491 task-stepper-review | 不是，只是改同一批檔案（`TaskPage.tsx`、`stations.test.tsx`、`seed/issues.json`、`scripts/seed-verify.mjs`）。它改審查關卡的底部列與審查站的初始資料；這一份只傳 `share` 給 `Ship`、補上線站的初始資料 | 不用等 |
| #2489、#2490、#2492（其他站） | 不是，可能也改 `Running`、`DoneRun`、初始資料，但各自的步驟不同 | 不用等，先合併的先加，後到的沿用 |
