# 設計文件 — showcase-snapshot-window

## 1. Overview

快照產生器（`scripts/showcase/snapshot.mjs`）現在把 `/api/tasks` 整份寫成 `api/tasks.json`，又把每一筆拆成 `api/tasks~<編號>.json`，同樣的資料存兩份，而且全部任務都放，連很久以前關掉的。位址掃描（`scripts/showcase/scan.mjs`）對 `/home/` 後面接什麼都命中，工人跑過的搜尋指令因此讓快照永遠推不出去。

這一筆做三件事：

1. 只放開著的任務與 24 小時內關掉的任務。
2. 不再寫 `api/tasks.json`，`manifest.files` 也不列 `/api/tasks`。
3. `/home/` 要接著像使用者名稱的字才命中。

這是 #1169（`specs/showcase-snapshot-slim/`）的增量。那個目錄維持原樣，這裡只寫差異。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 窗口只在快照產生器內套用 | 改控制台 `/api/tasks` 的回應 |
| 拿掉 `api/tasks.json` | 改過濾規則與機密掃描 |
| `/home/` 放窄 | 放寬 `127.0.0.1`、`localhost` |
| 窗口外編號在其他檔裡照舊 | 啟用 `factory-console-snapshot.timer` |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 位址掃描放窄 | `scan.mjs` 的 `LOCAL_ADDRESS` 改樣式；`build.test.ts` 與 `snapshot.test.mjs` 加案例 | 無 |
| 2 | 快照窗口與拿掉 `tasks.json` | `snapshot.mjs` 套窗口、不寫 `/api/tasks`；`allowlist.mjs` 註解；測試對齊；確認展示版沒有頁面讀 `api/tasks.json` | 無 |

兩塊改的檔案不同、互不點名對方新增的東西，可以並行。第 1 塊先做完的話，第 2 塊上線後的第一輪就推得出去，但不是必要的順序。

## 4. Architecture

```mermaid
flowchart LR
  A[快照產生器] -->|GET 一次| B["/api/tasks"]
  B --> C[窗口：開著加 24 小時內關掉]
  C --> D[每筆一檔 tasks~編號]
  C --> E[load 與 poll 的清單收窄]
  F[其他 API] --> G[過濾]
  D --> G
  E --> G
  G --> H[機密與位址掃描]
  H --> I[發布 不改]
```

| 元件 | 說明 |
|---|---|
| 快照產生器 | 讀 `/api/tasks` 一次，套窗口，只把窗口內的寫出去。`/api/tasks` 本身不寫 |
| 位址掃描 | 只改 `/home/` 那一段的樣式 |
| 展示版 | `shim.ts` 找不到檔就回 404 與 `Removed` 形狀，窗口外任務因此顯示「展示版不提供」，不用改 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `scripts/showcase/scan.mjs` | 改：`LOCAL_ADDRESS` 的 `/home/` 改成後面要接使用者名稱字元 | 1 |
| `src/web/showcase/build.test.ts` | 改：加 #1024、#1025 的搜尋指令不命中的案例，既有三筆植入字串照樣命中 | 1 |
| `scripts/showcase/snapshot.mjs` | 改：窗口判斷；`/api/tasks` 不進寫出的檔；`load`、`poll` 清單收窄 | 2 |
| `scripts/showcase/allowlist.mjs` | 改：`FIXED_PATHS` 的 `/api/tasks` 註解寫明只讀不寫 | 2 |
| `scripts/showcase/snapshot.test.mjs` | 改：窗口、拿掉 `tasks.json`、請求數、`removed` 路徑的測試 | 2 |
| `src/web/showcase/shim.test.ts` | 改：manifest 不含 `/api/tasks` 的案例 | 2 |
| `scripts/showcase/seed-snapshot.mjs` | 視需要改：若它寫 `tasks.json` 就跟著拿掉 | 2 |

### 跟別的規格重疊

實作前由 `push-spec.sh` 比對；有重疊的編號寫在這裡。

## 6. Components & Interfaces

### 6.1 位址掃描（Full Block）

| 項目 | 內容 |
|---|---|
| 樣式 | `LOCAL_ADDRESS` 仍是單一個匯出的 `RegExp`（`g` 旗標）。`/home/` 那一支改成 `/home/` 後面緊接一個英數或底線，再接任意個英數、`.`、`_`、`-` |
| 命中 | `/home/ucnsa`、`/home/someone/x` |
| 不命中 | `/home/` 後面是 `"`、`\`、`\|`、空白或字串結尾。掃描讀的是 JSON 檔文字，所以 `/home/\"` 的反斜線也在這一類 |
| 其餘 | `127.0.0.1`、`localhost` 的樣式與 `"localhost" or empty` 的例外不動 |
| 共用 | `build.test.ts` 已經匯入 `scan.mjs` 的 `scanAddresses`，維持匯入，不另寫一份 |
| 日誌 | `describeHits` 不動，仍不寫命中的內容 |

邊界：`/home/` 後面接 `.` 或 `-` 開頭的字（例如 `/home/.cache`）不算像使用者名稱，第一個字元限英數與底線。真的使用者家目錄一定從英數開頭，`/home/.x` 在實務上不是路徑。

### 6.2 快照窗口（Full Block）

| 項目 | 內容 |
|---|---|
| 輸入 | `/api/tasks` 的 `tasks` 陣列、讀取當下的時間 |
| 現在 | 讀完 `/api/tasks` 後取一次 `Date.now()`，整輪同一個值。測試用既有的 `now` 注入方式，沒有就加一個選項 |
| 判斷 | `state` 不是 `closed`：放。`closed` 且 `closed_at` 解析得出時間且 `現在 − closed_at ≤ 24 小時`：放。其餘：不放 |
| 沒有關閉時間 | `closed` 而 `closed_at` 缺或解析不出：不放 |
| 沒有編號 | 照舊丟 `SnapshotError`，這一輪不推。這一條在窗口判斷之前檢查，所以窗口外的那一筆沒編號也一樣擋 |
| 輸出 | 窗口內每一筆放進 `raw` 的 `/api/tasks/<編號>`，內容照舊完整。`/api/tasks` 本身讀了但**不放進 `raw`**，所以 `files` 與 `manifest.files` 都沒有它 |
| `load`、`poll` | 兩者的任務清單只留窗口內的編號。實作時先讀這兩支的回應形狀，只動清單欄位，別的欄位不動 |
| 其他檔 | `relations`、`specs` 等不改寫（Requirement 1 第 6 條） |
| 請求數 | 對 `/api/tasks` 仍一次（Requirement 2 第 5 條） |

`removed` 的路徑會變：以前有 `/api/tasks#tasks[0].body`，現在 `/api/tasks` 不寫，那一類只剩 `/api/tasks/<編號>#…`。

### 6.3 展示版前端（Summary Only）

grep 展示版的程式（`src/web/showcase/`、`src/web/` 的資料讀取），沒有頁面直接 GET `/api/tasks`；`NewTask.tsx` 的 `/api/tasks` 是 POST，展示版的 shim 本來就擋所有非 GET。實作時再確認一次，若找到讀取的頁面，照 Requirement 2 第 4 條改讀 `load.json` 或 `tasks~<編號>.json`。

### 6.4 畫面欄位來源（4.4）

這一筆不改畫面，沒有新欄位。窗口外任務在清單裡少了，詳細頁走既有的 404 與 `Removed` 路徑。

## 7. Data Models

不新增型別。窗口判斷只讀任務既有的 `state` 與 `closed_at`（`src/server/notify/derive.ts` 已經這樣讀 `closed_at`）。`manifest` 的形狀不變，只是少一個鍵。

## 8. System Flows

一輪：讀固定路徑 → 讀 `/api/tasks`（一次）→ 套窗口 → 窗口內每筆放進 `raw` → 收窄 `load`、`poll` 的清單 → 讀規格 → 過濾 → 寫暫存 → 整份掃描 → 比上次 → 換掉。

| 數字 | 值 |
|---|---|
| 多久被叫一次 | 產生器每輪一次，timer 的間隔（未啟用，不變） |
| 一次做多少事 | 一次 `/api/tasks`、幾十支固定路徑、每個規格一支，不隨任務筆數增加。窗口判斷是對陣列跑一次，O(任務數) 的記憶體內運算 |

這一筆讓快照變小（目標是拿掉約 19 MB 的 `tasks.json` 與大部分已關掉任務的檔），不新增輪詢。

## 9. Testing Strategy

| 測什麼 | 怎麼測 | 對到 |
|---|---|---|
| 開著的放 | 假控制台一筆 open，輸出有它 | R1.1 |
| 24 小時內放、剛好 24 小時放、超過不放 | 注入 `now`，三筆 closed 各差 1 小時、24 小時、24 小時加 1 秒 | R1.2、R1.4 |
| 沒有關閉時間不放 | closed 且無 `closed_at` | R1.3 |
| `load`、`poll` 清單 | 窗口外編號不在輸出 | R1.5 |
| 其他檔不改寫 | `relations` 裡窗口外編號仍在 | R1.6 |
| 窗口內完整 | `line.stations[].trace` 與 `line.edges` 逐項相等 | R1.7 |
| 過濾與機密掃描 | 既有測試沿用，窗口內植入的機密仍被拿掉並進 `removed` | R1.8 |
| 沒編號擋整輪 | 既有測試沿用 | R1.9 |
| 沒有 `tasks.json` | `files` 與 `manifest.files` 都不含 `/api/tasks`；寫出的目錄沒有 `tasks.json` | R2.1、R2.2 |
| 展示版載入 | `shim.test.ts` 用不含 `/api/tasks` 的 manifest，詳細頁與清單可讀 | R2.3 |
| 請求數 | 既有請求預算測試，`/api/tasks` 一次 | R2.5 |
| 掃描 | 見下 | R3 |

位址掃描的測試：`/home/ucnsa`、`/home/someone/x`、`http://localhost:4870`、`127.0.0.1` 命中；`grep -rlE "127\.0\.0\.1|<local>|/home/" dist/showcase`（以 JSON 字串形式，`/home/` 後面是 `\"`）對 `/home/` 那一段不命中；`/home/` 接 `|` 或結尾不命中；`"localhost" or empty` 仍被放過。

請求預算：沿用 #1169 的測試，把「load、poll、tasks 三個檔」那一條改成 load、poll 與窗口內的任務檔，上限不放寬。

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 兩塊獨立 | 任一順序合併，CI 都綠 |
| 上線 | 合併即生效，沒有 migration。timer 仍未啟用，上線後由廠主決定 |
| 回滾 | 還原 commit 即可，快照每輪重算 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `load`、`poll` 的清單欄位 | 回應形狀要實作時讀。`load` 是一行一個事件。若事件裡的任務清單不容易按編號收窄，退一步：只收窄能收窄的欄位，並在 PR 內文寫明哪裡沒收 |
| 窗口外任務在別的檔裡仍有編號 | 照 Requirement 1 第 6 條不處理，所以那些檔裡的標題文字仍在快照裡，過濾與掃描照舊守 |
| 時鐘 | 24 小時用快照產生器所在機器的時間與 GitHub 的 `closed_at` 比，兩邊時間差在分鐘級，不影響 24 小時的判斷 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.4、R1.7–R1.9 | 6.2 |
| R1.5 | 6.2（`load`、`poll`） |
| R1.6 | 6.2（其他檔） |
| R2.1、R2.2、R2.5 | 6.2（輸出） |
| R2.3、R2.4 | 6.3 |
| R3.1–R3.6 | 6.1 |

塊對驗收條件：6.1 對 R3；6.2 對 R1、R2；6.3 對 R2.3、R2.4。每一塊都有對到，沒有多出來的。
