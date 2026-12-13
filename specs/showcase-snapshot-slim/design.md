# 設計文件 — showcase-snapshot-slim

## 1. Overview

快照產生器（`scripts/showcase/snapshot.mjs`）現在對每一筆任務各打一次 `/api/tasks/<編號>`，一輪約 `N + 30` 個請求，每筆約 11 秒。這一筆改成：只打一次 `/api/tasks`，在本機把 `tasks` 陣列的每一筆拆成 `api/tasks~<編號>.json`；不再讀容器、通知、版本；用量與額度照舊讀。一輪的請求數變成固定的幾十個，不隨任務筆數增加。

這是 `specs/showcase-snapshot/`（#1018）的增量。廠主決定該目錄維持原樣，所以被改掉的條目列在 requirements 的對照表，這裡只寫差異。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 拆檔取代逐筆讀 | 改過濾規則與機密掃描 |
| 拿掉容器、通知、版本 | 改控制台 `/api/tasks/<編號>` 的速度 |
| 用量、額度維持放出 | 改 `publish.mjs`、`run.mjs`、timer |
| 路線圖隨每筆任務檔放出 | 啟用 timer |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 快照讀取改版 | `allowlist.mjs` 拿掉通知、版本；`snapshot.mjs` 拿掉逐筆讀與容器讀、改成拆檔；請求預算測試改成固定上限 | 無 |
| 2 | 展示版前端對照 | 確認展示版對拿掉的三類資料顯示「展示版不提供」、任務詳情頁用拆出的檔就看得到路線圖 | 1 |

只有兩塊，因為改動集中在一支腳本與它的測試。第 2 塊只在驗證前端對新快照的行為，必要時才改前端。

## 4. Architecture

```mermaid
flowchart LR
  A[快照產生器] -->|GET 一次| B["/api/tasks"]
  A -->|GET 固定幾十支| C[其他 API]
  B --> D[本機拆成每筆一檔]
  C --> E[過濾]
  D --> E
  E --> F[機密掃描]
  F --> G[發布 不改]
```

| 元件 | 說明 |
|---|---|
| 快照產生器 | 只改讀取那一段，過濾、掃描、輸出格式、發布都不動 |
| 控制台 | 不改 |
| 展示版 | `shim.ts` 找不到檔就回 404 與 `Removed` 形狀，既有行為，容器、通知、版本因此自動變成「展示版不提供」 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `scripts/showcase/allowlist.mjs` | 改：`FIXED_PATHS` 拿掉 `/api/version` 與 `/api/notifications?tab=all`，其餘不動；註解寫明廠主 2026-12-13 的決定 | 1 |
| `scripts/showcase/snapshot.mjs` | 改：拿掉逐筆 `/api/tasks/<n>` 讀取與容器讀取、`REQUEST_SLACK` 預算邏輯與 `skippedContainers`；改成從 `/api/tasks` 拆檔 | 1 |
| `scripts/showcase/snapshot.test.mjs` | 改：請求預算測試、不讀容器通知版本的測試、拆檔測試 | 1 |
| `scripts/showcase/seed-snapshot.mjs` | 改：若它仰賴逐筆讀或容器，跟著改 | 1 |
| `scripts/seed-verify.mjs` | 視需要改：它提到容器或通知時對齊 | 1 |
| `src/web/showcase/shim.test.ts` | 視需要改：加容器、通知、版本找不到檔的案例 | 2 |

### 跟別的規格重疊

實作前由 `push-spec.sh` 比對；有重疊的編號寫在這裡。

## 6. Components & Interfaces

### 6.1 快照讀取改版（Full Block）

碰資料外放範圍，所以寫到介面。

**讀取。** 固定要讀的路徑 `FIXED_PATHS` 之後只剩：`/api/console`、`/api/load`、`/api/poll`、`/api/tasks`、`/api/relations`、`/api/glossary`、`/api/block-help`、`/api/specs`、`/api/dispatch`、`/api/usage`、`/api/usage/reports`、`/api/usage/timeline`、`/api/usage/weekly`、`/api/usage/where`、`/api/quota`、`/api/standing/runs`，共 16 支，加 `/api/specs/<name>` 每個規格一支（規格數 `S`，目前約 124，不隨任務數增加）。

| 變動 | 對到 |
|---|---|
| 不再呼叫 `get("/api/tasks/<n>")` | Req 1 第 2 條 |
| 不再呼叫 `get("/api/tasks/<n>/containers")` | Req 3 第 1 條 |
| `FIXED_PATHS` 不含 `/api/notifications?tab=all`、`/api/version` | Req 3 第 2、3 條 |
| `/api/usage*`、`/api/quota` 保留在 `FIXED_PATHS` | Req 4 第 1 條 |

**拆檔。** 讀到 `/api/tasks` 的回應後，對 `tasks` 陣列每一筆 `t`：

| 步驟 | 內容 |
|---|---|
| 檢查 | `t.number` 不是整數就丟 `SnapshotError`，這一輪不寫輸出、不發布（Req 1 第 4 條，沿用現有檢查） |
| 放進結果 | `raw.set("/api/tasks/<t.number>", t)`。`t` 就是該任務的完整版，`line.stations`、`line.edges` 在裡面（Req 2 第 1、2 條） |
| 過濾 | 照 #1018，用 `filterValue(t, "/api/tasks/<n>", ctx)`，所以過濾與機密掃描跟逐筆讀時一樣（Req 1 第 6 條） |
| 檔名 | 照 `fileNameFor("/api/tasks/<n>")`，仍是 `api/tasks~<n>.json`，展示版前端與 `manifest.files` 的鍵不變（Req 1 第 3 條，未答題 2） |
| 保留 `/api/tasks` 本身 | 清單檔 `api/tasks.json` 照舊輸出，產線頁讀它 |

沒有路線圖的任務：拆出的那筆不帶 `line`，展示版對缺少的資料用既有的 `Removed` 處理，不是空白（Req 2 第 4 條，見第 11 節）。

**請求預算。** 一輪的請求數 = `FIXED_PATHS` 的 16 + `/api/specs/<name>` 的 `S`，**不含 `N`**（Req 1 第 5 條）。`REQUEST_SLACK` 與容器預算邏輯、`skippedContainers` 拿掉。

**錯誤處理。** 沿用：任何一支讀取失敗中止整輪；用量與額度任一支失敗也一樣（Req 4 第 3 條）。

**每個畫面欄位從哪來**（4.4）：這一塊沒有新畫面。任務詳情頁要的欄位（走過的站、退回次數）來自既有型別 `Task` 的 `line`（`Line`、`StationView`，`src/shared/model.ts`），資料來源從「`/api/tasks/<n>` 的回應」變成「`/api/tasks` 的同一筆」，型別不變。

### 6.2 展示版前端對照（Summary Only）

不預期改前端。這一塊的工作是確認三件事，不成立才改：

| 確認什麼 | 不成立時 |
|---|---|
| `shim.ts` 對容器、通知、版本的請求回 404 與 `Removed`，畫面顯示「展示版不提供」而不報錯、不空白（Req 3 第 4 條） | 補在對應元件，用 `Removed.tsx` |
| 任務詳情頁從 `tasks~<n>.json` 畫出路線圖，已關掉的任務也有（Req 2 第 3 條） | 查是詳情頁讀了不在列表裡的欄位；補進拆檔，不改前端的讀法 |
| 用量與額度畫面可瀏覽（Req 4 第 4 條） | 照現狀；它們本來就在快照裡 |

| 畫面欄位 | 來源 |
|---|---|
| 頂端列的鈴鐺、版本 | 既有。對應的 API 在展示版回 404 與 `Removed`，由 `shim.ts` 處理 |

### 深度表

| 塊 | 深度 |
|---|---|
| 1 快照讀取改版 | Full Block（決定哪些資料外放） |
| 2 展示版前端對照 | Summary Only |

## 7. Data Models

不新增。快照格式（`manifest.json`、`api/<編碼路徑>.json`）與 `Removed` 形狀照 #1018 第 7 節。唯一的變化：`manifest.files` 不再有 `/api/version`、`/api/notifications?tab=all`、`/api/tasks/<n>/containers` 的鍵（Req 3 第 5 條）。`/api/tasks/<n>` 的鍵還在，值是拆出來的。

## 8. System Flows

一輪的順序不變：讀鎖 → 讀 API → 過濾 → 寫輸出目錄 → 機密掃描 → 比對上次 → 頻率檢查 → 發布 → 更新狀態檔。差在「讀 API」那一步。

| 被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 快照產生器 | timer 每 15 分鐘 | 對本機控制台打 `16 + S` 個 GET，其中 `/api/tasks` 一個、約 24 MB，一次拆出 `N` 個檔（`N` 約 550，只在本機寫檔，不發請求）。之前是 `N + 30` 個請求，每個約 11 秒 |
| 展示版前端 | 頁面載入時一次 | 不變 |

寫不出一輪總秒數：`/api/tasks` 與 `/api/specs/<name>` 每支各要多久，要實測。列進第 11 節。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 只打一次 `/api/tasks`、不打 `/api/tasks/<n>`（Req 1.1、1.2） | 假 `fetch` 記每次呼叫的路徑，斷言 `/api/tasks` 一次、沒有符合 `/api/tasks/<數字>` 的 |
| 拆檔（Req 1.3） | 假 `/api/tasks` 回 3 筆，斷言 `manifest.files` 有 `/api/tasks/<n>` 三個鍵，檔名同 `fileNameFor` |
| 缺編號就不推（Req 1.4） | 有一筆沒有 `number`，斷言丟 `SnapshotError`、輸出目錄沒被寫 |
| **請求預算**（Req 1.5） | 同一份假 `fetch` 數請求；`N` 為 3 與 300 時請求數相同，且不超過寫死的上限。跑在 `commands.test`，超過就紅 |
| 路線圖（Req 2.1、2.2、2.4） | 一筆已關掉、有 `line`；一筆沒有 `line`。斷言前者的檔含 `line.stations` 與 `line.edges`，後者不報錯 |
| 不讀容器、通知、版本（Req 3.1、3.2、3.3、3.5） | 斷言沒有呼叫那三類路徑、`manifest.files` 沒有那三類鍵 |
| 用量與額度（Req 4.1、4.3） | 斷言六支都被讀；其中一支回 500 時整輪中止、`publish` 沒被呼叫 |
| 過濾與掃描（Req 1.6、4.2） | 在拆出的任務檔與用量檔各塞 `ghp_` 字串，斷言被欄位級掃描移除 |
| 展示版對不放的資料（Req 3.4、2.3、5.2） | `shim.test.ts` 對容器、通知、版本的 GET 斷言回 404 與 `Removed`；任務詳情頁以拆出的檔渲染，斷言有路線圖 |
| 舊測試 | `snapshot.test.mjs` 裡依賴逐筆讀、容器預算的案例改寫或刪掉 |

## 10. Integration & Migration Notes

上線順序：1 → 2。`factory-console-snapshot.timer` 在這一筆上線之前不啟用（任務內文），上線後由廠主決定。正式環境現有的 `dist/showcase` 是 2026-12-13 手動建的，下一輪自然被換掉，不用另外處理。

## 11. Open Questions / Risks

| 項目 | 狀態 |
|---|---|
| `/api/tasks` 列表裡每一筆是否與 `/api/tasks/<n>` 完全相同 | 任務內文說一樣（廠主與分辨站查過）。實作站第一步就用本機實際回應比對一筆，不一樣就停下來回報，不要自己補欄位 |
| 一輪實際要幾分鐘 | 還不知道。`/api/tasks` 約 24 MB、`/api/specs/<name>` 約 124 支，每支要多久沒有數字。驗證時量，timer 的 15 分鐘夠不夠是上線後的事 |
| 沒有路線圖的任務在展示版的樣子 | 預期是「展示版不提供」，要在驗證時確認前端不是空白 |
| 用量與額度放出去難撤銷 | 已是廠主明講的決定，過濾與掃描照 #1018，不在這一筆重新判 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 `/api/tasks` 只一次 | 6.1 讀取、拆檔 |
| 1.2 不打 `/api/tasks/<編號>` | 6.1 讀取 |
| 1.3 拆檔、檔名同 #1018 | 6.1 拆檔 |
| 1.4 缺編號不推 | 6.1 拆檔、錯誤處理 |
| 1.5 請求數不隨筆數增加 | 6.1 請求預算 |
| 1.6 過濾與掃描 | 6.1 拆檔「過濾」 |
| 2.1 帶路線圖 | 6.1 拆檔「放進結果」 |
| 2.2 已關掉的仍帶 | 6.1 拆檔「放進結果」 |
| 2.3 詳情頁顯示走過的站 | 6.2 |
| 2.4 沒有路線圖顯示不提供 | 6.1 拆檔、6.2 |
| 3.1 不讀容器 | 6.1 讀取 |
| 3.2 不讀通知 | 6.1 讀取 |
| 3.3 不讀版本 | 6.1 讀取 |
| 3.4 前端顯示不提供 | 6.2 |
| 3.5 快照不含三類檔 | 第 7 節 |
| 4.1 讀用量與額度 | 6.1 讀取 |
| 4.2 先過濾掃描 | 6.1 拆檔、第 9 節 |
| 4.3 失敗不推 | 6.1 錯誤處理 |
| 4.4 可瀏覽 | 6.2 |
| 5.1 其他 API 照舊 | 6.1 讀取（清單未縮減） |
| 5.2 三個畫面不連 API | 6.2、第 9 節 |

塊對驗收條件：第 1 塊對 Req 1、2.1、2.2、3.1–3.3、3.5、4.1–4.3、5.1；第 2 塊對 2.3、2.4、3.4、4.4、5.2。每一塊都有對到。
