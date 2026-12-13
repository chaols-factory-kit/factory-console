# 設計文件 — showcase-snapshot-stable

## 1. Overview

快照產生器（`scripts/showcase/snapshot.mjs`）用每個檔的 sha256 判斷「這一輪有沒有變」。`api/console.json`、`api/poll.json` 每輪有新的 `now`，`api/usage.json` 每輪有新的 `machine` 讀數與 `as_of`，所以每輪都判成有變。

這一筆在 `manifest.files` 每個條目多存一個「穩定雜湊」：把每輪都會變的欄位拿掉之後再算。`sameContent` 比穩定雜湊。寫出的檔案、原本的 `sha256` 不動，所以推出去的仍是當下的值。

這是 #1176（`specs/showcase-snapshot-window/`）的增量，只寫差異。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 比對時跳過 `now`、`as_of` 類欄位、`/api/usage` 的 `machine` | 把 `machine` 從快照拿掉 |
| 跳過清單寫在一處 | 改 `MAX_PER_HOUR` 或 timer 間隔 |
| 沒變時日誌寫「沒變，不推」（`run.mjs` 現成） | 改過濾、掃描、窗口 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 穩定比對 | 新增跳過清單與穩定雜湊；`writeSnapshot` 寫進 manifest；`sameContent` 改比它；測試 | 無 |

只有一塊：改動集中在 `snapshot.mjs` 一支檔與它的測試，切開會互相點名。

## 4. Architecture

```mermaid
flowchart LR
  A[過濾後的檔案內容] --> B[寫出原文 算 sha256]
  A --> C[去掉變動欄位 算穩定雜湊]
  B --> D[manifest.files]
  C --> D
  D --> E[sameContent 比穩定雜湊]
  E -->|沒變| F[run.mjs 寫 沒變 不推]
  E -->|有變| G[發布]
```

| 元件 | 說明 |
|---|---|
| 跳過清單 | `snapshot.mjs` 內一處常數與一個函式，決定哪個欄位在哪個檔被跳過 |
| 穩定雜湊 | 對過濾後的值深拷貝時略過清單欄位，再 `JSON.stringify` 算 sha256 |
| `sameContent` | 比檔名與穩定雜湊 |
| `run.mjs` | 不改。`unchanged` 時已寫「沒變，不推」且不發布、不寫狀態檔 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `scripts/showcase/snapshot.mjs` | 改：跳過清單、穩定雜湊、`writeSnapshot` 寫 `stable_sha256`、`sameContent` 比它 | 1 |
| `scripts/showcase/snapshot.test.mjs` | 改：加比對案例 | 1 |

### 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1186 | 不是，只是改同一個檔案。它在讀取側裁設定欄位，這一筆在 `writeSnapshot` 與 `sameContent` 加穩定雜湊，函式與值都不同 | 不用等 |

## 6. Components & Interfaces

### 6.1 穩定比對（Full Block）

| 項目 | 內容 |
|---|---|
| 跳過清單 | 單一個匯出常數。規則兩條：一、任何層級的鍵名是 `now` 或以 `as_of` 結尾，且值是字串、`Date.parse` 得出時間；二、路徑是 `/api/usage` 的檔，頂層鍵 `machine` |
| 值不是時間字串 | 不跳過（R2.5）。`now` 是數字或非時間字串，照常參與 |
| `machine` 的範圍 | 只有 `/api/usage` 頂層。`/api/usage/timeline` 的 `machine` 是歷史點，是真的資料，不跳過 |
| 穩定雜湊 | `stableSha256(path, value, isNdjson)`：一行一個事件的檔逐行處理再串接。算的是跳過後的 JSON 文字 |
| manifest | `files[path]` 多 `stable_sha256`。其餘鍵不變。`sha256` 仍是寫出原文的雜湊 |
| `sameContent` | 檔名集合相同，且每個檔 `file` 與 `stable_sha256` 相同。`generated_at` 照舊不參與（R3.3） |
| 舊狀態檔 | `last.json` 的條目沒有 `stable_sha256`：視為不同，判一次「有變」，推完新狀態就有了 |
| 狀態檔 | `run.mjs` 只存 `manifest.files`，新鍵跟著存，不用改 `run.mjs`（R3.2：沒變時不寫） |
| 掃描與頻率 | 流程不動：讀、過濾、寫暫存、整份掃描都在比對之前（R4.1–R4.3）；請求數不變（R4.4） |

邊界：同一個檔裡跳過欄位與真資料同時變，穩定雜湊因真資料不同而不同，判有變（R2.4）。

### 6.2 畫面欄位來源（4.4）

不改畫面，沒有新欄位。展示版用量頁仍讀寫出的 `machine`。

## 7. Data Models

`manifest.files[path]`：`{ file, sha256, stable_sha256 }`。多一個鍵，展示版 shim 只讀 `file`，不受影響。

## 8. System Flows

一輪：讀 → 過濾 → 寫暫存（同時算兩個雜湊）→ 整份掃描 → `sameContent` → 沒變就不推，有變才進 `MAX_PER_HOUR` 檢查與發布。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 產生器每輪一次，timer 間隔 15 分鐘，不變 |
| 一次做多少事 | 每個檔多一次記憶體內走訪，總量約 1.6 MB。不新增對控制台的請求 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 | 對到 |
|---|---|---|
| 只有 `now` 不同 | 假控制台兩輪只改 `console`、`poll` 的 `now`，`sameContent` 為真 | R1.1 |
| 只有 `as_of` 不同 | `usage` 的 `quota.graphql.as_of` 不同 | R1.2 |
| 只有 `machine` 不同 | `/api/usage` 的 `machine` 不同 | R1.3 |
| 寫出的檔帶當下值 | 第二輪檔案內容的 `now` 是新的 | R1.4 |
| 清單只在一處 | 測試匯入同一個常數 | R1.5 |
| 任務換站、用量數字、移出窗口 | 各改一處，判有變 | R2.1–R2.3 |
| 跳過欄位與真資料同時變 | 判有變 | R2.4 |
| `now` 不是時間字串 | 數字或亂字串，判有變 | R2.5 |
| 連兩輪無事件 | 用 `run.mjs` 既有測試方式，日誌有「沒變，不推」、發布未呼叫 | R3.1 |
| 沒變時狀態檔不動 | 比對狀態檔前後 | R3.2 |
| `generated_at` 不參與 | 既有測試沿用 | R3.3 |
| 掃描命中仍擋 | 既有測試沿用，沒變的輪植入機密仍回 `scan-hit` | R4.1、R4.2 |
| 上限與請求數 | 既有測試沿用 | R4.3、R4.4 |
| 舊狀態檔 | 條目沒有 `stable_sha256`，判有變 | 6.1 |

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 一塊 | 合併即生效 |
| 上線後第一輪 | 舊狀態檔沒有 `stable_sha256`，會多推一次，之後才穩定 |
| 回滾 | 還原 commit。新增的鍵舊程式碼會忽略 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 跳過清單漏欄位 | 漏的欄位讓該檔每輪判有變，退回現狀，不會壞 |
| 其他每輪都變的欄位 | 實作時用兩輪真實快照比一次，若 `now`、`as_of`、`machine` 之外還有，列進 PR 內文，不自行擴清單 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 | 6.1（跳過清單、穩定雜湊） |
| R2.1–R2.5 | 6.1（`sameContent`、邊界） |
| R3.1–R3.3 | 6.1（`sameContent`、狀態檔）；`run.mjs` 現成行為 |
| R4.1–R4.4 | 6.1（掃描與頻率） |

塊對驗收條件：只有一塊，對到 R1–R4。
