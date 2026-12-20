# 技術設計 — mobile-new-task-gate-mode

## 1. Overview

手機新任務頁（`MobileNewTask`）加「決定模式」：照預設，或這筆另外設一個模式。做法與電腦版 `NewTask` 一致：另外設時只帶一個模式標籤，放掉關卡時先確認。server 不改，用的還是 `POST /api/tasks`，它本來就收 `labels`。電腦版不動。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 手機能選決定模式；選了放掉關卡的模式先確認；讀不到工廠設定時照樣能開任務 |
| Non-Goals | 電腦版改動、說明文字、狀態標籤與其他標籤、改工廠預設（理由見 requirements 的「不包含」） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 手機新任務的決定模式 | 在 `MobileNewTask` 加決定模式選項、模式按鈕、放掉關卡的頁內確認，與對應樣式 |

只有一塊：改動集中在一個元件與它的樣式，拆開沒有一塊能單獨看到畫面。

## 4. Architecture

```mermaid
flowchart LR
  App[App] --> Ctx[GateSettingsContext]
  Ctx --> MNT[MobileNewTask]
  MNT --> Rel[releasedGates]
  MNT --> API[POST /api/tasks]
```

| 節點 | 說明 |
|---|---|
| GateSettingsContext | App 最外層已提供，手機頁讀得到（`MobileGatePage` 已在用） |
| releasedGates | `src/shared/effective.ts`，電腦版已在用，算出選的模式比現在放掉哪幾關 |
| POST /api/tasks | 電腦版已在用，收 `{ title, body, labels? }`。前端只走 `sendAction`，同源、不持有憑證 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/mobile/MobileNewTask.tsx` | 改：加決定模式、模式按鈕、確認 | 1 |
| `src/web/mobile/mobile.css` | 改：加決定模式與確認的樣式 | 1 |
| `src/web/mobile/MobileNewTask.test.tsx` | 改：加測試，既有測試要仍綠 | 1 |

## 6. Components & Interfaces

### 6.1 手機新任務的決定模式（Full Block）

畫面的每個欄位與來源：

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 標題、內文 | 本頁既有 state |
| 兩個選項「照預設」「這筆另外設」 | 本頁 state `mode`（`"default"` 或 `"own"`） |
| 現在的預設是哪個模式 | `useGateSettingsContext()` 的 `GateSettings`：`preset` 對到 `presets` 裡的 `name`，找不到寫「自訂」。與 `NewTask.tsx` 同一種算法 |
| 四顆模式按鈕 | `GateSettings.presets`，每顆的名稱是 `name`，送出的值是 `label` |
| 選中的模式 | 本頁 state `chosen`（`label` 或 null），按鈕用 `aria-pressed` |
| 放掉哪幾關 | `releasedGates(usable.cells, preset.gates)`（`src/shared/effective.ts`），關卡名稱用 `GateSettings.gates` 的 `name` |
| 照樣停的 | `GateSettings.always_stop` |
| 送出中、已開出、失敗 | 沿用本頁既有的 `sendAction` 的 `onPending`、`EventResult`、`SendStatus` |

`GateSettings` 讀不到的判斷：`settings === null` 或 `status !== "ok"`，與 `NewTask.tsx` 相同，記作 `usable === null`。

行為：

| 情況 | 結果 |
|---|---|
| `usable === null` | 不畫決定模式。送出只帶 `{ title, body }` |
| 選「照預設」 | 送出只帶 `{ title, body }` |
| 選「這筆另外設」 | 展開四顆按鈕；沒選之前開任務按鈕停用 |
| 選了某一個 | 送出 `{ title, body, labels: [chosen] }`，只有一個標籤，不帶狀態標籤 |
| 從另外設改回照預設 | 清掉 `chosen` |
| 按開任務而 `released` 不空 | `asking = true`，顯示頁內確認，**這時不呼叫 `sendAction`** |
| 確認按確定 | `asking = false`，送出一次 |
| 確認按取消 | `asking = false`，不送出，標題、內文、已選的模式不動 |
| `released` 是空的 | 不顯示確認，直接送出 |
| 成功 | 清空標題與內文，`mode` 回 `default`、`chosen` 清空，顯示已開出 |
| 失敗 | 顯示送出失敗與原因，標題、內文、`mode`、`chosen` 維持 |
| 版面 | 選項、模式按鈕、確認的兩顆按鈕 `min-height: 44px`；模式按鈕兩顆一排；確認兩顆並排；長字 `overflow-wrap: anywhere` |

確認不重用 `LoosenDialog`：它是電腦版置中的視窗（`loosen-backdrop`），手機沒有那種視窗。手機用頁內一塊，沿用 `mobile-actions` 跑派工的頁內確認寫法。算「放掉哪幾關」與「代價文字」時，**要重用** `releasedGates` 與 `costOf`（`src/web/settings/costs.ts`），不要複製一份，兩邊的話才會一致。

不重用 `NewTask.tsx`：它帶標題列、說明文字與 `reloadPage`，手機頁一律不要，也不動它。

## 7. Data Models

不新增。用到的型別都已存在：`GateSettings`、`EventResult`。`POST /api/tasks` 的 `labels` 已是選填。

## 8. System Flows

廠主填標題與內文 → 選決定模式 → 按開任務 → 若放掉關卡先確認 → `POST /api/tasks`（帶或不帶一個模式標籤）→ server 開任務 → 回 `EventResult` → 顯示已開出或失敗。

頻率與成本（4.6）：

| 路徑 | 多久一次 | 一次做多少事 |
|---|---|---|
| 決定模式的選擇與確認 | 沒有輪詢、沒有計時器，只有按的時候 | 在記憶體裡算 `releasedGates`，不讀檔、不打請求 |
| 送出 | 按開任務（或確認按確定）時一次 | 一次 `POST /api/tasks` |
| 工廠設定 | 沿用 App 既有那一份，不新增讀取 | 零 |

## 9. Testing Strategy

| 範圍 | 測試 |
|---|---|
| 顯示 | 設定讀得到時，有兩個選項、預設選「照預設」、寫出現在的預設模式；選另外設才出現四顆按鈕 |
| 不能送 | 選另外設而沒選模式，開任務按鈕停用；空標題仍停用 |
| 照預設 | 送出的 body 恰好是 `{ title, body }`，沒有 `labels` 欄位 |
| 另外設 | 送出帶 `labels` 且只有選的那一個，不含狀態標籤 |
| 改回照預設 | 清掉已選，之後送出不帶 `labels` |
| 確認 | 放掉關卡：按開任務後出確認、列出關卡名稱、`sendAction` 零次呼叫；確定後恰一次；取消後零次且標題、內文、已選維持；沒放掉：不出確認直接送一次 |
| 讀不到設定 | 不畫決定模式；仍可只用標題與內文送出，不帶 `labels` |
| 既有行為 | 送出中、已開出並回到照預設、失敗保留欄位與模式，既有測試仍綠 |
| 樣式 | 讀 `mobile.css`，斷言選項、模式按鈕、確認按鈕 `min-height: 44px` 與 `overflow-wrap: anywhere`（沿用既有 `MobileNewTask.test.tsx` 讀 CSS 的寫法） |
| 請求預算 | 頁面掛載後用假計時器推進 60 秒，`/api/tasks` 零次請求；選模式與確認取消的過程中也是零次 |
| 桌面不變 | `NewTask` 既有測試不改且仍綠 |

驗證站證據：手機寬度下選另外設、選模式、放掉關卡的確認出現、確定後開任務成功、讀不到設定時不顯示。實作站只寫上面測試看得到的那一半。

## 10. Integration & Migration Notes

單一塊，合併即上線。沒有資料搬移、沒有新環境變數、不改 server。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 預覽的 seed 模式 | `POST /api/tasks` 在 seed 模式下的行為沿用電腦版，不在這一筆改。工廠設定在預覽裡讀得到與否，驗證站看到什麼就錄什麼 |
| 兩邊的放掉判斷不一致 | 靠重用 `releasedGates` 避免；實作站不要自己寫一份比較 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 兩個選項、預設照預設 | 6.1 欄位表、行為表 |
| R1.2 寫出現在的預設 | 6.1 欄位表（現在的預設） |
| R1.3 列出四個模式 | 6.1 欄位表（四顆模式按鈕） |
| R1.4 沒選模式不能按 | 6.1 行為表（選另外設） |
| R1.5 照預設只送標題與內文 | 6.1 行為表（選照預設） |
| R1.6 帶一個模式標籤、不帶狀態標籤 | 6.1 行為表（選了某一個） |
| R1.7 改回照預設清掉 | 6.1 行為表 |
| R1.8 44 像素 | 6.1 版面 |
| R2.1 放掉關卡先確認、不送出 | 6.1 行為表（按開任務而 `released` 不空） |
| R2.2 確定送出一次 | 6.1 行為表（確認按確定） |
| R2.3 取消 | 6.1 行為表（確認按取消） |
| R2.4 沒放掉不確認 | 6.1 行為表（`released` 是空的） |
| R2.5 確認按鈕並排、44 像素 | 6.1 版面 |
| R3.1 讀不到設定不顯示、不帶標籤 | 6.1 行為表（`usable === null`） |
| R3.2 讀不到仍能開任務 | 6.1 行為表（`usable === null`） |
| R4.1 空標題不能按 | 6.1 行為表（沿用既有）與 9 既有行為 |
| R4.2 送出中 | 6.1 欄位表（送出中） |
| R4.3 成功後回到照預設 | 6.1 行為表（成功） |
| R4.4 失敗維持 | 6.1 行為表（失敗） |
| R4.5 長字不撐出橫向捲軸 | 6.1 版面 |
| R4.6 電腦版不變 | 6.1（不動 `NewTask.tsx`）與 9 桌面不變 |

每一塊（6.1）都對得到驗收條件。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2167 answer-choice-controls | 不是，只是改同一個檔案（`src/web/mobile/mobile.css`）。這一筆加決定模式與確認的樣式，#2167 加手機卡片樣式，各是各的區段 | 不用等 |
