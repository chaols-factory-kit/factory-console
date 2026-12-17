# 技術設計 — dispatch-stopped-merged

## 1. Overview

改 `specs/dispatch-stopped-owner/` 的判法。伺服器認得停手留言時，多看這一筆任務的 PR：有一個 PR 在留言之後合併，就在 `dispatch_stopped` 上記下合併時間。前端的 `taskHandling` 看到有合併時間，不再因停手回親自決定，照沒有停手的判斷分類。第三行改寫「準備上線」。

PR 的合併時間現在沒有進 `PullInfo`，要新增一個選填欄位。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 合併之後的停手不算親自決定；第三行寫「準備上線」；名詞表同步 |
| Non-Goals | 改派工留言格式；合併之前的停手；上線站失敗的處理；`hold`、工人失敗等別條路 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 讀到合併時間 | `PullInfo` 帶 `merged_at`；`findDispatchStopped` 比對，結果寫進 `dispatch_stopped.merged_at` |
| 2 | 分法與顯示 | `taskHandling` 與 `noteText` 認 `merged_at`；第三行寫「準備上線」 |
| 3 | 名詞表 | `CONTEXT.md` 補合併之後的分法 |

順序：1 → 2。3 獨立。

## 4. Architecture

```mermaid
flowchart LR
  A[GitHub PR] --> B[PullInfo.merged_at]
  C[停手留言] --> D[findDispatchStopped]
  B --> D
  D --> E[Task.dispatch_stopped.merged_at]
  E --> F[taskHandling]
  E --> G[waitingLine]
  F --> H[卡 頁 標題 通知]
```

| 圖上 | 意思 |
|---|---|
| `findDispatchStopped` | 只在伺服器比對時間。前端只看有沒有 `merged_at` |
| `taskHandling` | 仍是五處共用的唯一來源，所以 Requirement 1 第 6 條自然成立 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/server/source/types.ts` | 改。`PullInfo` 加 `merged_at?` | 1 |
| `src/server/source/github.ts` | 改。`toPull` 填 `merged_at` | 1 |
| `src/server/line/stopped.ts` | 改。`findDispatchStopped` 多收 PR 清單 | 1 |
| `src/server/routes/read.ts` | 改。呼叫時傳 `matched` | 1 |
| `src/shared/model.ts` | 改。`DispatchStopped` 加 `merged_at?` | 1 |
| `seed/issues.json` | 改。加一筆停手後已合併的任務 | 1 |
| `seed/timeline/` 底下對應的那一筆 | 新增或改。停手留言與已合併的 PR | 1 |
| `src/shared/handling.ts` | 改。`taskHandling` 認 `merged_at` | 2 |
| `src/shared/waitingLine.ts` | 改。auto 時補「準備上線」 | 2 |
| `src/web/state/AutoMark.tsx` | 改。`noteText` 有 `merged_at` 不寫停手理由 | 2 |
| `CONTEXT.md` | 改。「親自決定」「自動決定」各補一句 | 3 |

## 6. Components & Interfaces

### 6.1 讀到合併時間（Full Block）

碰「哪一則留言、哪一個 PR 算數」，寫到介面。

| 項 | 內容 |
|---|---|
| 函式 | `findDispatchStopped(timeline, chain, account, pulls)` 回 `DispatchStopped \| null` |
| 型別 | `DispatchStopped = { at; reason; merged_at?: string }` |
| `pulls` 來源 | `toTask` 已有的 `matched`（`PullInfo[]`），不新增請求 |
| `PullInfo.merged_at` | 選填。GitHub 的 `merged_at`，只有 `state` 是 `merged` 才有。舊快取與測試沒有，當作未合併 |

規則（接在原規則 1–5 之後）：

| 步驟 | 做什麼 |
|---|---|
| 6 | 在 `pulls` 裡找 `state === "merged"`、`merged_at` 可解析、且晚於停手留言 `at` 的 PR |
| 7 | 有，取最晚的 `merged_at` 填進回傳值。沒有就不填（Requirement 1 第 3、4 條） |

邊界：`merged_at` 解析不出時間，當作沒合併，退回舊行為（親自決定）。任務已關掉仍回 `null`。

欄位來源（4.4）：

| 畫面欄位 | 從哪來 |
|---|---|
| 第三行「準備上線」 | `Task.dispatch_stopped.merged_at` 有值，新增，由 `toTask` 填 |

### 6.2 分法與顯示（Full Block）

| 項 | 內容 |
|---|---|
| `taskHandling` | `dispatch_stopped` 有值而且沒有 `merged_at` 才回 `"owner"`。有 `merged_at` 就往下走：`waiting_note`、`waiting_items` 照舊（Requirement 1 第 2、5 條） |
| `waitingLine` | handling 是 `auto`、而且 `dispatch_stopped?.merged_at` 有值：先查原本的對照表，查不到（含沒有等待檔）寫「準備上線」。要放在「沒有 `waiting_note` 就回 null」之前（Requirement 2 第 1、2 條）。排在佇列裡仍回 null |
| `noteText` | `dispatch_stopped` 有值而且沒有 `merged_at` 才用它的理由當 `what`。有 `merged_at` 照下面的分支（Requirement 2 第 3 條） |

結果若不是 auto（例如等待檔寫了要人處理），照原本的路走，仍是親自決定（Requirement 1 第 5 條）。

首頁待決定卡、待決定頁、分頁標題、通知都已走 `taskHandling`，不改。

## 7. Data Models

```
DispatchStopped: { at: string; reason: string | null; merged_at?: string }
PullInfo.merged_at?: string
```

舊資料沒有 `merged_at`，當作沒合併。精簡版任務保留它，欄位很小。

## 8. System Flows

一筆請求：`toTask` 組任務 → 已有的 `timeline`、`chain`、`matched` → `findDispatchStopped` → 填欄位。沒有新的 GitHub 請求：`merged_at` 來自已經讀進來的 PR。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 跟任務清單輪詢同一個頻率，每一筆開著的任務每一次組裝一次 |
| 一次做多少事 | 多掃那一筆任務記憶體裡的 PR（通常一到三個），不讀檔、不打請求 |

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `findDispatchStopped` 單元 | 1.1、1.3、1.4：PR 合併晚於留言填 `merged_at`；早於留言不填；沒有 PR 不填；`merged_at` 壞掉不填；多個 PR 取最晚 |
| `taskHandling` 單元 | 1.2、1.5：有 `merged_at` 且設定自動回 auto；有 `merged_at` 但 `hold`、`worker-failed`、設定不是自動仍回 owner；沒有 `merged_at` 照舊 owner |
| `waitingLine` 單元 | 2.1、2.2：代號 `merged` 與沒有等待檔都寫「準備上線」；排在佇列裡回 null |
| `noteText` 單元 | 2.3：有 `merged_at` 不出現停手理由 |
| 五處一致 | 1.6：同一筆任務餵給卡、頁、標題數字、通知，都不算親自決定 |
| 請求預算 | `toTask` 組一批任務，GitHub 請求與檔案讀取次數跟改之前一樣（上限寫死為原本的值） |
| 名詞表 | `CONTEXT.md` 含合併之後的那一句 |

## 10. Integration & Migration Notes

順序：1 先合併（欄位選填，CI 不受影響），2 其次，3 隨時。沒有資料搬移。

## 11. Open Questions / Risks

| | |
|---|---|
| 舊的 PR 快取沒有 `merged_at` | 當作沒合併，退回親自決定，不會誤判成自動。下一次重讀就有 |
| 合併後上線站失敗 | 失敗會有新標籤或留言，由原本的判斷接手，這一筆不另外處理 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `dispatch-stopped-owner` | 不是，改它建的同一批檔案（`stopped.ts`、`handling.ts`），它已經完成 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| 1.1 | 6.1 規則 6–7、6.2 `taskHandling` |
| 1.2 | 6.2 `taskHandling` |
| 1.3 | 6.1 規則 6 |
| 1.4 | 6.1 規則 7 |
| 1.5 | 6.2 末段 |
| 1.6 | 6.2 五處同用 `taskHandling` |
| 2.1 | 6.2 `waitingLine` |
| 2.2 | 6.2 `waitingLine` |
| 2.3 | 6.2 `noteText` |
| 3.1 | 5 節 `CONTEXT.md` |
