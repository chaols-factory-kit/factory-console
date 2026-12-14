# 技術設計 — dispatch-stopped-owner

## 1. Overview

控制台要認得派工的停手留言。伺服器端在組每一筆任務時，從已經讀進來的時間線找出停手留言，算出一個小欄位 `dispatch_stopped`，放在任務上。前端的 `taskHandling` 看到這個欄位就判親自決定，右邊一句寫派工的理由。首頁待決定卡、待決定頁、分頁標題、通知都已經走 `taskHandling`，所以不必各自改判斷。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 認得停手留言；判親自決定；顯示理由；名詞表同步；預覽有一筆可看 |
| Non-Goals | 合併、退回、重跑證據；改派工的留言格式；判斷派工為什麼停；動 #1222、#1266、#1268、#1277 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 認得停手留言 | 伺服器從時間線算出 `dispatch_stopped`，放進任務 |
| 2 | 分法與顯示 | `taskHandling` 認這個欄位；說明那一句寫理由 |
| 3 | 預覽資料 | 初始資料多一筆停手的任務，驗證站錄得到 |
| 4 | 名詞表 | `CONTEXT.md` 補分法 |

順序：1 → 3 → 2（2 要錄畫面，要的初始資料在 3）。4 獨立。

## 4. Architecture

```mermaid
flowchart LR
  A[GitHub 時間線] --> B[stopped.ts 認留言]
  B --> C[Task.dispatch_stopped]
  C --> D[taskHandling]
  D --> E[待決定卡與頁]
  D --> F[分頁標題數字]
  D --> G[通知]
  C --> H[說明那一句]
```

| 圖上 | 意思 |
|---|---|
| 認留言 | 只在伺服器做。作者與開頭都在這裡驗，前端不再判 |
| `taskHandling` | 前後端共用的那一個純函式，已經是五處的唯一來源 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/server/line/stopped.ts` | 新增。`findDispatchStopped` | 1 |
| `src/server/routes/read.ts` | 改。`toTask` 呼叫它，填進 Task | 1 |
| `src/shared/model.ts` | 改。`Task` 加 `dispatch_stopped?` | 1 |
| `src/shared/handling.ts` | 改。`taskHandling` 認它 | 2 |
| `src/web/state/AutoMark.tsx` | 改。`noteText` 優先寫理由 | 2 |
| `seed/issues.json` | 改。加一筆 | 3 |
| `seed/timeline/` 底下對應的那一筆 | 新增或改。加停手留言 | 3 |
| `CONTEXT.md` | 改。「這個產品」補一列 | 4 |

## 6. Components & Interfaces

### 6.1 認得停手留言（Full Block）

碰授權（誰寫的留言算數），所以寫到介面。

| 項 | 內容 |
|---|---|
| 函式 | `findDispatchStopped(timeline, chain, account)` 回 `DispatchStopped \| null` |
| 型別 | `DispatchStopped = { at: string; reason: string \| null }` |
| `timeline` 來源 | `toTask` 已有的 `Timeline`，`commented` 事件（`type`、`body`、`at`、`actor`）。只有任務上的留言，PR 的不在裡面，Requirement 1 第 4 條自然成立 |
| `chain` 來源 | `stateChain(timeline, table)`（`src/server/line/derive.ts`），最後一項的 `at` 是最近一次貼上目前狀態標籤的時間 |
| `account` 來源 | `LineContext.account`，與 `attributeComments` 用的同一個。`null` 時一律回 `null`（Requirement 3 第 2 條） |

規則：

| 步驟 | 做什麼 |
|---|---|
| 1 | 只留 `actor === account`、第一行以「派工：autopilot 沒有合併這一筆，等你。」開頭的留言 |
| 2 | 取 `at` 最新的一則（多則時，Requirement 1 第 3 條） |
| 3 | 它的 `at` 要晚於 `chain` 最後一項的 `at`。`chain` 是空的就算晚。不晚就回 `null`（Requirement 1 第 2 條） |
| 4 | 在內文找以「理由：」開頭的那一行，取冒號後面、去頭尾空白。沒有或是空的，`reason` 是 `null` |
| 5 | `reason` 取第一行，超過 80 字就截斷，補「…」 |

邊界：任務已關掉回 `null`。留言內容只當字串，不 eval、不當 HTML（Requirement 3 第 3 條；畫面用文字節點）。

欄位來源（4.4）：

| 畫面欄位 | 從哪來 |
|---|---|
| 右邊那一句 | `Task.dispatch_stopped.reason`，新增，由 `toTask` 填 |

### 6.2 分法與顯示（Full Block）

| 項 | 內容 |
|---|---|
| `taskHandling(task, ctx)` | 在 `isParked` 之後、看 `waiting_items` 之前，`task.dispatch_stopped` 有值就回 `"owner"`。不論設定（Requirement 1 第 1 條） |
| `handlingOf` | 不改。`hold` 與其他來源照舊 |
| `noteText(task)`（`AutoMark.tsx`） | `task.dispatch_stopped` 有值：`what` 是 `reason`，`reason` 是 `null` 時是「派工停手，等你」 |
| `HandlingNote` | owner 時本來就寫 `what`，不會出現「停在<關卡>，等派工」（Requirement 2 第 4 條） |

首頁待決定卡、待決定頁、分頁標題數字、通知：它們現在呼叫 `taskHandling`（`DecidePage.tsx`、`cells.ts`、`useGateWatch.ts`、`gate-notify.ts`、`notify/derive.ts`），不用改。第 9 節各排一條測試確認每一處都拿到 owner。

### 6.3 預覽資料（Summary Only）

初始資料加一筆開著的任務，狀態標籤是 `fac-evidence`，設定是自動，時間線上有派工帳號寫的停手留言，內文帶「理由：驗證站兩次比對不一致，要你看差異圖」。另加一筆理由很長的與一筆作者不是派工帳號的，給極端的量與 Requirement 3。

### 6.4 名詞表（Summary Only）

`CONTEXT.md`「這個產品」那一節，親自決定與自動決定各一列，寫明派工停手的那一筆算親自決定。

## 7. Data Models

```
Task.dispatch_stopped?: { at: string; reason: string | null }
```

沒有就不填這個欄位。舊資料沒有它，當作沒停手。精簡版（slim）的任務保留它，因為它很小，前端分法要靠它。

## 8. System Flows

一筆請求：`toTask` 組任務 → 已有的 `timeline` 與 `chain` → `findDispatchStopped` → 填欄位。沒有新的 GitHub 請求。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 跟任務清單輪詢同一個頻率，每一筆開著的任務每一次組裝一次 |
| 一次做多少事 | 掃那一筆任務記憶體裡的留言，不讀檔、不打請求 |

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `findDispatchStopped` 單元 | 對到 Requirement 1.1–1.4、2.1–2.3、3.1–3.3：留言晚於標籤、早於標籤、多則取最新、作者不對、開頭不對、沒有理由、理由很長、`account` 為 `null` |
| `taskHandling` 單元 | 有 `dispatch_stopped` 且設定自動，回 owner；沒有則照舊 |
| `noteText` 單元 | 有理由寫理由；沒有寫「派工停手，等你」；不出現「等派工」 |
| 五處一致 | 同一筆任務餵給卡、頁、標題數字、通知，都算親自決定 |
| 請求預算 | `toTask` 組一批任務，數 GitHub 請求次數與檔案讀取次數，跟沒有這個功能時一樣（上限寫死為原本的值） |
| 名詞表 | `CONTEXT.md` 含該分法那一列 |

## 10. Integration & Migration Notes

順序：1 先合併（欄位是選填，CI 不受影響），3 其次，2 最後，4 隨時。沒有資料搬移。

這一版不動 #1222、#1266、#1268、#1277，也不排任何碰它們的步驟。上線後它們自己會從自動決定移到親自決定。

## 11. Open Questions / Risks

| | |
|---|---|
| 停手留言的格式是共用零件的字，派工改字，控制台就認不得 | 認不得時退回舊行為（算自動決定），不會誤判成親自。改字要走外迴圈同步 |
| 「狀態沒有變過」以 `chain` 最後一項為準；標籤事件被快取而過舊時可能誤判 | 任務清單輪詢每次重組，風險低 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1265 card-family-highlight | 不是，只是改同一個檔案 `seed/issues.json`。它加的是一個主任務與八個子任務，這一份加的是停手的任務 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| 1.1 | 6.1 規則 1–3、6.2 `taskHandling` |
| 1.2 | 6.1 規則 3 |
| 1.3 | 6.1 規則 2 |
| 1.4 | 6.1 `timeline` 來源 |
| 1.5 | 6.2 五處同用 `taskHandling` |
| 2.1 | 6.1 規則 4、6.2 `noteText` |
| 2.2 | 6.2 `noteText` |
| 2.3 | 6.1 規則 5 |
| 2.4 | 6.2 `HandlingNote` |
| 3.1 | 6.1 規則 1 |
| 3.2 | 6.1 規則 1、`account` |
| 3.3 | 6.1 邊界 |
| 4.1 | 6.4 |
