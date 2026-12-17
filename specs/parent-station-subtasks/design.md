# 設計文件 — parent-station-subtasks

來源任務：#1750。需求見 `requirements.md`（已核准）。畫面照廠主原稿，不重畫：`docs/design/task-three-columns/`。

## 1. Overview

拆成子任務的主任務，左欄的實作、審查、驗證現在是「不用走」，點不進去。這一筆讓它們可以點，中間放同一份子任務清單。

- 左欄：`stationStates` 多標一個「這一站由子任務在做」，`clickable` 認它。
- 中間：新元件 `SubtaskList`，一列一個子任務。三站畫同一個元件。
- 資料：不新增來源。清單只讀任務頁已經有的 `tasks`（已關的在裡面是精簡版，仍有 `state`、`closed_at`、`title`）與 `relations`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三站可以點，網址沿用 `#/task/<編號>/<站>` | 子任務證據彙整到主任務 |
| 一列一個子任務：標題、編號、第幾塊、站或已上線、時間 | 手機版（`src/web/mobile/` 一個字不動） |
| 等前一塊、已上線、已上線幾塊 | 右欄的子任務區（#1746 已做） |
| 還在讀、讀取失敗、沒有子任務、某一筆讀不到 | 左欄說明文字的寫法 |
| 不新增請求 | 主任務的規格、分辨、上線三站 |

## 3. Boundary Commitments

兩塊。各自可以獨立合併，合併後任務頁都能用。

| 塊 | 內容 | 有畫面 |
|---|---|---|
| 1. 清單資料 | 把子任務算成一列一列的純函式，加標題拆塊號。沒有接上畫面 | 否 |
| 2. 清單畫面與三站可點 | `SubtaskList` 元件、左欄三站可點、中間接線 | 是 |

順序：1 → 2。第 2 塊用第 1 塊新增的 `subtaskRows` 與 `splitBlockTitle`，所以掛 blocked-by。

第 1 塊合併後 CI 綠：只多了沒人呼叫的純函式與它的測試。

## 4. Architecture

```mermaid
flowchart TB
  B[TaskPageBody] --> S[stationStates]
  B --> P[Panel]
  P --> L[SubtaskList]
  L --> R[subtaskRows 純函式]
  R --> T[tasks、relations、now]
  S --> C[clickable]
```

| 區 | 說明 |
|---|---|
| `stationStates` | 每一站多一個 `byChildren`。判定沿用現有的 `parentOfOthers` 與三站的限定 |
| `clickable` | `byChildren` 為真就能點 |
| `Panel` | 實作、審查、驗證三站，任務是主任務就畫 `SubtaskList`，取代 `Implement`、`Review`、`Verify`。等你決定的按鈕照舊 |
| `subtaskRows` | 輸入 `children` 編號、`tasks`、`relations`、`now`，輸出列或讀取狀態 |

主任務不掛載 `Implement`，所以不會打 PR 細節的請求。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/subtask.ts` | 改。新增 `splitBlockTitle`，與現有 `PREFIX` 同一條規則；`subtaskView` 改用它，行為不變 |
| `src/web/task/subtaskRows.ts` | 新增。純函式 |
| `src/web/task/SubtaskList.tsx` | 新增。清單元件 |
| `src/shared/task-stations.ts` | 改。`StationState` 加 `byChildren` |
| `src/web/task/steps.ts` | 改。`clickable` 認 `byChildren` |
| `src/web/task/TaskPage.tsx` | 改。`Panel` 在三站接上 `SubtaskList` |
| `src/web/styles/` 下任務頁的樣式檔 | 改。清單的列 |

## 6. Components & Interfaces

### 6.1 `splitBlockTitle`（Full Block）

```
splitBlockTitle(title: string): { block: number | null; name: string }
```

| 輸入 | 輸出 |
|---|---|
| `foo-bar 第 3 塊：清單畫面`（冒號全形半形都收） | `{ block: 3, name: "清單畫面" }` |
| 沒有「第 K 塊」前綴 | `{ block: null, name: 原標題 }` |
| 去掉前綴之後是空的 | `{ block: K, name: 原標題 }` |

對到 Requirement 2 第 7、8 條。

### 6.2 `subtaskRows`（Full Block）

```
subtaskRows(children: number[], tasks: Task[], relations: RelationsState, now: string): SubtaskRows
```

`SubtaskRows` 是四種之一：`loading`、`failed`（帶原因）、`empty`、`rows`（帶 `rows` 與 `shipped`、`total`）。

一列：

| 欄位 | 從哪來 |
|---|---|
| `number` | `Task.number` |
| `name`、`block` | `splitBlockTitle(Task.title)` |
| `where` | 已關（`Task.state === "closed"`）是 `shipped`。否則有擋住的是 `waiting-prev`。否則是 `at`，帶站名 `Task.place.box`，沒有 `place` 就用 `Task.line.current`，再沒有寫「不明」 |
| `status` | `at` 才有：`Task.place.state`，對到「在跑」「排隊中」「等你決定」 |
| `since` | `shipped` 讀 `Task.closed_at`；`at` 讀 `Task.place.since`；`waiting-prev` 不帶 |
| `missing` | 編號在 `children` 裡、`tasks` 裡找不到：只帶編號，列寫「#N 讀不到」 |

規則：

| 規則 | 說明 |
|---|---|
| 讀取狀態 | 這一筆主任務的關係還在讀：`loading`。讀取失敗或 `no-credential`：`failed`。`children` 是零筆：`empty` |
| 排序 | 塊號由小到大；沒有塊號的排在後面，各依編號由小到大；`missing` 依編號排在最後 |
| 等前一塊 | 這個子任務的 `blocked_by`（`relations`）有任何一筆，在 `tasks` 裡找得到而且還開著。這個子任務的關係還沒讀到，就不寫等前一塊，照站名寫 |
| `shipped`、`total` | 已關幾個、`children` 總共幾個。`missing` 不算已上線 |
| 時間 | 一律是 ISO 字串或 `null`，畫面用 `now` 減它寫成「N 分鐘前」。`null` 寫「時間不明」。不讀瀏覽器時鐘 |

### 6.3 `SubtaskList`（Summary Only）

標題寫「子任務」與已上線幾塊、共幾塊。四種讀取狀態各寫一句：「還在讀」「讀取失敗：<原因>」「還沒有子任務」。每一列是一個連結，指到 `#/task/<編號>`。「等前一塊」「已上線」用文字寫，不只靠顏色。三站畫出來的內容與順序一樣。

### 6.4 左欄與接線（Summary Only）

`stationStates` 的 `byChildren`：任務是主任務（`awaiting_children` 為真，或讀到的子任務不是零筆），而且這一站是實作、審查、驗證。`reason` 的文字不動，所以「子任務 1／3，1 個在跑」照舊。

`clickable` 多一個條件，其他不動。`taskSteps` 的 `selectable` 因此為真，網址、選站、草稿、通知都走現有的路。

## 7. Data Models

沒有新的資料模型。新增的型別只有 `SubtaskRows` 與一列，都在前端，不進 `/api/poll`。

## 8. System Flows

一次輪詢進來，`tasks` 與 `relations` 換新，`TaskPageBody` 重算，`subtaskRows` 重算一次。

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `subtaskRows` | 跟著畫面重畫：輪詢換資料，或 `now` 變 | 走訪子任務一次，加一個以編號查任務的表，O(子任務數)。不讀檔、不發請求 |
| 三站之間切換 | 廠主點一下 | 不發任何請求 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `splitBlockTitle` | 表格式單元測試：全形與半形冒號、沒有前綴、去掉之後是空的 |
| `subtaskRows` | 單元測試：塊號排序、沒有塊號排後面、等前一塊、已上線、讀取中、失敗、零筆、`missing`、關係沒讀到時不寫等前一塊、時間是 `null` |
| `stationStates`、`clickable` | 主任務三站可點、非主任務不變、說明文字不變 |
| `SubtaskList` | 元件測試：三站內容一致、連結指到子任務、四種狀態的字 |
| 請求預算 | 主任務換三站，`fetch` 次數是 0，`/api/poll` 仍只有一個。跑在 `checks.json` 的 `commands.test` 裡 |
| 手機版 | `src/web/mobile/` 沒有出現在變更裡 |

## 10. Integration & Migration Notes

先合第 1 塊，再合第 2 塊。沒有資料遷移。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 主任務關掉、而子任務一筆都讀不到 | `awaiting_children` 已是假、讀到的子任務也是零筆，判不出它是主任務，三站維持不能點。這是現況，這一筆不處理 |
| 主任務還在、子任務一筆都沒讀到 | 三站可點，說明文字維持現有的「子任務在做，主任務不用走」。點進去看到「還在讀」或「還沒有子任務」。寫法不一致，但不誤導 |
| 標題格式變了 | 規格站開子任務的標題格式一改，塊號就拆不出來，退回照原標題寫。第 1 塊的測試鎖住這一條 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 | 6.4 `byChildren`、`clickable` |
| 1.2 | 6.3 `SubtaskList`、`Panel` 接線 |
| 1.3 | 6.4：`byChildren` 只在主任務為真 |
| 1.4 | 6.4：`reason` 不動 |
| 1.5 | 6.4：沿用 `stepHref` |
| 2.1 | 6.2 一列的欄位、6.3 |
| 2.2 | 6.2 排序 |
| 2.3 | 6.3 連結 |
| 2.4 | 6.2 等前一塊 |
| 2.5 | 6.2 `shipped`、`since` |
| 2.6 | 6.2 `at`、`status`、`since` |
| 2.7、2.8 | 6.1 |
| 2.9 | 6.2 `shipped`、`total`、6.3 標題 |
| 3.1、3.2、3.3 | 6.2 讀取狀態、6.3 |
| 3.4 | 6.2 `missing` |
| 4.1 | 第 8 節、6.2 輸入 |
| 4.2 | 第 4 節：主任務不掛載 `Implement`；第 9 節請求預算 |
| 4.3 | 第 2 節、第 9 節 |

## 跟別的規格重疊

`specs/task-subtask-list/`（也是 #1750，舊的一份）已被這一份取代，那一份沒有 design，不會有人實作。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1747 | 不是，只是改同一個檔案（`TaskPage.tsx`）。它改任務內文與中間欄外框，這一筆改 `Panel` 的三站分支 | 不用等 |
| #1748 | 不是，只是改同一個檔案。它加網址 `run` 與工人失敗的入口，這一筆不碰網址 | 不用等 |
| #1749 | 不是，只是改同一個檔案。它改三站 waiting 時的 `ActionDock` 與 `Ask`，這一筆在同一個 `Panel` 的三站分支多一個「主任務畫清單」的判斷，決定的按鈕照舊留著。後合併的一邊可能要解衝突，不是同一個東西 | 不用等 |
