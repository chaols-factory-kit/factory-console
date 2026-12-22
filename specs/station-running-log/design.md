# 技術設計 — station-running-log

## 1. Overview

實作、審查、驗證三站的中欄（`Implement.tsx`、`Review.tsx`、`Verify.tsx`）現在沒有任何執行紀錄，沒有 PR 時只寫一句「還沒有 PR」或「沒有 PR」。這一筆做兩件事：

1. 三站正在跑時，中欄最上面放一個共用的「執行紀錄」框，內容取自右欄已經在讀的 `share.live`，不多發請求。做法與分辨站（#2288）、規格站（#2287）一致。
2. 拿掉中欄單獨寫的「沒有 PR」「還沒有 PR」，沒有任何內容可畫時寫「還沒有東西可看」。

左欄、右欄、手機頂端、輪詢頻率不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三站正在跑時中欄放整份執行紀錄，新動作接在後面 | 跑完之後留著紀錄（#2328） |
| 框一定畫：讀取中、沒動作、讀取失敗各自有字 | 上線站中欄 |
| 動作超過 #2288 的退回線，放最近 5 個動作 | 右欄的「還沒有 PR」、手機頂端（不動） |
| 拿掉中欄的「沒有 PR」，空的時候寫「還沒有東西可看」 | 右欄拿掉執行紀錄（#2379） |
| 簡單任務與複雜任務同一個畫面 | 新增任何 API 或請求 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 共用的執行紀錄框與「這一站正在跑」判斷 | 新增 `StationRunningLog` 元件與 `stationRunning` 判斷，有測試，還沒接上任何一站 | 新檔案，沒有人用它，CI 照綠 |
| B. 三站接上 | `Implement`、`Review`、`Verify` 收 `share`，正在跑時最上面放框；`TaskPage` 傳 `share` | 用 A 的元件，排在 A 之後；沒在跑時畫面不變 |
| C. 拿掉「沒有 PR」 | 三站中欄移除單獨那一行，空的時候寫「還沒有東西可看」 | 只動那三處字與對應測試，與 B 動同三個檔案，所以排在 B 之後 |

## 4. Architecture

```mermaid
flowchart LR
  RR[右欄 RunRail] -->|每 5 秒讀一次| U[useRunningRecord]
  U -->|share.live| TP[TaskPage]
  TP --> S{這一站正在跑}
  S -->|是| L[StationRunningLog]
  S -->|否| N[照原本畫]
  L --> F{動作數超過退回線}
  F -->|否| FULL[整份 RunCalls]
  F -->|是| RECENT[最近 5 個動作]
```

| 元素 | 說明 |
|---|---|
| `share.live` | 右欄已經有的（`RunShare.live`）。中欄只讀它，不另外請求 |
| `stationRunning(task, key)` | 純函式。`stationStates(task, null).current === key` 而且 `task.place.state === "running"` |
| `StationRunningLog` | 放在三站最上面的框。依 `live` 的狀態畫整份、最近的動作、讀取中、沒動作、失敗 |
| 退回開關 | 沿用 `runningLogMode`（`runningLog.ts`，起點 300）與 `RECENT_CALLS`（5），不另外定一份 |

只在 `stationRunning` 為真時才畫框。`live` 是右欄「最新一輪、還沒有結果」那一輪，與現在站是同一輪，所以不另外比對站名。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/StationRunningLog.tsx` | 新增。共用的框 | A |
| `src/web/task/stations/StationRunningLog.test.tsx` | 新增。整份、最近的動作、讀取中、沒動作、失敗、沒有按鈕、新動作接在後面 | A |
| `src/web/task/stations/stationRunning.ts` | 新增。`stationRunning` | A |
| `src/web/task/stations/stationRunning.test.ts` | 新增。三站各自跑、待派工、別站、`place` 為 null | A |
| `src/web/task/stations/StationRunningLog.budget.test.tsx` | 新增。請求預算與 300 個動作重畫時間 | A |
| `src/web/task/stations/Implement.tsx` | 改：收 `share`，正在跑時放框 | B、C |
| `src/web/task/stations/Review.tsx` | 同上 | B、C |
| `src/web/task/stations/Verify.tsx` | 同上 | B、C |
| `src/web/task/TaskPage.tsx` | 改：`Panel` 把 `share` 傳給 `Implement`、`Review`、`Verify` | B |
| `src/web/task/stations.test.tsx` | 跟著改：三站正在跑、沒在跑、「還沒有東西可看」 | B、C |
| `src/web/task/stations/Review.major.test.tsx` | 檢查「沒有 PR」那條是否要跟著改 | C |

## 6. Components & Interfaces

### 6.1 A. StationRunningLog 與 stationRunning（Full Block）

`stationRunning(task: Task, key: "implement" | "review" | "verify"): boolean`

| 情況 | 回 |
|---|---|
| 現在站是 `key`，`place.state` 是 `running` | `true` |
| 現在站是 `key`，`place.state` 是 `queued`（待派工） | `false`。還沒有跑起來的那一輪，不畫框，避免寫「讀取中」卻永遠讀不到 |
| 現在站不是 `key`，或 `place` 為 `null` | `false` |

`StationRunningLog({ share }: { share: RunShare | null })`，框的狀態與欄位來源：

| 畫面欄位 | 從哪來 |
|---|---|
| 框的狀態：讀取中、失敗、沒動作、有動作 | `share.live.state.phase`（`loading`、`failed`、`no-record`、`unreadable`、`loaded`），`RunningState`，既有。`share` 或 `live` 為 `null` 當讀取中 |
| 失敗的原因文字 | `RunningState` 的 `reason`，既有 |
| 沒動作 | `record.steps` 全部沒有 `calls`，既有 |
| 整份動作 | `record.steps`，交給既有的 `RunCalls`，與右欄點那一輪打開的一樣 |
| 最近的動作 | `record.steps.flatMap(s => s.calls).slice(-RECENT_CALLS)`，既有的 `RunCall` |
| 退回與否 | `runningLogMode(動作總數)`，既有 |

規則：

| 項目 | 規則 |
|---|---|
| 放哪 | 三站中欄的第一個區塊，PR 內容、風險說明、證據都在它下面，照舊 |
| 按鈕 | 不放。`RunCalls` 自帶的「只看失敗」勾選是檢視用，保留 |
| 捲動 | 用既有的 `run-calls-scroll`，固定高度在框裡捲 |
| 新動作 | `RunCalls` 以索引當 key，新讀回來的只多出尾端，舊的不重畫 |
| 框 | `data-block="station-log"`，`data-log-state` 為 `loading`、`failed`、`empty`、`full`、`recent` |
| 失敗 | 寫「讀取失敗：原因」，`role="alert"`，不畫成空的 |

### 6.2 B. 三站接上（Summary Only）

`Implement`、`Review`、`Verify` 各多收 `share?: RunShare | null`。各自用 `stationRunning(task, 該站)` 判斷，為真才在最上面放 `StationRunningLog`。`TaskPage` 的 `Panel` 已經拿得到 `share`，只要多傳。沒在跑時一個字都不變，所以 B 合併之後沒在跑的畫面與現在相同。

右欄跑完之後 `live` 變 `null`、`stationRunning` 也變 `false`，框就不再畫（R1.5），改照這一站原本跑完的畫法。

### 6.3 C. 拿掉「沒有 PR」（Summary Only）

| 站 | 現在 | 改成 |
|---|---|---|
| 實作 | `pulls.length === 0` 寫「還沒有 PR」 | 整個 PR 區塊不畫 |
| 審查 | `task.pulls.length === 0` 寫「沒有 PR」 | 風險說明區塊裡不畫那一行 |
| 驗證 | `task.pulls.length === 0` 寫「沒有 PR」 | 證據區塊裡不畫那一行 |

三站都「沒在跑、沒有 PR」時，中欄沒有任何內容可畫，寫「還沒有東西可看」（`data-part="station-empty"`）。實作站有退回原因、審查站有「這一筆要逐行讀 diff」時算有內容，不寫。這一句在三站內各自判斷，不新增共用元件。

右欄（`InfoRail.tsx`）與手機頂端（`MobileTaskHead.tsx`）的「還沒有 PR」不改，R3.3。

## 7. Data Models

沒有新的資料。不新增 API 欄位。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 右欄
  participant 路由
  participant 任務頁
  participant 中欄
  右欄->>路由: 每 5 秒讀一次正在跑那一輪的 record
  路由-->>右欄: record
  右欄-->>任務頁: share.live
  任務頁-->>中欄: share
  中欄->>中欄: 依狀態畫框，新動作接在後面
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 讀正在跑的 record | 右欄既有的，每 5 秒一次，中欄不多發 | 讀一輪的整份 record |
| 中欄重畫執行紀錄 | 每次 `share.live` 變，最多每 5 秒一次 | 只多畫尾端新增的動作；舊的因 key 不變不重畫 |
| `stationRunning` | 每次任務頁重畫 | 一次 `stationStates` 計算，沒有讀取 |

右欄不在畫面上時（窄視窗）`useRunningRecord` 不讀，中欄寫「讀取中」。「不為中欄多發任何請求」是需求（R2.1），所以這一種情況不補。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `stationRunning`：三站各自在跑、待派工、別站、`place` 為 null |
| 元件 | 框的五種狀態各自的字；沒有按鈕；超過退回線只有 5 個動作；新動作接在後面、舊動作的 DOM 節點不被換掉；有 PR 內容時框在上面、內容照舊；跑完（`live` 為 `null`、`place.state` 不是 running）框消失 |
| 三站接上 | `Implement`、`Review`、`Verify` 正在跑與沒在跑各一條；簡單任務與複雜任務（有無規格）畫面相同 |
| 拿掉 | 三站沒在跑、沒有 PR 時不含「沒有 PR」「還沒有 PR」，含「還沒有東西可看」；有退回原因或要讀 diff 時不含「還沒有東西可看」；右欄與手機頂端仍含「還沒有 PR」 |
| 請求預算 | 在測試裡數：三站正在跑時中欄掛上去之後，`fetchRunRecord` 在一段時間內被叫的次數，等於沒有中欄時右欄單獨讀的次數，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |
| 重畫時間 | 300 個動作接上 1 個新動作的重畫時間，超過 `RERENDER_BUDGET_MS` 就紅 |
| 驗證站證據 | 驗證站用 `seed/` 的正在跑任務錄三站的中欄。見 10 節 |

## 10. Integration & Migration Notes

順序：A、B、C。B 合併後三站正在跑時有紀錄；C 合併後「沒有 PR」才拿掉。B 與 C 動同三個檔案，C 排在 B 之後避免衝突。

預覽要有三站「正在跑」的初始資料才錄得到畫面。B 的子任務要確認 `seed/` 有實作、審查、驗證各一筆正在跑的任務；沒有就在 B 補，`seed:verify` 要涵蓋。A 沒有畫面，驗證寫「沒有可操作的畫面」。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 待派工不畫框 | 6.1 選擇待派工不畫框，因為那時沒有那一輪可讀。要改成畫「還沒開始」是另一件事 |
| 退回線沿用 300 | #2288 量到的數字。三站的紀錄長度沒另外量，測試的 300 個動作重畫時間若超過預算，B 就調低退回線並寫進 PR |
| `Review.major.test.tsx` 可能斷言「沒有 PR」 | C 開工先查，要改的跟著改 |
| 與 #2328 的接合 | #2328 做跑完之後的紀錄，同樣要在三站中欄放東西。兩邊都動這三個檔案，後合併的要沿用先合併的元件與名字，見下一節 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.1（整份 `RunCalls`） |
| R1.2 | 6.1（新動作） |
| R1.3 | 6.2、6.1（放哪） |
| R1.4 | 6.1（按鈕） |
| R1.5 | 6.2 |
| R1.6 | 6.2（三站不分簡單複雜，判斷只看站與狀態） |
| R2.1 | 4、8 |
| R2.2 | 6.1（退回與否） |
| R2.3、R2.4、R2.5 | 6.1（框的狀態） |
| R2.6 | 6.1（捲動） |
| R3.1、R3.2 | 6.3 |
| R3.3 | 6.3 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1、R1.2、R1.3、R1.4、R2.2、R2.3、R2.4、R2.5、R2.6 |
| 6.2 | R1.3、R1.5、R1.6 |
| 6.3 | R3.1、R3.2、R3.3 |
| 4、8 | R2.1 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2380 task-right-decisions | 不是，只是改同一個檔案。它在 `TaskPage.tsx` 的 `Panel` 加 `DecidedBlock` 與 `jump`；這一份只是把 `share` 多傳給 `Implement`、`Review`、`Verify` | 不用等 |
| #2381 task-full-history | 不是，只是改同一個檔案。它在 `TaskPage.tsx` 加 `history` 分支換掉中欄；這一份不碰那一段 | 不用等 |
