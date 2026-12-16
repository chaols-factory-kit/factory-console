# 設計文件 — update-log-shipped

## 1. Overview

改更新日誌合成的兩條判斷，其他不動：

1. 有規格的功能：已上線看「主任務已關，而且 `spec.json` 的 `phase` 是 `done`」，不看 PR。
2. 子任務：看 GitHub 上有沒有父任務，不看標題。

為了第二條，讀取來源的任務多帶一個父任務編號。它從任務清單回應本來就有的 `parent_issue_url` 取，不多打 GitHub。預覽初始資料也要帶得出父任務，並補三種真實情況。

這份取代 `specs/update-log/` 的 Requirement 2 第 1、3、6 條與 design 6.1 合成規則第 1、2 點（對照見 requirements 的專案描述）。舊規格一個字不改。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `composeUpdateLog` 的兩條判斷 | 沒有規格的任務的判斷（照舊要已合併的 PR） |
| `IssueRef` 多一個 `parent`，`github.ts` 與 `seed.ts` 都帶出 | 為了父任務多打任何 GitHub 請求 |
| 初始資料補三種情況 | 一則的檔案格式、畫面、篩選、內頁、手機 |
| 測試補三種真實情況 | 在原處改 `specs/update-log/` |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 父任務與判斷 | `IssueRef.parent`、`github.ts` 與 `seed.ts` 帶出、`composeUpdateLog` 兩條判斷、合成函式的測試、讀取來源的測試 | 無 |
| 2 | 初始資料 | `seed/` 補三種情況，並讓 `GET /api/update-log` 的測試與預覽看得到 | 1（要先有 `parent` 欄位，seed 才帶得出） |

兩塊都小。拆成兩塊是因為第 2 塊的驗證站要錄預覽，需要第 1 塊先合併。第 1 塊合併之後 CI 照樣綠：舊的初始資料沒有 `parent`，行為與現在的差別只在判斷，測試在同一塊裡更新。

## 4. Architecture

```mermaid
flowchart LR
  A[listTasks 含 parent] --> D[update-log 合成]
  B[listPulls] --> D
  C[listSpecFiles] --> D
  D --> E[GET /api/update-log]
```

| 元件 | 說明 |
|---|---|
| 任務清單 | 回應本來就有 `parent_issue_url`。`toIssueRef` 多取一個編號 |
| 合成 | 純函式。候選的判斷改了，輸入來源不變 |
| 其他 | 路由、型別 `UpdateLogItem`、前端都不動 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/server/source/types.ts` | 改：`IssueRef` 加 `parent?: number` | 1 |
| `src/server/source/github.ts` | 改：`toIssueRef` 帶 `parent`，與 `getRelations` 共用同一段解析 | 1 |
| `src/server/source/seed.ts` | 改：`toRef` 把 `relations.parent` 帶進 `IssueRef.parent` | 1 |
| `src/server/update-log/update-log.ts` | 改：兩條判斷，拿掉 `SUBTASK_TITLE` | 1 |
| `src/server/update-log/update-log.test.ts` | 改：拿掉替有規格主任務配 `task/` PR 的前提，補三種情況 | 1 |
| `src/server/source/github.test.ts` | 改：補 `toIssueRef` 帶 `parent`、別的 repo 不帶 | 1 |
| `src/server/source/seed.test.ts` | 改：補 `listTasks` 帶 `parent` | 1 |
| `src/server/routes/update-log.test.ts` | 改：請求預算與三種情況走一次路由 | 2 |
| `seed/issues.json` | 改：補三種任務 | 2 |
| `seed/specs/` 底下 | 改：補有規格、`phase` 是 `done` 的一筆（`spec.json` 與 `update.json`） | 2 |
| `seed/pulls.json` | 不動：有規格那一筆故意沒有 PR | 2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1430 `update-log`（已 `done`） | 不是，只是改同一批檔案，它已經做完 | 不用等。取代關係見專案描述 |
| #1521 `waiting-reason-line` | 不是，只是改同一個檔案 `seed/issues.json`。我加的是三筆更新日誌用的任務，它加的是等待原因那一行用的任務 | 不用等 |

## 6. Components & Interfaces

### 6.1 父任務編號（Full Block）

`IssueRef` 加一格：

```ts
interface IssueRef {
  // ...既有欄位
  parent?: number; // 同一個 repo 的父任務。沒有、或在別的 repo，就不帶
}
```

| 欄位 | 在伺服器側從哪裡來 |
|---|---|
| `IssueRef.parent`（正式） | 任務清單每一筆的 `parent_issue_url`，用 `sameRepo` 判斷同 repo，再取網址尾端的編號。`getRelations` 已有同樣的解析，抽成一個函式兩邊共用 |
| `IssueRef.parent`（預覽） | `SeedIssue.relations.parent`。`toRef` 現在把 `relations` 整個丟掉，改成先取出 `parent` 再丟 |

邊界條件：

| 情況 | 行為 |
|---|---|
| 沒有 `parent_issue_url`，或不是字串 | 不帶 `parent` |
| 在別的 repo | 不帶 `parent`（Requirement 2 第 4 條） |
| 網址尾端取不到整數 | 不帶 `parent`，不丟例外 |
| `listOpenTasks`、`getTask` 也走 `toIssueRef` | 一樣帶出，不另外處理 |

### 6.2 合成規則（Full Block）

`composeUpdateLog` 的候選判斷改成（取代舊 design 6.1 第 1、2 點）：

1. 已關、有 `closed_at`、不帶 `fac-kind-chore`、有 `fac-kind-*` 類型標籤，否則不放（Requirement 1 第 6 條）。
2. `issue.parent` 有值就不放，不看標題（Requirement 2）。
3. 有規格：`spec.phase === "done"` 就放，**不查 PR**（Requirement 1 第 1、2、4、5 條）。
4. 沒有規格：要有已合併的 PR 才放，照舊（Requirement 1 第 3 條）。
5. 第 4、5 點以後（一般的則、小事、漏寫、排序）不動。

`SUBTASK_TITLE` 整條拿掉（Requirement 2 第 3 條）。`matchPulls` 只留給沒有規格的那一條路。

要注意順序：「有沒有規格」現在要在「有沒有 PR」之前判斷，所以 `specs.get` 往前移。

### 6.3 初始資料（Summary Only）

`seed/` 補三種任務，涵蓋 Requirement 4 第 4 條：

| 情況 | 初始資料怎麼放 |
|---|---|
| 有規格、`phase` 是 `done`、沒有自己的 PR | 一筆已關任務，加對應的 `spec.json`（`issue` 指向它）與 `update.json`；`pulls.json` 不放它的 PR |
| 有父任務、標題不是「第 K 塊：」 | 一筆已關任務，`relations.parent` 指向上一種那一筆；標題隨便寫（例如「B1：…」） |
| 沒有父任務、標題有「第 2 塊：」 | 一筆已關、有已合併 PR 的沒有規格的任務 |

驗證站錄的是更新日誌頁：第一種與第三種各出現，第二種不出現。

## 7. Data Models

只有 `IssueRef.parent` 一格。沒有新的狀態檔，`UpdateLogItem` 不變。

## 8. System Flows

流程跟舊規格一樣：路由讀三份已快取的清單，合成，回 `items`。

**多久被叫一次 × 一次多貴（4.6）。** 開頁時打一次，不輪詢。一次讀三份已快取的清單、解析幾百個小 JSON、合成。**這一筆沒有新增任何請求**：`parent_issue_url` 是任務清單回應的欄位，`toIssueRef` 只多讀一個字串。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 合成函式 | 有規格、`done`、完全沒有 PR → 列出；有父任務、標題不是「第 K 塊：」→ 不列；沒有父任務、標題有「第 2 塊：」→ 照一般任務列；有規格、已關、`phase` 不是 `done` → 不列；有規格、主任務開著 → 不列；沒有規格、沒有已合併 PR → 不列；`fac-kind-chore` 與沒有類型標籤 → 不列。**測試不再替有規格的主任務配 `task/` 的 PR** |
| 讀取來源 | `github.ts`：`parent_issue_url` 在同 repo 帶出編號、在別的 repo 不帶、沒有欄位不帶；`seed.ts`：`relations.parent` 帶進 `listTasks` |
| API | 用三種情況走一次 `GET /api/update-log`，斷言列出與不列出的編號 |
| 請求預算 | 一次 `GET /api/update-log` 對 GitHub 的請求數沿用舊的上限：`listTasks`、`listPulls`、`listSpecFiles` 各一次，沒有 `getRelations` 與單筆 `getTask`。數呼叫次數，超過就紅。跑在 `checks.json` 的 `commands.test` 裡 |
| 驗證站證據 | 預覽的更新日誌頁：有規格沒有 PR 的那一則在、子任務不在、標題有「第 2 塊：」的沒規格任務在小事裡 |

## 10. Integration & Migration Notes

順序：第 1 塊先，第 2 塊接著。上線後正式控制台的更新日誌預期從 70 則變成約 181 則（有規格約 141、沒有規格約 40）；子任務不再出現。這是預期的，不是異常。不需要搬資料：舊的補寫檔案都在，子任務留下的檔案不再被讀到，無害。

## 11. Open Questions / Risks

| # | 風險 | 處理 |
|---|---|---|
| 1 | 有規格、`done`、關了的功能其實沒有合併的 PR 而被放出來 | 任務內文試算過，141 則都找得到合併的 PR。看 `done` 沒有多放 |
| 2 | 任務清單回應的 `parent_issue_url` 在某些情況缺漏，子任務被當一般任務放出來 | 任務說明它本來就在清單回應裡。測試用 `parent_issue_url` 有與沒有各一筆。真的缺漏時不會壞掉，只是多列，不丟例外 |
| 3 | 分頁或快取的任務清單是舊的，沒有 `parent` | 快取的鍵是 `updated_at`，父任務一掛上去任務會更新，隨之換新。不另外處理 |
| 4 | 父任務在別的 repo 被當沒有父任務 | 是 Requirement 2 第 4 條要的。預期很少，多列也不壞 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊（第 6 節） |
|---|---|
| Req 1.1–1.2 | 6.2 第 3 點 |
| Req 1.3 | 6.2 第 4 點 |
| Req 1.4–1.5 | 6.2 第 3 點（`phase` 與主任務已關是同一個候選條件） |
| Req 1.6 | 6.2 第 1 點 |
| Req 2.1–2.3 | 6.2 第 2 點、拿掉 `SUBTASK_TITLE` |
| Req 2.4 | 6.1 邊界條件 |
| Req 3.1–3.2 | 6.1、第 8 節 |
| Req 3.3 | 6.1（seed 來源）、6.3 |
| Req 4.1–4.3、4.5 | 第 9 節合成函式 |
| Req 4.4 | 6.3 |
