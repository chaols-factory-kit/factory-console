# 設計文件 — showcase-settings

## 1. Overview

快照產生器把 `/api/settings` 收進展示版快照，只收 `GateSettings` 的結構化欄位，拿掉 `factory_sha`，讀不到時把 `error` 換成固定字。展示版的 `SettingsContent` 不再回傳 `null`：照本機版畫出工人數、決定模式、各站開關，內容是快照裡目前選到的值，所有控制項不能操作，不畫儲存、還原，不開鬆綁確認視窗。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 快照多一支 `/api/settings`，過濾後寫出 | 改 `factory.json`、`gates.json` 的欄位或讀法 |
| 展示版設定選單畫現值、全部唯讀 | 改本機版的讀取、儲存、鬆綁確認 |
| 拿掉 `allowlist.mjs` 對 `/api/settings` 的拒收 | 改過濾規則、機密掃描、發布流程 |
| 其他畫面在有設定之後仍不開放寫入 | 改設定選單的版面 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 快照收進設定 | `allowlist.mjs` 把 `/api/settings` 從拒收改成固定讀取；`snapshot.mjs` 讀它、裁欄位、換掉 `error`，再走既有過濾；請求預算測試加一支 | 無 |
| 2 | 設定選單唯讀 | `SettingsContent.tsx` 在展示版從快照讀設定、畫出現值，控制項不能操作，不畫存檔列與確認視窗 | 1 |

第 2 塊要有第 1 塊的快照，驗證站才錄得到有內容的畫面，所以等第 1 塊。

## 4. Architecture

```mermaid
flowchart LR
  A[快照產生器] -->|GET 一次| B["/api/settings"]
  B --> C[裁欄位 換 error]
  C --> D[既有過濾與機密掃描]
  D --> E[api/settings.json]
  E --> F[展示版 shim]
  F --> G[SettingsContent 唯讀]
  F --> H[GateSettingsContext 既有]
```

| 元件 | 說明 |
|---|---|
| 快照產生器 | 多讀一支固定路徑，其餘照舊 |
| 展示版 shim | 不改。`/api/settings` 有了檔就照 manifest 回；以前找不到檔回 404 |
| `SettingsContent` | 展示版改走讀取，控制項唯讀 |
| `GateSettingsContext`、`useGateSettings` | 不改。展示版以前讀到 404 得 `null`，之後得到設定。第 11 節說明這會不會讓別處開放寫入 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `scripts/showcase/allowlist.mjs` | 改：`FIXED_PATHS` 加 `/api/settings`；`DENY_RULES` 拿掉設定那一條；註解寫新的理由 | 1 |
| `scripts/showcase/snapshot.mjs` | 改：讀到設定後裁掉 `factory_sha`、`status` 不是 `ok` 時 `error` 換固定字，再進過濾 | 1 |
| `scripts/showcase/snapshot.test.mjs` | 改：設定收進快照、不帶 `factory_sha`、`error` 換固定字、拒收清單不再有設定、請求預算上限加一 | 1 |
| `src/web/settings/SettingsContent.tsx` | 改：拿掉展示版的 `return null` 與掛上時不讀的判斷；展示版唯讀 | 2 |
| `src/web/settings/SettingsContent.test.tsx` | 改：展示版案例 | 2 |

### 跟別的規格重疊

沒有已知重疊。`push-spec.sh` 比對出來再補。

## 6. Components & Interfaces

### 6.1 快照收進設定（Full Block：碰資料、公開出去）

| 項目 | 內容 |
|---|---|
| 讀取 | `FIXED_PATHS` 加 `/api/settings`，跟其他固定路徑一起讀，不帶 `seed-factory` 參數 |
| 裁欄位 | 輸出只保留 `GateSettings` 的 `status`、`error`、`gates`、`presets`、`cells`、`preset`、`parallel`、`legacy`、`saveable`、`always_stop`、`reviewed_label`。`factory_sha` 不寫出 |
| 讀不到 | `status` 不是 `ok` 時，`error` 換成固定字 `設定讀不到`，不帶原文（原文可能含路徑與狀態碼）。不是 `ok` 時 `saveable` 也一併寫出，值照原樣 |
| 過濾 | 裁完才進 `filterValue`：每個字串過機密掃描與路徑改寫，跟其他快照檔同一套 |
| 拒收 | `DENY_RULES` 不再有 `/api/settings`。拒收清單其他三條不動 |
| 邊界 | 欄位用白名單裁（只留上面那幾個），不用黑名單拿掉 `factory_sha`：以後 `GateSettings` 多一欄，預設不公開 |

### 6.2 設定選單唯讀（Full Block：有畫面、碰設定寫入）

| 項目 | 內容 |
|---|---|
| 讀取 | 展示版掛上時讀一次，呼叫既有 `load`（`fetchSettings`），讀的是快照裡的檔 |
| 草稿 | 照本機版從讀到的值初始化 `cells`、`parallelText`；展示版沒有任何改動入口，所以草稿永遠等於快照 |
| 唯讀 | 工人數 `NumberInput` 設 `readOnly` 與 `disabled`；`SegmentedControl` 設 `disabled`；每個 `Switch` 設 `disabled`。`onChange` 在展示版不改草稿 |
| 不畫 | 存檔列（`saveRow`）在展示版不畫；`confirming` 永遠是 `false`，不掛 `LoosenDialog` |
| 不送 | 展示版 `save` 不會被呼叫（沒有按鈕）；`sendAction` 在展示版本來就 `return`（`actions/common.tsx`），shim 對非 GET 也會丟錯，兩層都擋 |
| 讀不到 | 讀檔失敗走既有的 `loadError`；快照 `status` 是 `unreadable` 走既有的「設定讀不到：{error}」，`error` 是固定字 |
| 自訂 | 快照各格對不到任何模式時，照本機版算 `currentPreset` 標「自訂」 |

畫面上畫的每個欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 工人數 | `GateSettings.parallel`（既有；`null` 時顯示空） |
| 決定模式選項與名稱 | `GateSettings.presets[].id`、`.name`、`.gates`（既有） |
| 目前選到的模式 | 由 `GateSettings.cells`、`presets` 算 `currentPreset`（既有）；`preset` 欄位快照也帶，但畫面沿用本機版的算法，不讀它 |
| 各站各格開關 | `GateSettings.gates[].id`、`.name` 與 `cells[id]`（既有） |
| 讀不懂的格 | `cells[id] === "unreadable"`（既有） |
| 讀不到的原因 | `GateSettings.error`（既有，快照裡是固定字） |

畫面要的欄位全部是既有型別裡的欄位，沒有要新增的介面。`factory_sha`、`saveable`、`always_stop`、`reviewed_label` 展示版畫面用不到。

## 7. Data Models

不新增型別。快照裡的 `api/settings.json` 是 `GateSettings` 去掉 `factory_sha`。`manifest.files` 多一筆 `/api/settings`，格式跟其他檔相同。

快照形狀比 `GateSettings` 少一欄，但前端的型別仍把 `factory_sha` 當必填。展示版畫面不讀它，所以不改型別；實作站要確認沒有展示版的路徑讀到它（第 11 節）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant S as 快照產生器
  participant API as /api/settings
  participant W as 展示版
  S->>API: GET 一次
  API-->>S: GateSettings
  S->>S: 裁欄位 換 error 過濾 掃描
  S->>W: api/settings.json 與 manifest
  W->>W: 掛上時讀一次 畫唯讀設定
```

兩個數字：

| 路徑 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 快照產生器讀設定 | 每輪快照一次（跟其他固定路徑一樣） | 讀一支 server 已經算好的 `GateSettings`，整體小於 10 KB |
| 展示版讀設定 | 頁面載入一次，不輪詢：`GateSettingsContext` 一次、`SettingsContent` 掛上時一次 | 各讀一個靜態檔 |

沒有新增計時器或輪詢。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 快照有 `api/settings.json`，manifest 有那一筆 | `snapshot.test.mjs`，用假的 API 回應 | R1.1 |
| 輸出沒有 `factory_sha`，也沒有清單以外的欄位 | 同上；回應多塞一個未知欄位，輸出不帶 | R1.2 |
| `status: unreadable` 時 `error` 是固定字，原文不出現 | 同上；原文塞路徑與狀態碼，輸出找不到 | R1.3 |
| 設定的字串過機密掃描與路徑改寫 | 同上；塞 `ghp_` 開頭字串與家目錄路徑 | R1.4 |
| 拒收清單沒有 `/api/settings`，其他三條還在 | `isDenied` 單元測試 | R1.5 |
| 請求預算：一輪快照的請求數上限加一，不隨任務數增加 | `snapshot.test.mjs` 既有預算測試調整 | R4.1 |
| 展示版畫出工人數、模式、各站開關與現值 | `SettingsContent.test.tsx`，`SHOWCASE` 為真，`load` 回快照形狀 | R2.1、2.2 |
| 模式標選取、對不到標「自訂」 | 同上 | R2.3、2.4 |
| `unreadable` 顯示固定原因字 | 同上 | R2.5 |
| 輸入框、模式、開關都 `disabled`；沒有儲存、還原 | 同上，查 DOM | R3.1、3.2 |
| 展示版不送寫入、不開確認視窗 | 同上，`save` 是 spy，嘗試操作後沒被叫、沒有確認視窗 | R3.3、3.4 |
| 展示版載入只讀設定一次、不輪詢 | 同上，數 `load` 次數，推進計時器後不增加 | R4.1 |
| 有設定之後任務頁、新任務視窗、決定頁仍不開放寫入 | 既有 `actions.test.tsx`（展示版）加一個「設定非 `null`」的案例 | R4.2 |

請求預算：快照產生器的請求數測試在 `commands.test` 裡，CI 擋得到。展示版的讀取次數用 `load` 計數測試，上限寫死為掛上一次。

## 10. Integration & Migration Notes

1. 第 1 塊先合併。它合併之後，下一輪快照產生器才會產出設定檔。
2. 第 2 塊合併時，如果線上快照還沒有設定檔，展示版讀到 404（`Removed` 形狀），走既有的 `loadError`，畫出「設定讀不到」。不會壞，等下一輪快照就有內容。
3. 沒有資料遷移。要撤回就把 `/api/settings` 放回 `DENY_RULES` 並讓 `SettingsContent` 在展示版回傳 `null`；已經發布的設定檔下一輪就不在。

## 11. Open Questions / Risks

| 風險 | 說明 | 處理 |
|---|---|---|
| 快照一旦公開就收不回 | 設定進公開頁面，歷史版本可能被存起來 | 白名單裁欄位、固定字換 `error`、整份過機密掃描；第 1 塊審查要逐行讀 |
| 其他畫面拿到設定之後開放寫入 | `GateSettingsContext` 以前在展示版得 `null`（不給改），之後得到設定 | 這些畫面已各自用 `SHOWCASE` 擋住（`Reviewed.tsx`、`NewTask.tsx`、`GateCard.tsx` 等）；第 2 塊加測試確認，漏一處就補 |
| `/api/settings` 讀失敗 | 快照產生器讀不到設定時的行為 | 照其他固定路徑的既有處理，不另做特例；實作站確認是整輪失敗還是略過，並在測試寫明 |
| 型別少一欄 | `factory_sha` 在快照裡沒有 | 展示版不讀；實作站確認沒有路徑讀到它 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 讀 `/api/settings` 寫進快照與 manifest | 6.1 讀取、第 1 塊 |
| R1.2 只收結構化欄位、不收 `factory_sha` | 6.1 裁欄位 |
| R1.3 非 `ok` 時 `error` 換固定字 | 6.1 讀不到 |
| R1.4 字串過機密掃描與路徑改寫 | 6.1 過濾 |
| R1.5 拒收清單不再列設定 | 6.1 拒收 |
| R2.1 畫出工人數、決定模式、各站開關 | 6.2 讀取、欄位表 |
| R2.2 畫出現值 | 6.2 草稿、欄位表 |
| R2.3 標出選取的模式 | 6.2 欄位表 |
| R2.4 標「自訂」 | 6.2 自訂 |
| R2.5 `unreadable` 顯示固定原因字 | 6.2 讀不到 |
| R3.1 控制項不能操作 | 6.2 唯讀 |
| R3.2 不畫儲存與還原 | 6.2 不畫 |
| R3.3 不送寫入 | 6.2 不送 |
| R3.4 不開鬆綁確認視窗 | 6.2 不畫 |
| R4.1 載入讀一次、不輪詢 | 第 8 節兩個數字、第 9 節 |
| R4.2 其他畫面仍不寫入 | 第 11 節第二列、第 9 節 |
