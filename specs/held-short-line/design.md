# 技術設計 — held-short-line

## 1. Overview

派工停下來的任務，第三行現在整句搬派工的理由。改成依派工寫的細分代號 `cause` 對一句短字，完整理由移到滑鼠提示。改的是 `waiting-reason-line` 做出來的那一條路：派工的等待紀錄 → `toWaitingNote` → `waitingLine` 與 `taskHandling` → 四個畫面。`specs/waiting-reason-line/` 一個字不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `WaitingNote` 多帶 `cause` | 改派工寫 `cause` 的方式與值 |
| `waitingLine` 依 `cause` 回短句 | 從理由的字推論是哪一種 |
| 第三行的滑鼠提示是完整理由 | 把「看差異」做成連結或按鈕 |
| `spec-hold` 與 `verify-rerun` 兩種新情況 | 動其他固定短句 |
| 親自決定的判斷同一處改 | 版面、字級、截斷方式 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 |
|---|---|---|
| 1 | 資料帶 cause | 讀等待檔時帶出 `cause`，放進 `WaitingNote`。完整理由不再被截成 80 字。seed 的 held 資料補 `cause` |
| 2 | 第三行短句與提示 | `waitingLine` 對字、`taskHandling` 判親自決定、四個畫面加滑鼠提示 |

2 依賴 1 新增的 `WaitingNote.cause` 型別欄位。

## 4. Architecture

沒有新模組。代號對字的表繼續只放 `src/shared/waitingLine.ts` 一處，四個畫面都從它拿。親自或自動的判斷繼續只放 `src/shared/handling.ts` 的 `taskHandling`，親自決定的筆數、清單分段、分頁標題數字、通知都吃它。

```mermaid
flowchart LR
  A[dispatch-waiting.json] --> B[readDispatchWaiting]
  B --> C[toWaitingNote]
  C --> D[Task.waiting_note]
  D --> E[waitingLine]
  D --> F[taskHandling]
  E --> G[四個畫面]
  F --> G
```

| 圖上 | 說明 |
|---|---|
| A 到 D | 資料路徑。這一筆多帶 `cause` |
| E | 回第三行的字 |
| F | 回親自決定、自動、先放著 |
| G | 產線圖卡片、待決定清單、決定頁、手機 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/local/dispatch-waiting.ts` | `WaitingRecord` 加 `cause`，讀的時候只收字串 | 1 |
| `src/shared/model.ts` | `WaitingNote` 加 `cause?: string` | 1 |
| `src/server/routes/read.ts` | `toWaitingNote` 帶 `cause`，理由上限放寬 | 1 |
| `seed/dispatch-waiting.json` | 801、802 的 held 補 `cause: "mismatch"`，168 補一個值 | 1 |
| `src/shared/waitingLine.ts` | 依 `cause` 對字，多一個回完整理由的函式 | 2 |
| `src/shared/handling.ts` | `fac-needs-spec` 加 `held` 且 `cause` 是 `spec-hold` 判親自 | 2 |
| `src/web/state/AutoMark.tsx` | `NoteText` 多帶提示，`HandlingNote` 多收 `title` | 2 |
| `src/web/map/MapCard.tsx` | 滑鼠提示改用完整理由 | 2 |
| `src/web/mobile/MobileHome.tsx` | 確認手機走同一個函式，需要才改 | 2 |

## 6. Components & Interfaces

### 6.1 資料帶 cause（Full Block）

| 欄位 | 從哪來 |
|---|---|
| `WaitingRecord.cause` | `.factory/dispatch-waiting.json` 每一筆的 `cause`。型別 `string \| undefined` |
| `WaitingNote.cause` | `WaitingRecord.cause`，經 `toWaitingNote` 放上來 |
| `WaitingNote.reason` | 同上，第一行，上限由 80 字放寬到 300 字，超過加「…」 |

規則：

- `cause` 不是字串，或沒有：不放這個欄位。
- 其餘規則（只有開著的任務、標籤對得上才放）不動。
- 理由放寬的原因：第三行不再顯示它，只在滑鼠提示，截在 80 字就不是「完整」。
- 理由仍然當資料，只當字串，不執行。

### 6.2 第三行對字（Full Block）

`waitingLine(task, handling)` 的對照，依 `labels` 與 `note.code`、`note.cause`：

| 標籤 | `code` | `cause` | 回 |
|---|---|---|---|
| `fac-evidence` | `held` | `major` | 重大，親自決定 |
| `fac-evidence` | `held` | `mismatch`、`mismatch-no-diff` | 兩次新版畫面不同，看差異 |
| `fac-evidence` | `held` | `queue-kicked`、`merge-failed` | 合併沒成功，看留言 |
| `fac-evidence` | `held` | `ci-red`、`conflict` | 退回過但沒修好，看留言 |
| `fac-evidence` | `held` | `risk-stale`、`evidence-stale`、`risk-no-level` | 說明或證據不能用，要重跑 |
| `fac-evidence` | `held` | 其餘（含 `ci-not-green`、`other`、沒有、認不得） | 派工停下來了，看留言 |
| `fac-needs-spec` | `held` | `spec-hold` | 規格有問題要你回答 |
| `fac-evidence` | `verify-rerun` | 不看 | 重跑驗證中 |

- 兩個 `held` 的行只在 handling 是 `owner` 時回。`verify-rerun` 只在 `auto` 時回。
- 對字只看 `cause`，不看 `reason`。
- `fac-needs-spec` 的 `held` 而 `cause` 不是 `spec-hold`：回 null。沒有需求要它寫字。
- 新增 `waitingTitle(task, handling): string | undefined`：`waitingLine` 回的不是 null，而且 `note.reason` 不是空字串，就回 `note.reason`；其餘回 undefined。

**畫面上每個欄位從哪來（4.4）：**

| 畫面欄位 | 來源 |
|---|---|
| 第三行字 | `waitingLine(task, handling)`，已存在，改內容 |
| 滑鼠提示 | `waitingTitle(task, handling)`，新增，讀 `Task.waiting_note.reason`，已存在 |

### 6.3 親自或自動（Full Block）

`taskHandling` 現有那一段「派工等待檔的理由改判親自決定」多一條：標籤含 `fac-needs-spec`、`code` 是 `held`、`cause` 是 `spec-hold`，回 `owner`。`fac-evidence` 的 `held` 與 `pr-missing` 現有規則不動。`verify-rerun` 現有走 `human` 與設定的判斷，不改（它派工寫 `human: false`，代處理）。

### 6.4 四個畫面（Summary Only）

四處都已經走 `waitingLine`：產線圖卡片（`MapCard`）、待決定清單與決定頁與手機（`AutoMark` 的 `noteText`）。這一塊只加滑鼠提示：`MapCard` 的 `title` 改成 `waitingTitle`，`HandlingNote` 多收一個 `title`，`noteText` 一併回它。手機若另有渲染就改成同一個來源。

## 7. Data Models

只加 `cause`。等待檔每一筆已有 `cause`（腳手架 #278），只有 `code` 是 `held` 的才有。

## 8. System Flows

| 一次請求 | 做什麼 |
|---|---|
| 多久被叫一次 | 沿用現有：每一次讀任務一次，`toTask` 每筆任務一次 |
| 一次做多少事 | 每筆任務查已讀好的等待紀錄一個鍵，多一個字串欄位。沒有新增檔案讀取，沒有新增 GitHub 請求 |

滑鼠提示只在畫面算，不發請求。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 對字表 | 單元測試：每個 `cause` 對到一句，涵蓋 `held` 沒有 `cause`、認不得的值、`spec-hold`、`verify-rerun`；改派工的 `reason` 不影響結果 |
| 親自決定 | 單元測試：`spec-hold` 判 `owner`；`verify-rerun` 判 `auto`；分段、筆數用同一個函式 |
| 讀取 | `cause` 是字串才帶，其他型別當作沒有；沒有檔案時不寫第三行 |
| 滑鼠提示 | 元件測試：有 `reason` 就有，沒有就不加 title 屬性 |
| 完整理由 | 超過 80 字、不超過上限的 `reason` 原樣放進提示 |
| 四處同一句 | 同一筆任務在卡片、清單、決定頁、手機取到同一句 |
| 請求預算 | 沿用 `waiting-note.test.ts` 的預算測試：一批任務的 GitHub 請求次數與檔案讀取次數不增加 |

## 10. Integration & Migration Notes

先做 1 再做 2。1 合併後，`cause` 欄位存在但沒有人用，行為不變。2 合併後第三行變短。派工寫 `cause` 已上線，不用等任何東西。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 理由上限 300 字 | 是工人定的數字，不是廠主定的。猜小了提示被截，猜大了只是提示變長。要改只改一個常數 |
| 舊紀錄沒有 `cause` | 派工升級前寫的 `held` 沒有 `cause`，會顯示「派工停下來了，看留言」。等派工下次重寫整份檔案就會有 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.2 前六列、6.3 |
| R1.2 | 6.2 「其餘」列、6.3 |
| R1.3 | 6.2 `spec-hold` 列、6.3 |
| R1.4 | 6.2 `verify-rerun` 列 |
| R1.5 | 6.2 「對字只看 cause」 |
| R1.6 | 4、6.4 |
| R1.7 | 4、6.3 |
| R1.8 | 6.1（沿用既有標籤比對） |
| R2.1 | 6.2 `waitingTitle`、6.4 |
| R2.2 | 6.2 `waitingTitle` 沒有 reason 回 undefined |
| R2.3 | 6.1 當字串、6.4 以 React 文字節點與 title 屬性顯示 |
| R2.4 | 6.4（沿用既有樣式） |
| R3.1 | 6.1 |
| R3.2 | 6.1 |
| R3.3 | 6.1（沿用既有行為） |
