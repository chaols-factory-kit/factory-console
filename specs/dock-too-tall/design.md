# 技術設計 — dock-too-tall

## 1. Overview

等決定那一頁（待補充、待裁決）的底部固定列 `.action-dock` 是 `position: sticky; bottom: 0`，而工人問的整段題目也放在它裡面。題目一長（#2373 高 1587px），固定列比畫面高，上緣跑到畫面外，整個中欄被蓋住，目錄按鈕也在下面。

這一筆做兩件事：

1. 等決定那一頁的 `.action-dock` 不再貼底，改回正常的文字流。題目跟著中欄捲。真正貼底的只剩它裡面已經有的 `.answer-bar`（補充說明、提示、三個按鈕），量固定。
2. 目錄按鈕從中欄左上角搬到右上角，選單往左下展開，層級高過所有貼底的列。

兩件都只動樣式與 `ActionDock` 的一個屬性，不改任何送出的事件。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 固定列不比畫面高。題目完整。目錄按鈕整顆看得到、在右上角、不擋第一行字。三個按鈕還是固定在底部 |
| Non-Goals | 手機版的回答畫面。審查關卡與驗證關卡的固定列。題目與選項的寫法與樣式。把目錄放回右欄（都見 requirements「不包含」） |

## 3. Boundary Commitments

| # | Boundary | 做什麼 |
|---|---|---|
| 1 | 長題目的預覽情境 | 初始資料加一筆待裁決任務，題目很多題；登記進合約宣告的 `preview.scenarios` |
| 2 | 等決定的固定列 | 等決定那一頁的 `.action-dock` 不貼底；貼底的只有 `.answer-bar` |
| 3 | 目錄按鈕在右上角 | 按鈕、選單、第一行字的留白、層級 |

第 2、3 塊互不依賴，都等第 1 塊（要錄的情境）。

## 4. Architecture

```mermaid
flowchart TD
  A[中欄 .three-col-mid] --> B[題目與內容 跟著捲]
  A --> C[.action-dock 等決定時是正常流]
  C --> D[題目 ArticleQuestion]
  C --> E[.answer-bar 貼底 sticky]
  A --> F[.reading-toc-float 貼頂 sticky 右上]
```

| 元素 | 角色 |
|---|---|
| `.action-dock`（等決定） | 正常流的容器。不再貼底 |
| `.answer-bar` | 已經是 `position: sticky; bottom: 0`，它的容器是 `.decide-answer`，題目在同一個容器裡，所以它在整段題目捲過的範圍內都貼底 |
| `.reading-toc-float` | 貼頂、高度 0 的外框。按鈕靠右 |

層級：目錄 7 > `.spec-bar` 6 > `.action-dock`、`.answer-bar` 5。同層時後畫的蓋住先畫的，這次就是這樣被蓋；拉高目錄的層級，不管誰排在後面都不會被蓋。

## 5. File Structure Plan

| 檔案 | 改什麼 | 屬於 |
|---|---|---|
| `seed/issues.json` | 加一筆待裁決任務，內文有 30 題 | 1 |
| `.factory/contract.json` | `preview.scenarios` 登記「待決定：題目很長」 | 1 |
| `src/web/task/ActionDock.tsx` | 等決定（待補充、待裁決）時，根元素加 `data-flow="true"` | 2 |
| `src/web/task/gatePanels.test.tsx` | 加：等決定的固定列不貼底、`.answer-bar` 貼底 | 2 |
| `src/web/styles.css` | 加 `.action-dock[data-flow="true"]` 為 `position: static`；目錄的按鈕、選單、層級、留白 | 2、3 |
| `src/web/task/ReadingToc.tsx` | 註解改成右上角 | 3 |
| `src/web/task/useReadingToc.test.tsx` | 不動，除非斷言了位置 | 3 |
| `src/web/task/taskPage.budget.test.tsx` | 不動 | — |

## 6. Components & Interfaces

### 第 1 塊：長題目的預覽情境（Full Block）

| 項目 | 規格 |
|---|---|
| 初始資料 | `seed/issues.json` 加一筆：開著、帶 `fac-needs-decision`、沒有 `parked`。內文用現有待裁決的格式（`### 問題 N`，每題一張選項表與一行建議），共 30 題，其中一題的選項很長、一題的字很長。編號挑 `seed/issues.json` 裡沒用過的 9 開頭編號，實作時查 |
| 合法性 | `npm run seed:verify` 要過。比對筆數的測試照 `docs/tech-spec.md` 從 `seed/` 讀，不寫死 |
| 登記 | `contract.json` 的 `preview.scenarios` 加 `{ name: "待決定：題目很長", how: "seed 模式，開 #/task/<那一筆>，點它正在等的那一站。1905×940 的畫面：底部只有補充說明與三個按鈕，題目在中欄裡捲動", from: "specs/dock-too-tall/" }` |
| 為什麼要新增 | 現有待裁決的初始資料題目都短（查過 `seed/issues.json`，沒有一筆超過十題），固定列不會比畫面高，重現不了這次的錯 |

### 第 2 塊：等決定的固定列（Full Block）

碰的是會送出回答的畫面，所以寫到介面。

| 項目 | 規格 |
|---|---|
| 判斷 | `ActionDock` 已經有 `box`。`box === "待補充" \|\| box === "待裁決"` 時，根元素帶 `data-flow="true"`，其他 box 不帶 |
| 樣式 | `.action-dock[data-flow="true"] { position: static; }`。`margin-top`、`padding`、`border-top` 不動 |
| 貼底的列 | `.answer-bar` 不改。它的高度：補充說明最多 6 行加提示加三個按鈕，與題目長度無關 |
| 不動的事 | `Triage`、`DecideAnswer`、`AnswerBar`、`TriageButtons` 的程式與送出的路徑與 body 一個字不動 |
| 分辨站 | 分辨站自己等回答時（`triageOwns`）不經過 `ActionDock`，那一頁不受影響，也不改 |

畫面上每一個欄位從哪來：這一塊不新增任何欄位，題目、選項、補充說明、三個按鈕都是現有的 `DecideAnswer`、`AnswerBar`、`TriageButtons`。

### 第 3 塊：目錄按鈕在右上角（Full Block）

| 項目 | 規格 |
|---|---|
| 按鈕 | `.reading-toc-button` 在外框裡靠右（`margin-left: auto`）。外框還是貼頂、高度 0 |
| 選單 | `.reading-toc` 從 `left: 0` 改成 `right: 0; left: auto`，往左下展開，寬度 `min-width: 200px`、`max-width: min(360px, 80vw)` 不變，右邊貼著中欄右邊，不超出 |
| 第一行字 | 外框的下一個兄弟元素加 `padding-right: 44px`（按鈕 32px 加 12px）。任何一站第一個內容都適用，1280 寬也不會被按鈕擋到 |
| 層級 | `z-index` 從 5 改成 7 |
| 手機寬度（≤768px） | 選單是貼底的面板，`left: 0; right: 0` 不動。這一筆不改手機版面，只要按鈕在右邊時面板仍然正常 |
| 元件 | `ReadingToc.tsx` 的結構與 `data-*`、`aria-label` 不動，所以現有找元素的測試不受影響 |

## 7. Data Models

沒有新的型別。第 1 塊只加初始資料，格式與現有的任務一樣。

## 8. System Flows

這兩塊都是樣式，不新增請求、輪詢、計時器。

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 目錄按鈕與選單 | 不輪詢。開關只在點的時候 | 改一個狀態 |
| 等決定的固定列 | 不輪詢。多一個屬性，不多任何讀取 | 沒有 |

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 等決定時 `.action-dock` 帶 `data-flow`，審查關卡、驗證關卡不帶 | `gatePanels.test.tsx`，用 `data-*` 找元素 |
| 樣式檔裡 `.action-dock[data-flow="true"]` 是 `position: static`，`.answer-bar` 是 `position: sticky; bottom: 0`，既有 `.action-dock` 還是 sticky | 跟 `gatePanels.test.tsx` 現有第 511 行同一種讀樣式檔的寫法 |
| 目錄的層級大於 `.spec-bar`、`.action-dock`、`.answer-bar` | 讀樣式檔比數字 |
| 選單靠右 | 讀樣式檔，`.reading-toc` 有 `right: 0` |
| 畫面上整顆看得到、不被蓋住、題目不被切 | 驗證站在預覽用第 1 塊登記的情境錄影與截圖。單元測試看不到版面 |

請求預算：不適用，這一筆沒有新增請求、輪詢或每次請求都跑的路由。

## 10. Integration & Migration Notes

順序：第 1 塊先，第 2、3 塊再。第 2、3 塊都改 `src/web/styles.css`，但改的是不同段落，可以並行，合併時各自排隊。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| `.answer-bar` 貼底靠它的容器 `.decide-answer` 夠高。題目在容器裡，所以成立。若某個畫面把 `.answer-bar` 放在沒有題目的容器裡，它貼底的範圍就很短 | 第 1 塊情境與驗證站的捲動錄影會看到 |
| 第一行字的留白只加在外框的下一個兄弟。若那一個元素是橫向很寬的表格，會變窄 | 可接受；只影響每一站的第一個元素，右邊 44px |
| `.action-dock` 在別的 box 還是 sticky，那些 box 只放按鈕，量固定 | 不改 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `preview.up_command` 與加一條展示版情境，這一筆加一條「待決定：題目很長」，是 `scenarios` 裡不同的兩條 | 不用等 |
| #2473 chip-colors | 不是，只是改同一個檔案（`src/web/styles.css`）。它加色碼變數與 `.chip`、`.bell-chip` 的規則，這一筆改 `.action-dock`、`.reading-toc-*` | 不用等 |
| #2492 task-verify-stepper | 不是，只是改同一個檔案（`seed/issues.json`、`src/web/task/ActionDock.tsx`）。它補驗證站的初始資料、抽出驗證關卡那一段；這一筆加一筆待裁決的初始資料、在根元素加 `data-flow`，不碰驗證關卡那一段 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1 條：#2373 中欄右上角按鈕整顆看得到、點了開目錄 | 第 3 塊（層級、靠右）；第 2 塊（不再蓋住）；第 1 塊（情境） |
| Requirement 1 第 2 條：捲動時仍浮在右上角 | 第 3 塊（貼頂、層級 7） |
| Requirement 1 第 3 條：其他站有目錄時整顆看得到 | 第 3 塊 |
| Requirement 1 第 4 條：不擋第一行字 | 第 3 塊（下一個兄弟的右留白） |
| Requirement 1 第 5 條：在右上角 | 第 3 塊 |
| Requirement 1 第 6 條：選單往左下展開、不超出右邊 | 第 3 塊（`right: 0`） |
| Requirement 2 第 1 條：固定列不比畫面高 | 第 2 塊（只有 `.answer-bar` 貼底） |
| Requirement 2 第 2 條：捲到哪裡都看得到內容 | 第 2 塊 |
| Requirement 2 第 3 條：題目在中欄內容裡 | 第 2 塊（`.action-dock` 變成正常流，題目跟著捲） |
| Requirement 3 第 1 條：每一題每個選項完整 | 第 2 塊 |
| Requirement 3 第 2 條：提示字不疊 | 第 2 塊（提示在 `.answer-bar` 裡，不再被固定列壓扁） |
| Requirement 3 第 3 條：三個按鈕固定在底部 | 第 2 塊（`.answer-bar` 不動） |
| （驗證用，不是驗收條件） | 第 1 塊：沒有它驗證站造不出長題目 |
