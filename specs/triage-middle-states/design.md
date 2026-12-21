# 技術設計 — triage-middle-states

## 1. Overview

任務頁分辨站的中欄（`src/web/task/stations/Triage.tsx`）現在只畫「結果」。這一筆讓它先判斷現在是九種情境的哪一種，各畫各的內容與按鈕。另外加三件共用的事：帶圖示的標籤樣式、先放著的「開始」動作、待補充補上兩顆按鈕。

畫面照廠主的設計稿 `docs/design/triage-middle-states/`，不重畫。左右兩欄不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 九種情境各自的中欄內容 | 左欄、右欄 |
| 標籤樣式、待開工與待派工兩個圖示 | 其他站的中欄 |
| 「開始」：先改內文、再換標籤 | 「重新派工」按鈕（#2270） |
| 待補充補「送回分辨」「判定不做」 | 手機版分辨畫面 |
| 三顆按鈕一樣大、並排 | 把工人寫的字換成標籤 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 標籤樣式與圖示 | 一個帶圖示的標籤元件，加待開工、待派工兩個圖示 | 只加元件與圖示，沒有接上任何畫面，CI 照綠 |
| B. 「開始」的後端 | 新增改內文的寫入、新路由，順序固定先改內文再換標籤 | 只加 server 路由與測試，沒有畫面 |
| C. 中欄情境與按鈕 | 判斷九種情境、重寫分辨站中欄、按鈕列、待補充補兩顆按鈕、「開始」按鈕接上 B | 用到 A 與 B，所以排最後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task 與 waiting_note] --> K[情境判斷]
  R[最新一輪紀錄] --> K
  S[standing runs 中位數] --> K
  K --> P[中欄各情境]
  P --> L[標籤元件]
  P --> BT[按鈕列]
  BT -->|開始| API[start 路由]
  BT -->|送回分辨 判定不做| ST[status 路由]
```

| 元素 | 說明 |
|---|---|
| 情境判斷 | 一個純函式，吃任務、最新一輪紀錄，回九種情境之一。不碰網路 |
| 中欄各情境 | 每一種情境一個小元件，由 `Triage.tsx` 依情境挑 |
| 按鈕列 | 一個共用元件，吃按鈕清單，三顆一樣大並排。#2270 之後加「重新派工」就加進清單 |
| start 路由 | 新增。其他按鈕都走既有的 status 路由 |

不新增 Docker 呼叫、不新增資料來源：待派工的原因讀 `task.waiting_note`，正在跑與失敗讀既有的每一輪紀錄路由，平常跑多久讀既有的 `/api/standing/runs`。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/icons/index.ts` | 加待開工、待派工兩個圖示 | A |
| `src/web/icons/StationName.tsx` | 參考其標籤樣式；不改行為 | A |
| `src/web/task/Chip.tsx` | 新增。帶圖示的標籤元件 | A |
| `src/web/task/Chip.test.tsx` | 新增 | A |
| `src/server/events/writer.ts` | 加 `stripParkedLine` | B |
| `src/server/routes/actions.ts` | 加 `/api/tasks/:number/start` | B |
| `src/server/app.ts` | 登記新路由的寫入權限清單 | B |
| `src/server/events/writer.test.ts` | 加測試 | B |
| `src/server/routes/actions.start.test.ts` | 新增 | B |
| `src/web/task/stations/triageScene.ts` | 新增。情境判斷 | C |
| `src/web/task/stations/triageScene.test.ts` | 新增 | C |
| `src/web/task/stations/Triage.tsx` | 重寫 | C |
| `src/web/task/stations/TriageButtons.tsx` | 新增。按鈕列 | C |
| `src/web/actions/Triage.tsx` | 待補充補兩顆按鈕；字改「判定不做」「送回分辨」；按鈕改走按鈕列 | C |
| `src/web/task/TaskPage.tsx` | 把情境需要的紀錄傳進中欄 | C |
| `src/web/task/stations.test.tsx`、`src/web/task/TaskPage.test.tsx` | 跟著改 | C |
| `src/web/task/triage.budget.test.tsx` | 新增。請求預算 | C |

## 6. Components & Interfaces

### 6.1 A. 標籤元件（Summary Only）

一個元件，吃圖示與文字，畫圓角框、底色、圖示在字前面。字大小與行高用 `inherit`，不撐高行距。站名、格名用既有的 `BoxIcon`；待開工、待派工是新增的兩個，照設計稿用暫停與時鐘。

### 6.2 B. 「開始」路由（Full Block）

`POST /api/tasks/:number/start`，body 帶 `seen`（畫面上的狀態標籤，跟 status 路由同一套過期檢查）。

| 步驟 | 做什麼 | 失敗時 |
|---|---|---|
| 1 | 讀最新的任務，狀態標籤不是剛好一個 `fac-needs-decision`，或畫面的 `seen` 對不上，就拒絕 | 回失敗，不動任何東西 |
| 2 | 內文第一行不是「先放著」開頭，就拒絕 | 回失敗 |
| 3 | 把內文第一行拿掉（連同後面一個空行），寫回內文 | 回失敗，**不進步驟 4** |
| 4 | 把 `fac-needs-decision` 換成 `fac-triage`，走既有的換標籤 | 回失敗，內文已經改了；畫面顯示失敗，任務會變成沒有「先放著」那一行的待裁決，廠主再按一次會被步驟 2 擋下，改按「送回分辨」 |

| 邊界 | 規則 |
|---|---|
| 順序 | 內文先、標籤後。反過來的話，分辨站可能在那一行還在的時候就起來 |
| 只動第一行 | 其他內文一個字不動 |
| 內文只剩那一行 | 寫回空字串 |
| 已關掉的任務 | 拒絕 |

寫入走既有的事件寫入層，動作落成 GitHub 事件，控制台不存狀態。

### 6.3 C. 情境判斷（Full Block）

`triageScene(task, record)` 回下列之一，由上往下第一個成立的為準。

| 情境 | 條件 |
|---|---|
| `abnormal` | `task.status_labels.length !== 1`。其餘照下面再判，只多一句最上面的說明 |
| `parked` | 待裁決，內文第一行以「先放著」開頭 |
| `asking` | `fac-needs-info` |
| `deciding` | `fac-needs-decision`，不是 `parked` |
| `running` | `task.place.state === "running"` 且在分辨站 |
| `failed` | 在分辨站、沒在跑，而 `task.waiting_note.code === "worker-failed"` 或最新一輪紀錄 `outcome === "failure"` |
| `waiting` | 在分辨站、沒在跑、沒有失敗 |
| `result` | 分辨站有路線說明（判定不做、往下走了、已關掉） |

第二輪以上不是獨立的情境：這一輪照 `waiting`、`running`、`failed` 顯示，上一輪的路線說明收合在下面。

### 6.4 C. 各情境的欄位來源（Summary Only 的塊，欄位照 4.4 列）

| 畫面欄位 | 從哪來 |
|---|---|
| 待派工的原因短句 | `task.waiting_note.code` 對到 `WAIT_CODES` 的說明（`.factory/dispatch.py` 的表，控制台照抄一份對照表，代號不認得就不寫原因） |
| 平常跑 N 分鐘 | `/api/standing/runs` 分辨站的中位數，既有的 `useStationRuns` |
| 到目前為止用了 N token | 最新一輪 `RunRecord.steps[].tokens` 加總（`input + output + cache_read + cache_creation`）。`tokens` 為 null 的步驟跳過；全部都是 null 就不寫 |
| 正在跑的整份執行紀錄（超過 300 個動作退回最近 5 個）、失敗前最後的動作 | 最新一輪 `RunRecord.steps[].calls`（`name`、`input`、`status`）。`status === "failed"` 的標紅 |
| 「看這一輪的執行紀錄」連結 | 既有的 `/api/tasks/:number/runs` 列出的最後一輪，連到既有的執行紀錄頁 |
| 路線說明全文 | 既有的分辨站留言，`classifyComment` 分成 `route`、`question` |
| 問題、選項、回答框 | 既有的 `actions/Triage.tsx` 的 `Answer`、`DecideAnswer` |
| 目前的狀態標籤 | `task.status_labels` |

不新增任何 API 欄位。

### 6.5 C. 按鈕列（Summary Only）

一個元件吃按鈕清單（文字、主要或次要、動作），三顆一樣大、並排、隔一點空間；主要實心、其他框線。各情境的清單：

| 情境 | 清單 |
|---|---|
| `parked` | 開始（主要）、判定不做 |
| `failed` | 判定不做 |
| `asking`、`deciding` | 送出回答（主要）、送回分辨、判定不做 |
| 其他 | 沒有 |

「送回分辨」「判定不做」走既有的 status 路由，不新增。

## 7. Data Models

沒有新的資料。新增的只有控制台程式裡的情境型別，和一張代號對短句的對照表。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 中欄
  participant 路由
  participant GitHub
  廠主->>中欄: 按開始
  中欄->>路由: start，帶 seen
  路由->>GitHub: 讀最新的任務
  路由->>GitHub: 改內文，拿掉第一行
  路由->>GitHub: 換標籤，待裁決改分辨
  路由-->>中欄: 成功或失敗
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 正在跑的執行紀錄 | 沿用任務頁既有的輪詢，每一次輪詢最多一次 | 讀最新一輪的一份紀錄路由，與現在的執行紀錄頁同一條 |
| 待派工、失敗、結果 | 不額外打請求 | 讀已經在手上的 `task` |
| 平常跑多久 | 沿用既有的 `useStationRuns`，不新增請求 | 讀一個快取 |

只有 `running` 與 `failed` 兩個情境會讀紀錄。其他情境不打紀錄路由。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `triageScene` 的九種情境與優先順序；token 加總與 null 的處理；代號對短句 |
| server | `start` 路由：成功順序（先內文後標籤）、內文失敗不換標籤、過期的 `seen`、第一行不是先放著、只剩一行 |
| 元件 | 每一種情境的文字、按鈕數量與文字、沒有「還沒有結果」與「類型：」、標籤樣式、工人的字不換成標籤 |
| 請求預算 | 在測試裡數：非 `running`、`failed` 的情境，中欄一段時間內打紀錄路由的次數為 0；`running` 每次輪詢最多 1 次，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |

## 10. Integration & Migration Notes

順序：A 與 B 可以並行，C 等兩者。C 合併之前畫面不變。#2270 的「重新派工」等 C 合併，用 C 的按鈕列。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 代號對照表是抄的 | `WAIT_CODES` 在 Python 那一側。派工加了新代號，控制台不認得就只寫「待派工」，不會壞。要同步改的時候靠測試比對 |
| 「開始」在步驟 4 失敗 | 內文已改、標籤沒換。見 6.2 |
| 待開工、待派工圖示 | 照建議用暫停與時鐘，猜錯只要換圖示 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 不重複 | 6.3、6.4（只畫中欄自己的欄位）|
| R1.2 不寫還沒有結果 | 6.3 |
| R1.3、R1.4 標籤樣式 | 6.1 |
| R1.5 工人的字照原樣 | 6.4 |
| R1.6 派工不是標籤 | 6.3、6.4 |
| R1.7 按鈕一樣大並排 | 6.5 |
| R2.1 先放著文字 | 6.3、6.4 |
| R2.2 開始與判定不做 | 6.5 |
| R2.3、R2.4 開始的順序與失敗 | 6.2 |
| R2.5 不寫步驟說明 | 6.3 |
| R3.1–R3.4 待派工 | 6.3、6.4、6.5 |
| R4.1–R4.6 正在跑 | 6.3、6.4、6.5、8 |
| R5.1–R5.4 工人失敗 | 6.3、6.4、6.5 |
| R6.1–R6.4 有結果 | 6.3、6.4、6.5 |
| R7.1–R7.5 待補充與待裁決 | 6.4、6.5 |
| R8.1、R8.2 第二輪 | 6.3 |
| R8.3、R8.4 不正常 | 6.3、6.5 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.3、R1.4 |
| 6.2 | R2.3、R2.4 |
| 6.3 | R1.2、R2.1、R3.1、R4.1、R5.1、R6.1、R8.1–R8.4 |
| 6.4 | R1.1、R1.5、R3.2、R3.3、R4.2–R4.5、R5.2、R6.2、R6.3、R7.1、R7.2 |
| 6.5 | R1.7、R2.2、R3.4、R4.6、R5.3、R5.4、R6.4、R7.3–R7.5 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2199 media-annotate | 不是，只是改同一組檔案（`writer.ts`、`actions.ts`、`writer.test.ts`）。它加 `commitEvidenceMarks` 與 `step-back` 的 `images`，這一份加 `stripParkedLine` 與 `start` 路由 | 不用等 |

`specs/task-middle-column/` 已經 `done`，這一份不改它。#2270 的規格把「重新派工」那一顆留給它自己，用這一份的按鈕列，不用等，它的實作子任務掛 blocked-by 這一份的 C。
