# 設計文件 — pipeline-map-zero-fill

## 1. Overview

產線圖有任務的帶裡，零筆的框現在一律是 40px 直欄（`data-empty`，#334）。這一筆改成：有任務的框先拿寬度，剩下的由零筆的框平分，每框最寬是八欄版面（#367）一欄的寬度；放得下圖示加框名就橫寫，放不下就維持 40px 直欄。

只改樣式。不改資料模型、不改 GitHub 事件、不加預覽情境。`PipelineMap.tsx` 的 `data-empty` 輸出照舊，所以元件不動，帶有沒有任務的判斷也不動。畫面的依據是 requirements 的「畫面」那一節（沒有方案，做法廠主已說明）。只管桌面（520px 以上），手機版（519px 以下）不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 零筆的框在有空間時加寬，最寬一欄寬 | 有任務的框的份數、最窄 150px、寬度上限、展開寬度 |
| 加寬到放得下圖示加框名就橫寫 | 整條帶沒有任務的八欄版面（`data-band-empty`、`data-resting`） |
| 有框展開、任務多時，零筆的框先讓位 | 手機版 |
| | 卡片、圖例、展開鈕、零筆的框的 icon 與「<框名>：0 筆」 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 能不能獨立合併 |
|---|---|---|---|
| 1 | 零筆框的寬度規則 | `styles.css` 的 `.map-box[data-empty]` 改成可伸縮、有上限、依自己的寬度換橫寫；`mapLayoutStyles.test.ts` 的字串斷言跟著改 | 能。一塊做完，CI 照樣綠 |

只有一塊，所以只開一筆子任務。

## 4. Architecture

```mermaid
flowchart LR
  A[PipelineMap] --> B[BoxView 零筆的框 data-empty]
  B --> C[styles.css 寬度規則]
  C --> D[flex 分配剩餘寬度]
  C --> E[container query 換橫寫或直寫]
```

| 節點 | 說明 |
|---|---|
| PipelineMap、BoxView | 既有，不動。零筆的框照舊輸出 `data-empty`、`--w: 0` |
| 寬度規則 | 零筆的框不再固定 40px，改成伸縮的框 |
| flex 分配 | 同一排裡有任務的框成長力大，零筆的框成長力極小。有任務的框到了寬度上限，剩下的才流到零筆的框 |
| container query | 零筆的框本身是容器，依自己的寬度決定橫寫或直寫。不用 JS 量寬度，沒有狀態 |

圖仍是 `tasks` 的純函式。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/styles.css` | 改。`.map-box[data-empty]` 一組規則 | 1 |
| `src/web/map/mapLayoutStyles.test.ts` | 改。第 87 到 95 行那幾條斷言換成新規則，加新斷言 | 1 |

不動：`PipelineMap.tsx`、`layout.ts`、`Home.test.tsx`、`.factory/contract.json`、`src/shared/`、`seed/`。

## 6. Components & Interfaces

### 6.1 零筆框的寬度規則（Full Block，Boundary 1）

這一塊碰有多種做法的版面，寫到規則層。數字是起始值，實作站依證據可微調，改了要在 `tasks.md` 的「偏離原計畫」寫出。

畫面上的每個東西從哪來：

| 畫面上的東西 | 從哪來 |
|---|---|
| 這個框是零筆 | `data-empty` 屬性（既有，`BoxView` 輸出） |
| 框名、圖示、「<框名>：0 筆」 | `Cell.box`、`BoxIcon`（既有，不動） |
| 這個框現在多寬 | 瀏覽器排版的結果，container query 讀它。不是資料 |
| 一欄寬 | 帶容器（`.map-grid`）的寬度，由 `max-width` 的百分比算 |

規則（只放在 `@media (min-width: 520px)` 裡，手機版沿用現有的 40px 規則）：

| 選擇器 | 規則 |
|---|---|
| `.map-box[data-empty]` | `flex: 0.001 1 40px`；`min-width: 40px`；`max-width: calc((100% - 56px) / 8)`；`container-type: inline-size` |
| `.map-box[data-empty] .box-head` 與 `.box-name` | 預設維持現有的直欄、直寫（40px 時的樣子） |
| `@container (min-width: 88px)` 裡的 `.box-head`、`.box-name` | 橫排：`flex-direction: row`、`writing-mode: horizontal-tb`，框名不斷行 |

| 數字 | 怎麼來 |
|---|---|
| `flex-grow: 0.001` | 有任務的框成長力是 `--w`（至少 1），零筆的框只拿到千分之一份。有任務的框到了 `max-width` 就凍結，剩下的寬度才全部流到零筆的框 |
| `40px` | 現有直欄寬，也是最小值 |
| `(100% - 56px) / 8` | 八欄版面一欄的寬度：八欄、七個 8px 間距。百分比對的是 `.map-grid` 的寬度，與 #367 的欄寬同一個算式 |
| `88px` | 容器內容寬。框 padding 與邊框共約 18px，加上 16px 圖示、6px 間距、最長框名四個字約 56px，再留一點。實作站依證據調 |

行為對照 requirements：

| 條件 | 結果 |
|---|---|
| 有任務的框全到上限、還有剩 | 剩下的由零筆的框平分，每框最多一欄寬（1.1、1.3）。超過的部分留白在右（1.6，因為 flex 預設靠左） |
| 平分到的寬度不到 88px | 框是 40px 到 88px 之間，框名與圖示維持直欄、直寫（1.2、1.5） |
| 平分到的寬度到 88px | 框名橫寫（1.4） |
| 有任務的框還沒到上限 | 它們吃掉所有剩下的寬度，零筆的框維持 40px（2.2） |
| 有框展開 | 展開的框 `min-width: 320px`、其他有任務的框 `min-width: 110px`，都是既有規則。零筆的框成長力只有千分之一，剩餘寬度先被有任務的框吃掉，所以先讓位（2.1） |
| 任務數量變了 | 重畫之後瀏覽器重新排版，沒有狀態（2.3） |
| 水平捲動 | 零筆的框 `flex-shrink: 1`、`min-width: 40px`，與現在 40px 的總和相同，不會比現在更容易撐開（1.7） |

**同一排的零筆框一起橫寫或一起直寫（1.8）：** 同一排的零筆框成長力、最小與最大都相同，所以拿到的寬度相同，會同時跨過 88px。帶換行成兩排時，兩排各自分配，可能一排橫寫一排直寫，見第 11 節。

**不動的選擇器：** `.map-box`（份數、150px、`max-width`）、`.map-box[data-expanded]`、`.map-grid[data-has-expanded] …`、`data-band-empty`、`data-resting`、`.map-box[data-empty]` 在 519px 以下的規則。零筆的框的 `aria-label`、icon、不顯示 0 都在 `PipelineMap.tsx`，不動（Requirement 3 第 4 條）。

## 7. Data Models

沒有改。

## 8. System Flows

| 動作 | 發生什麼 |
|---|---|
| 載入首頁、任務變了 | `tasks` 進來，`PipelineMap` 重畫。零筆的框的寬度由瀏覽器依 flex 與 container query 算出，沒有計時器、沒有輪詢、沒有額外讀取 |
| 視窗寬度改變 | 瀏覽器重新排版，container query 自己重算。不用 `ResizeObserver` |

沒有新增被反覆叫的東西，所以不需要請求預算的測試。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| `.map-box[data-empty]` 在 `min-width: 520px` 的 `@media` 裡含 `flex: 0.001 1 40px`、`min-width: 40px`、`max-width: calc((100% - 56px) / 8)`、`container-type: inline-size` | `mapLayoutStyles.test.ts` 字串斷言 |
| `@container (min-width: 88px)` 裡有橫排與 `writing-mode: horizontal-tb` | 同上 |
| 519px 以下 `data-empty` 仍是 `width: 40px`、`flex: none`、直寫 | 同上（改成讀 `@media (max-width: 519px)` 裡的規則，或保留原規則並讓新規則放進 `min-width: 520px` 的區塊） |
| `data-empty` 規則不含 `--need`（沿用第 216 行） | 既有斷言保留 |
| 零筆的框仍有 `data-empty`、icon、沒有 0（既有） | `Home.test.tsx` 既有測試，不改 |
| 實際寬度：空間夠加寬且橫寫、空間不夠 40px 直寫、有框展開、1440／1280／1024 無水平捲動 | **驗證站證據**：jsdom 沒有排版與 container query，測不到 |

## 10. Integration & Migration Notes

一塊。合併之後 `npm test`、`npm run build`、`npm run seed:verify` 都要過。沒有資料遷移。

## 11. Open Questions / Risks

預先核准在，下面沒有人回答之前照預設做。

| # | 問題 | 預設 |
|---|---|---|
| 1 | 框在 40px 與 88px 之間時，是直寫但比 40px 寬 | 接受。「放不下才縮成 40px」在這一段變成「放不下就直寫，寬度是分到的」。分到的寬度剛好落在這一段的機會不大，證據看到很怪再回規格站改 |
| 2 | 預覽要造的三種情況（一條帶只有一框有 1 筆、任務多到放不下橫寫、有框展開）預設初始資料裡有沒有 | requirements 的第 4 章要求用既有的情境與初始資料。實作站與驗證站開預覽確認；沒有的話回規格站補一筆預覽情境，不要自己加 |

風險：

| 風險 | 緩解 |
|---|---|
| jsdom 沒有排版與 container query，寬度測不到 | CSS 用字串斷言守，實際寬度交給驗證站證據 |
| 帶換成兩排時，兩排的零筆框各自分配，可能一排橫寫、一排直寫（違反 1.8 的字面） | 桌面三種寬度下，零筆框都在 40px 基底，換行與否看有任務的框的 150px 最小寬；證據要看這一種。看到再回規格站 |
| `container-type: inline-size` 讓框的寬度不再依內容決定 | 零筆框本來就是固定寬度，不依內容。有任務的框不設，不受影響 |
| 不支援 container query 的舊瀏覽器 | 退回直寫的預設樣子，與現在相同，不會更壞 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1434 task-line-tabs | 不是，只是改同一個檔案 `src/web/styles.css`。對方加分頁列、固定區、底部列、輪的樣式；這一筆只改 `.map-box[data-empty]` 那一組 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 有任務的框先拿，剩下的分給零筆的框 | 6.1（`flex: 0.001 1 40px` 與有任務的框 `--w` 成長力） |
| 1.2 平分到放不下就 40px 直欄 | 6.1（預設直欄、直寫、`min-width: 40px`） |
| 1.3 不超過一欄寬 | 6.1（`max-width: calc((100% - 56px) / 8)`） |
| 1.4 放得下就橫寫 | 6.1（`@container (min-width: 88px)`） |
| 1.5 40px 時直寫 | 6.1（預設直寫） |
| 1.6 到最寬還有剩就靠左 | 6.1（flex 靠左，右邊留白） |
| 1.7 三種桌面寬度無水平捲動 | 6.1（總和不超過現在）、第 9 節驗證站證據 |
| 1.8 同一條帶一起橫寫或一起直欄 | 6.1（同一排相同規則），風險表 |
| 2.1 有框展開零筆的先讓位 | 6.1（成長力千分之一與既有最小寬度） |
| 2.2 有任務的框用完寬度就 40px | 6.1 |
| 2.3 任務數量變了下一次更新換寬度 | 第 8 節 |
| 3.1 有任務的框規則不變 | 第 5 節不動的檔案、6.1 不動的選擇器 |
| 3.2 整條帶沒任務維持八欄 | 6.1 不動的選擇器（`data-band-empty`） |
| 3.3 手機版不變 | 6.1（只放進 `min-width: 520px`） |
| 3.4 icon、不顯示 0、讀螢幕文字 | 6.1（`PipelineMap.tsx` 不動） |
| 3.5 不改讀取、寫入、GitHub 事件 | 第 1 節、第 7 節 |
| 4.1、4.2、4.3 預覽錄得到三種情況 | 第 9 節驗證站證據、第 11 節第 2 題 |

塊對得到驗收條件：6.1 這一塊出現在上表。
