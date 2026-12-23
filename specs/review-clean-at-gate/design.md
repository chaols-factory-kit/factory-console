# 技術設計 — review-clean-at-gate

## 1. Overview

審查那一格會停、任務帶 `fac-review-clean`、還沒貼 `fac-gate-reviewed`，控制台現在把它放在驗證框、寫待派工。server 算位置（`derivePlace`）時不知道審查那一格停不停，也不知道主任務的模式標籤，所以只能照標籤表放。決定頁在前端有補這一條（`waitingOnOwner`），其他地方沒有。

做法：在前端把「會停的 clean」的位置改掉，一次，改在任務清單進各畫面之前。每個畫面讀到的 `place` 就一致。server 與派工不動。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 五處（產線圖、任務頁、首頁狀態卡、手機版清單、決定頁）對同一筆任務說同一件事。判法只寫一份，決定頁也改用它 |
| Non-Goals | 不改派工，不改 `derivePlace`，不改標籤表。不處理 #2565、#2566 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 預覽初始資料 | `seed/` 補四種任務，`contract.json` 登記情境。排第一，後面要錄畫面 |
| 會停的 clean 改放審查關卡 | 共用判法、套用在任務清單、決定頁改用同一個判法、測試 |

## 4. Architecture

```mermaid
flowchart LR
  A[server: derivePlace] --> B[任務清單 Task 含 place]
  C[GateSettings] --> D[applyReviewStop]
  E[關係：主任務編號] --> D
  B --> D
  D --> F[產線圖 任務頁 首頁卡 手機清單 決定頁]
```

| 圖上的 | 說明 |
|---|---|
| `applyReviewStop` | 新的純函式。把符合條件的任務的 `place` 改成審查關卡、待決定，其他原樣回傳 |
| 套用的位置 | `App.tsx` 裡，任務清單（`pageTasks` 與直接開的任務頁那一份）進各畫面之前 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `seed/issues.json` | 補四種任務（第一塊） |
| `.factory/contract.json` | `preview.scenarios` 登記這四筆（第一塊） |
| `src/shared/review-stop.ts` | 新增：`isReviewStopping`、`applyReviewStop` |
| `src/shared/review-stop.test.ts` | 新增：每一條驗收條件 |
| `src/web/decide/queue.ts` | 判斷「會停且還沒看過」改用 `isReviewStopping` |
| `src/web/state/useHandlingCtx.ts` | 新增 `usePlacedTasks`，用同一份設定與關係 |
| `src/web/App.tsx` | 把任務清單過 `usePlacedTasks` |

## 6. Components & Interfaces

### 6.1 `isReviewStopping`（Full Block）

碰關卡設定，有多種做法，寫細。

- 輸入：一筆任務、`GateSettings`、主任務（`Pick<Task, "gate_labels">`，沒有就 `null`）。
- 回傳 `true` 要同時成立：
  1. `task.state` 是 `open`，狀態標籤含 `fac-review-clean`（不含 `fac-review-flagged`）
  2. `settings.status` 是 `ok`，`settings.reviewed_label` 不是空字串
  3. `effective(task, settings, parent).cells[REVIEW_GATE]` 是 `stop`
  4. `gate_labels` 不含 `settings.reviewed_label`
- 讀不出來（`status` 不是 `ok`、沒有 `reviewed_label`）回 `false`，位置維持現在。
- 順序（自己、主任務、預設）由既有的 `effective` 給，不另寫。

| 欄位 | 從哪來 |
|---|---|
| 狀態標籤 | `Task.status_labels` |
| 模式標籤與看過了 | `Task.gate_labels` |
| 五格、`reviewed_label` | `GateSettings`（`useGateSettingsContext`） |
| 主任務 | 關係的 `parent` 編號，在清單裡找出那一筆（跟 `useHandlingCtx` 同一個做法）；找不到當沒有 |

### 6.2 `applyReviewStop`（Summary Only）

對清單每一筆：`isReviewStopping` 為真，且 `place` 不是 `null`、`place.state` 不是 `running`，就回傳 `place.box` 是審查關卡、`place.state` 是 `waiting` 的新物件。其他原物件回傳（參照不變，免得白重畫）。不讀 `line.stations` 與 `line.edges`。

### 6.3 決定頁（Summary Only）

`waitingOnOwner` 裡 `stopsReview`、`atReview` 與 `seen` 的組合改呼叫 `isReviewStopping`。行為不變：已看過的拿掉、會停而沒看過的加進來。

### 6.4 `usePlacedTasks`（Summary Only）

`useMemo`，依任務清單、設定、關係。設定還沒讀到就原樣回傳。

## 7. Data Models

不新增欄位。只改 `Task.place` 的值，型別不動。

## 8. System Flows

1. 重讀任務清單，`App.tsx` 的清單進 `usePlacedTasks`。
2. 符合的任務 `place` 被改寫，其他不動。
3. 五個畫面讀同一份清單。

被叫的頻率 × 一次的量：

| | 多久一次 | 一次做多少 |
|---|---|---|
| `applyReviewStop` | 清單或設定或關係變動時，跟著重讀的間隔（不是每秒） | 走一遍清單，每筆做幾次陣列查找。不發請求、不讀檔 |

## 9. Testing Strategy

- `src/shared/review-stop.test.ts`：#2565 的形狀（子任務沒模式標籤、主任務 `fac-gate-engineer`）、貼了 `fac-gate-reviewed`、自動（沒標籤照預設）、`fac-review-flagged`、設定讀不出來、`running`。
- 一致性測試：同一份任務清單，產線圖的框、任務頁、首頁卡、手機清單、決定頁都把符合的那一筆算在待決定，不在待派工。
- 請求預算：渲染一次過 `usePlacedTasks`，數 `fetch` 次數為 0。
- 跑 `src/web/poll/mergeSlim.test.tsx`、`src/web/help/coverage.test.ts`：確認沒新增讀 `line.stations` 或 `line.edges` 的檔案。
- 比對初始資料從 `seed/` 讀，不寫死數字。
- `npm run seed:verify`。

## 10. Integration & Migration Notes

先補初始資料，再改畫面。初始資料先進時，那幾筆還會顯示成舊的樣子，這就是要修的錯。沒有 migration。

## 11. Open Questions / Risks

| | |
|---|---|
| 設定比任務清單晚到 | 設定到之前畫面先照舊，到了才改，可能閃一下。`usePlacedTasks` 在設定沒到時原樣回傳，決定頁現在也是這樣 |
| 直接開的任務頁那一份清單 | 它有自己的一份（`taskPageTasks`），要一起過。實作時逐一確認 `App.tsx` 裡每一份給這五處用的清單都過了，測試要涵蓋 |
| 已有 `running` | 驗證站正在跑的任務不改，照現在 |
| 預設那一格的值 | 實作時讀 `seed/factory/` 的預設，案例 3 用沒標籤任務；要是預設是停，改用 `fac-gate-general` 的任務 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它動 `up_command` 與它自己的 `scenarios` 項目，這一筆只新增另外幾條 `scenarios` | 不用等 |
| #2468 dock-too-tall | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`）。它加一筆待裁決任務與一條情境，這一筆加另外四筆任務與另外幾條情境。任務編號各挑沒用過的 9 開頭編號，不撞 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3 | 6.1 |
| R1.4、R4.1 | 6.1、6.2、6.4 |
| R2.1 | 6.1（條件 4）、6.2 |
| R3.1、R3.2、R3.3 | 6.1（條件 1、2、3）、6.2 |
| R4.2、R4.3、R4.4 | 6.2、6.4 |
| R4.5 | 6.3 |
| 驗證要拍的 | 預覽初始資料（第一塊） |
