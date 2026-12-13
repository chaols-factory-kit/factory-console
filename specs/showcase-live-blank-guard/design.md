# 設計文件 — showcase-live-blank-guard

## 1. Overview

快照腳本（`scripts/showcase/run.mjs`）每 15 分鐘一輪，推完不看線上長什麼樣。這一筆在每一輪結束前，對線上 `index.html` 發一次 GET，回應內容是 0 位元組就在 `run.log` 寫出來並讓該輪以非零結束碼結束。檢查失敗不當成空白。不自動再推。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 每一輪（含「沒變，不推」）檢查一次線上 `index.html` | 自動再推、降頻、改 `MAX_PER_HOUR` |
| 空的：寫日誌、非零結束碼 | 新增通知通道 |
| 空變成不空：寫恢復 | 躲 CDN 快取、讀源站 |
| 檢查失敗：寫種類，不影響結果 | 新增設定項 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 線上檢查 | 新增 `live-check.mjs`（推網址、取一次、判空、讀寫上一次結果）；`run.mjs` 每輪呼叫並把結果帶進結束碼；測試 | 無 |

只有一塊：新模組很小，而且只有 `run.mjs` 會用它，切開會互相點名。

## 4. Architecture

```mermaid
flowchart LR
  A[runOnce 一輪] --> B[原本的流程 鎖 讀 過濾 掃描 發布]
  B --> C[線上檢查 取一次 index.html]
  C -->|0 位元組| D[日誌寫空白 live blank]
  C -->|有內容| E[上次是空 則寫恢復]
  C -->|連不上 逾時 非 2xx| F[日誌寫檢查失敗與種類]
  D --> G[main 以非零結束]
  E --> H[結果不變]
  F --> H
```

| 元件 | 說明 |
|---|---|
| `live-check.mjs` | 新。`liveUrl(remote)`、`checkLive({ url, fetchImpl, timeoutMs })`、讀寫 `live.json` |
| `run.mjs` | 改。原本的一輪搬進內部函式，外層在它結束之後（含各種提早 return）呼叫檢查，結果加在回傳值的 `live` 欄位 |
| `live.json` | 新。狀態目錄裡另一個檔，只存上一次檢查的結果（`blank`／`ok`）。**不寫進 `last.json`**，推送比對用的內容不受影響（R4.4） |

檢查放在原本流程之後、鎖放掉之前：同一輪最多一次，鎖保證不會兩輪同時寫 `live.json`。拿不到鎖的那一輪（`busy`）不檢查。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `scripts/showcase/live-check.mjs` | 新增 | 1 |
| `scripts/showcase/live-check.test.mjs` | 新增 | 1 |
| `scripts/showcase/run.mjs` | 改：呼叫檢查、`main()` 的失敗清單加 live blank | 1 |
| `scripts/showcase/run.test.mjs` | 改：加每輪檢查與結束碼案例 | 1 |

### 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1176 `showcase-snapshot` | 對方已完成，只是改同一支 `run.mjs`。加的是不同的東西 | 不用等 |

## 6. Components & Interfaces

### 6.1 線上檢查（Full Block）

| 項目 | 內容 |
|---|---|
| `liveUrl(remote)` | 由 `SHOWCASE_REMOTE` 推出 `https://<owner>.github.io/factory-console-snapshot/`。先過 `assertSnapshotRemote`；只認 `https://github.com/<owner>/factory-console-snapshot(.git)` 與同形狀的 ssh（`git@github.com:<owner>/...`）。推不出來回 `null`，檢查當成「檢查失敗，種類 url」，不丟例外 |
| 請求 | 只發這一個網址，GET，一輪一次。不帶權杖、不帶 header，不跟隨轉址到別的主機 |
| 逾時 | 寫死 `LIVE_TIMEOUT_MS = 15000`，用 `AbortSignal.timeout` |
| 判空 | 狀態 2xx 而且讀完的內容長度是 0 → `blank`。有內容 → `ok` |
| 檢查失敗 | 連不上 → `network`、逾時 → `timeout`、非 2xx → `http`、網址推不出 → `url`。日誌只寫種類與狀態碼，不寫回應內容 |
| `live.json` | `{ "state": "blank" \| "ok" }`。檢查失敗不改它。讀不到或壞掉當成沒有上一次 |
| 日誌 | 空：`線上 index.html 是空的（0 位元組）`；恢復（上次 `blank`、這次 `ok`）：`線上已恢復`；失敗：`線上檢查失敗 <種類>` |
| 回傳 | `{ state: "blank" \| "ok" \| "check-failed", kind? }`。`run.mjs` 放進回傳值 `live` |
| 結束碼 | `main()` 在 `live.state === "blank"` 時 `exit(1)`，否則照原本。檢查失敗不影響（R3.3） |

欄位來源（無畫面，只列介面）：`remote` 取自 `runOnce` 的參數（既有，預設 `process.env.SHOWCASE_REMOTE`）；`stateDir`、`log`、`now` 都是 `runOnce` 內既有的。

### 6.2 `run.mjs` 接線（Summary Only）

原本的流程不動，提早 return 的每一條路（`no-site`、`snapshot-failed`、`scan-hit`、`unchanged`、`rate-limited`、`push-failed`、`published`）結束後都走同一個檢查。實作上把原本的 try 區塊搬進內部函式，外層取得結果後呼叫檢查，再合併回傳。檢查本身包 try/catch，任何例外都轉成 `check-failed`，不改原結果（R3.2）。

## 7. Data Models

| 檔 | 內容 |
|---|---|
| `live.json`（新，狀態目錄） | `{ "state": "blank" \| "ok" }` |
| `last.json` | 不變 |

## 8. System Flows

一輪：原本流程 → 檢查一次 → 寫日誌 → 回傳。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 每 15 分鐘一輪，每輪最多一次（timer 決定，非畫面輪詢） |
| 一次做多少事 | 一個 GET 小檔加讀寫一個 `live.json`。對控制台的請求數不變（R4.3） |

## 9. Testing Strategy

| 測試 | 內容 |
|---|---|
| `live-check.test.mjs` | `liveUrl` 推網址（https、ssh、`.git`、不合形狀回 `null`）；0 位元組判 `blank`；有內容判 `ok`；連不上、逾時、404／500 判 `check-failed` 且種類對；日誌不含內容；`blank`→`ok` 寫恢復，`check-failed` 不改 `live.json` |
| `run.test.mjs`（加） | `unchanged` 那一輪照樣檢查；`published` 那一輪檢查；`busy` 不檢查；空白時回傳 `live.state === "blank"` 而且沒有再呼叫 `publish`；檢查失敗時原狀態與回傳不變 |
| **請求預算** | 注入計數的 `fetchImpl`：跑一輪，數到的請求恰好 1 次且網址就是推出的那一個；`snapshot` 的請求數與沒加檢查時相同。上限寫死，超過就紅。跑在 `commands.test` 裡 |
| 結束碼 | `main()` 的判斷抽成可測的小函式，`blank` 回失敗，`check-failed` 與 `ok` 不失敗 |

## 10. Integration & Migration Notes

不用 migration，不新增設定項。第一次跑時沒有 `live.json`，當成沒有上一次；線上就算是空的也只寫「空的」，不寫恢復。上線後 `journalctl` 與服務狀態看得到。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 部署中途的瞬間空白也會回報 | 照 requirements 的建議（不等第二輪）。太吵就改成連兩輪，要多存一個計數，改 `live.json` |
| 快取住時，下一輪可能仍讀到空的 | 不躲快取是故意的：看的是使用者實際拿到的那一份 |
| 非 github.com 的 remote | `liveUrl` 回 `null`，每輪寫「檢查失敗 url」。要另有網址就加設定項，另開任務 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2 | 6.1 請求與判空；6.2 每條路都走檢查 |
| R1.3 | 6.1 `liveUrl` 與只發一個網址 |
| R1.4 | 6.1 一輪一次；9 請求預算 |
| R1.5 | 6.1 `LIVE_TIMEOUT_MS` |
| R2.1、R2.2 | 6.1 日誌與結束碼 |
| R2.3 | 6.2 檢查只回報，不呼叫 `publish`；9 測試 |
| R2.4 | 6.1 `live.json` 與恢復日誌 |
| R2.5 | 6.1 日誌只寫種類與狀態碼 |
| R3.1 | 6.1 檢查失敗 |
| R3.2 | 6.2 包 try/catch、不改原結果 |
| R3.3 | 6.1 結束碼 |
| R4.1、R4.2 | 6.2 原本流程不動 |
| R4.3 | 8 請求數不變 |
| R4.4 | 4 與 7：另存 `live.json` |
