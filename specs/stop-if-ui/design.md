# 技術設計 — stop-if-ui

## 1. Overview

「需求」那一格多一個值 `stop-if-ui`。要改四處：

- 型別與讀設定認得這個值（shared 與 server）
- 控制台判一筆任務會不會停時，看這一筆有沒有畫面
- server 在規格關卡的等待項目上標出有沒有畫面
- 設定頁「需求」那一格變三段式；待決定卡片多一個標籤

不改 `specs/factory-settings/`。不新增 API、不新增請求。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `gates.json` 與 `factory.json` 的 `stop-if-ui` 讀得懂、存得進去 | 其他四格的第三個值 |
| 規格關卡的待決定卡片標「有畫面」 | 單筆任務蓋掉全域的新標籤 |
| 判停不停時認得它 | 替廠主把 `dispatch.autopilot` 換成 `dispatch.gates` |
| 改鬆的判斷涵蓋三個值 | 判斷「有畫面」的新準則（照 `ui/` 有檔案） |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 三個值的型別、讀與判斷 | `GateCell` 與讀設定、存檔驗值、`effective.ts` 改鬆判斷、`handling.ts` 判停不停、`WaitingItem.has_ui` 欄位、`GateCard` 顯示 | 沒有新畫面。`has_ui` 還沒有人填，判斷時當成沒有畫面 |
| B. server 標出有畫面 | `waiting.ts` 填 `has_ui`；seed 加一份 `ui/` 檔 | 只動 server 與 seed。型別在 A |
| C. 設定頁三段式 | `SettingsContent` 的「需求」那一格 | 只動設定頁。值與改鬆判斷在 A |
| D. 卡片標籤 | 待決定卡片與手機首頁的「有畫面」標籤 | 只動畫面。欄位在 A，有值在 B |

順序：A 先。B、C 都等 A，彼此不等。D 等 A 與 B。

## 4. Architecture

```mermaid
flowchart LR
  G[gates.json 與 factory.json] --> R[server 讀設定]
  S[規格檔案清單] --> W[server 算等待項目]
  R --> E[shared 判停不停]
  W --> E
  E --> C[待決定卡片分組]
  W --> T[卡片標籤]
  R --> P[設定頁]
```

| 方塊 | 意思 |
|---|---|
| server 讀設定 | `interpretSettings` 認三個值 |
| server 算等待項目 | 用已經讀進來的規格檔案清單，多填一個 `has_ui` |
| shared 判停不停 | `handlingOf`，`stop-if-ui` 時看 `has_ui` |

資料不新增來源。規格檔案清單是 `listSpecFiles` 與 `listSpecFilesLight` 本來就讀的：兩者都含 `specs/` 底下所有檔案，`ui/` 也在裡面（github 來源遞迴列目錄、輪詢用整棵 tree，spec 分支覆蓋也走同一份）。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/shared/model.ts` | `GateCell` 加 `stop-if-ui`；`GateSettings.presets[].gates` 的值型別同步；`WaitingItem` 加 `has_ui?: true` | A |
| `src/shared/effective.ts` | `isLoosening`、`releasedGates` 改成比三個值的鬆緊 | A |
| `src/shared/handling.ts` | `handlingOf` 認 `stop-if-ui` | A |
| `src/server/settings/gates.ts` | `isValue` 認三個值，且 `stop-if-ui` 只准在「需求」那一格 | A |
| `src/server/events/writer.ts` | `commitFactoryJson` 驗值認三個值 | A |
| `src/web/settings/GateCard.tsx` | 顯示三個值的字 | A |
| `src/web/settings/gateTestKit.tsx` | 測試用的值型別同步 | A |
| `src/server/line/waiting.ts` | `specGateWaiting` 填 `has_ui` | B |
| `seed/specs/alpha/ui/draft.html` | 初始資料多一個 `ui/` 檔，讓預覽有「有畫面」的卡片 | B |
| `src/web/settings/SettingsContent.tsx` | 「需求」那一格換三段式；改鬆判斷用 A 的函式 | C |
| `src/web/settings/stationOf.ts` | 只在站名對應不到時才動。預期不動 | C |
| `src/web/standing/WaitingList.tsx` | 標題之後畫標籤 | D |
| `src/web/mobile/MobileHome.tsx` | 同上 | D |
| `src/web/state/UiTag.tsx` | 新增。標籤元件，兩處共用 | D |
| `src/web/styles.css` | 標籤樣式；標題截斷、標籤不被擠掉 | D |

「需求」那一格的 id 是 `requirements`。`gates.ts` 與 `handling.ts` 要寫死這個字，因為 `stop-if-ui` 只對它有意思；`REVIEW_GATE` 已有同樣的先例。

## 6. Components & Interfaces

### 6.1 三個值的型別與讀（Boundary A，Full Block）

```
GateValue = "stop" | "auto" | "stop-if-ui"
GateCell  = GateValue | "unreadable"
REQUIREMENTS_GATE = "requirements"   // shared/effective.ts，同 REVIEW_GATE
```

| 項目 | 規則 |
|---|---|
| `gates.ts` 解讀 `dispatch.gates` | 每格：值是 `stop`、`auto` 之一 → 收；是 `stop-if-ui` 而格 id 是 `requirements` → 收；其他 → `unreadable`，別格照常 |
| `gates.ts` 解讀 `gates.json` 的模式 | 同一個判法。模式裡 `stop-if-ui` 出現在別格 → 拋「不是 stop 或 auto」那一類的錯，整份 `gates.json` 讀不懂（與現在一樣） |
| `commitFactoryJson` 驗值 | 每格是三個值之一；`stop-if-ui` 只准在 `requirements`；格名仍要恰好等於 `gates.json` 的 id。不合就不送 |
| 舊格式（`legacy`） | 不動。找「全停」「全自動」的模式照舊 |

**鬆緊：** `stop` < `stop-if-ui` < `auto`。`isLoosening` 與 `releasedGates`：`from` 有這一格、`to` 比 `from` 鬆，就算。`from` 是 `unreadable` 或沒有的格不算（與現在一樣）。

| from → to | 改鬆 |
|---|---|
| stop → stop-if-ui | 是 |
| stop → auto | 是 |
| stop-if-ui → auto | 是 |
| stop-if-ui → stop | 否 |
| auto → 其他 | 否 |

**判停不停（`handlingOf`）：** 現在是「那一格是 `auto` 就代處理，否則親自」。改成：

| 那一格 | `item.cell` 是 `requirements` 時 | 其他格 |
|---|---|---|
| `auto` | 代處理 | 代處理 |
| `stop` | 親自 | 親自 |
| `stop-if-ui` | `item.has_ui === true` → 親自，否則代處理 | 親自（讀設定不會讓它出現，保底） |
| `unreadable` 或沒有 | 親自 | 親自 |

前面的條件（`hold`、重大、異常、待補充等）不動，仍先判。

邊界：模式標籤的值也可能是 `stop-if-ui`（`gates.json` 的模式）。`effective` 照抄值，不用改；2.6 就靠這一點。

### 6.2 有畫面（Boundary B，Full Block）

`WaitingItem` 加 `has_ui?: true`，只填在 `kind: "spec-gate"`。

| 項目 | 規則 |
|---|---|
| 判法 | 對到這一筆的 `spec.json`，它所在目錄是 `specs/<feature>/`；規格檔案清單裡有路徑以 `specs/<feature>/ui/` 開頭的任何一個檔案，就是有畫面 |
| 有畫面 | 該筆的每一個 spec-gate 項目都帶 `has_ui: true` |
| 沒有檔案或沒有 `ui/` | 不帶這個欄位 |
| 讀不到規格檔案清單 | 沒有等待項目可算，所以沒有欄位；卡片沒有標籤 |
| 不在等規格關卡 | 沒有 spec-gate 項目，所以沒有欄位 |
| 不新增請求 | `specGateWaiting` 已經拿到整份清單，只多掃一次路徑 |

`<feature>` 取 `spec.json` 路徑的第二段；路徑要符合現有的 `^specs/[^/]+/spec\.json$` 才處理。

seed：`seed/specs/alpha/` 是現有一份 generated 而未核准的規格，加一個 `ui/draft.html`，內容是一行假資料。其他 seed 規格不加，所以預覽裡有的卡片有標籤、有的沒有。要查有沒有別的測試數 seed 檔案數量。

### 6.3 設定頁（Boundary C，Full Block）

「需求」那一格（`g.id === "requirements"`）：用 `SegmentedControl`，三個值照順序：人決定（`stop`）、有畫面才停（`stop-if-ui`）、自動決定（`auto`）。其他四格維持 `Switch`。

| 畫面欄位 | 從哪來 |
|---|---|
| 現在選中的值 | `cells["requirements"]`，已是 `useGateSettings` 的 state，型別由 A 放寬 |
| 三個選項的字 | 前端寫死三句，對到 `GateValue` |
| 切換底下一行字 | 隨選中的值換，前端寫死。`stop`：「有沒有畫面都停」；`stop-if-ui`：「規格有畫面才停，沒有就自動」；`auto`：「不停，派工替你過」 |
| 讀不懂 | 值是 `unreadable` 時顯示現有的「讀不懂」，不畫切換 |
| 改鬆 | `released` 改用 A 的 `releasedGates(settings.cells, cells)`；`LoosenDialog` 不動 |
| 模式（四顆）比對 | `matched` 比對 `p.gates[g.id] === cells[g.id]`，值型別放寬後照常；選到不等於任何模式的組合，顯示「自訂」 |
| 存檔 | `body = { cells, sha }` 不變，server 驗值在 A |

還原、儲存、展示版唯讀（`SHOWCASE` 時 `disabled`）都照現有那一格開關。

### 6.4 卡片標籤（Boundary D，Summary Only）

新元件 `UiTag`，畫「有畫面」三個字的小標籤。`WaitingList` 與 `MobileHome` 的卡片在標題之後畫它，條件是這筆任務的 `line.waiting_items` 裡有 spec-gate 項目帶 `has_ui`。標題用現有的截斷樣式，標籤 `flex-shrink: 0`，所以標題長時先被截。標籤是文字節點，不靠顏色。

欄位來源：`Task.line.waiting_items[].has_ui`，B 填，A 的型別。不另外打介面。

## 7. Data Models

| 型別 | 變動 |
|---|---|
| `GateCell` | 加 `"stop-if-ui"` |
| `GateSettings.presets[].gates` 值 | 同上，不含 `unreadable` |
| `WaitingItem` | 加 `has_ui?: true` |
| `factory.json` | `dispatch.gates.requirements` 可寫 `"stop-if-ui"` |

沒有新檔案、沒有 migration。

## 8. System Flows

兩條都是現有流程多一個分支。

1. 打開控制台或輪詢：讀 `gates.json`、`factory.json`、規格檔案清單 → 算設定與等待項目 → 前端分組。
2. 設定頁存檔：前端送 `{cells, sha}` → server 驗三個值 → 寫 `dispatch.gates`。

**會被反覆叫的東西：**

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `specGateWaiting` 多掃一次 | 跟輪詢同頻，畫面開著時每次輪詢每筆在等規格的任務一次 | 對規格檔案清單掃一遍路徑前綴，不讀內容、不打請求。清單約數百筆 |
| `handlingOf` 多一個分支 | 每次畫面算分組 | 讀一個布林 |

沒有新的計時器、新的路由、新的請求。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `gates.test.ts` | 三個值都讀得懂；`stop-if-ui` 在別格 → 那一格 `unreadable`；模式裡別格出現它 → 讀不懂 |
| `writer` 測試 | 送 `requirements: "stop-if-ui"` 寫得進去；別格送它不送 |
| `effective.test.ts` | 五種 from → to 的改鬆表 |
| `handling` 測試 | `stop-if-ui` 有畫面 → 親自、沒有 → 代處理；任務貼模式標籤蓋過 |
| `waiting.test.ts` | 有 `ui/` 檔 → 帶 `has_ui`；沒有、只有 `ui/` 目錄無檔、讀不到 → 不帶 |
| 元件測試 | 設定頁三段式與底下一行字；其他四格仍是開關；`stop-if-ui` 顯示成「有畫面才停」；卡片有標籤與沒標籤 |
| **請求預算** | 在測試裡數一輪算等待項目時 reader 被呼叫的次數與讀檔次數，跟改之前同一個上限；`has_ui` 不能讓它多 |

全部在 `checks.json` 的 `commands.test` 裡。

## 10. Integration & Migration Notes

- 先 A，再 B 與 C，最後 D。每一塊合併後 CI 都綠：A 不改任何畫面行為（沒有 `has_ui`，也沒有人設 `stop-if-ui`）。
- 任務內文要求在腳手架發版之前合併。A 一合併，讀設定就不會再因為新值而整頁壞掉，所以 A 排第一。
- 工廠現在用 `dispatch.autopilot`，不處理。設定頁存檔時本來就寫 `dispatch.gates`。

## 11. Open Questions / Risks

| # | 風險 | 處理 |
|---|---|---|
| 1 | seed 多一個檔案，別的測試若數 seed 規格檔案的數量會紅 | B 裡跑全部測試，數量寫死的測試跟著改 |
| 2 | 派工判「有畫面」的準則若不是 `ui/` 有檔案，卡片與實際不一致 | 準則是任務內文寫的。不一致時只改 `waiting.ts` 一處 |
| 3 | 設定頁其他四格若將來也有第三個值，三段式要抽出來 | 現在不做，見範圍不包含 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 有 `ui/` 檔 → 標籤 | 6.2 判法與 6.4 |
| R1.2 沒檔或沒目錄 → 無標籤 | 6.2 沒有檔案；6.4 條件 |
| R1.3 不在等規格關卡 → 無標籤 | 6.2 不在等規格關卡 |
| R1.4 不多打請求 | 6.2 不新增請求；第 9 節請求預算 |
| R1.5 讀不到清單 → 無標籤也不寫沒有畫面 | 6.2 讀不到；6.4 只有帶欄位才畫 |
| R1.6 標題長截斷、保留標籤 | 6.4 |
| R2.1 三個值合法 | 6.1 解讀與驗值 |
| R2.2 其他值讀不懂，別格照常 | 6.1 `dispatch.gates` 解讀 |
| R2.3 只有需求那一格接受 | 6.1 解讀、模式、驗值三處 |
| R2.4 存檔接受並寫入 | 6.1 `commitFactoryJson` |
| R2.5 有畫面當要決定，沒有當自動 | 6.1 判停不停 |
| R2.6 模式標籤蓋過全域 | 6.1 邊界說明（`effective` 不改） |
| R3.1 三選一 | 6.3 |
| R3.2 其他四格開關 | 6.3 |
| R3.3 底下一行字 | 6.3 |
| R3.4 `stop-if-ui` 顯示成有畫面才停 | 6.3 現在選中的值、三個選項的字；GateCard 見第 5 節 |
| R3.5 人決定 → 另兩個是改鬆 | 6.1 鬆緊表；6.3 改鬆 |
| R3.6 有畫面才停 → 自動是改鬆 | 6.1 鬆緊表 |
| R3.7 有畫面才停 → 人決定不是 | 6.1 鬆緊表 |
| R3.8 讀不懂顯示讀不懂 | 6.3 讀不懂 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `src/shared/model.ts`、`src/shared/handling.ts`、`src/server/events/writer.ts`。它加 `PullRequest.queue` 與合併佇列的判斷，這一筆加 `GateCell` 的值、`WaitingItem.has_ui` 與 `handlingOf` 的一個分支、`commitFactoryJson` 的驗值 | 不用等 |
| #1342 remove-ui-branch-box | 不是，只是改同一個檔案 `src/shared/model.ts`。它拿掉 `Box` 的 `"畫面稿"`，這一筆不碰 `Box` | 不用等 |

反向：每一塊都對到至少一條驗收條件。`seed/specs/alpha/ui/draft.html` 對到 R1.1（預覽要有東西可以錄）。
