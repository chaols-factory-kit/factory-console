# 設計文件 — card-wider

## 1. Overview

產線圖框裡的卡片現在用 `auto-fill` 排，最小 130px、空欄也佔位，框有空位時卡片仍約 130px。這一筆讓卡片在 130～220px 之間變寬，並給有任務的框一個寬度上限，卡片少的框不被拉寬。

做法：量框內寬（現有的 ResizeObserver）算出「放得下幾欄」，與「兩排放完需要幾欄」取較小的那個當欄數，欄數寫成 CSS 變數交給格線；框的上限也由「兩排放完需要幾欄」算出，寫成 CSS 變數交給 flex。只改前端與初始資料的守衛。不改資料模型、server、卡片內容。畫面依據是 requirements 的「畫面」與 `ui/card-wider.html`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 卡片 130～220px，框有空位時變寬 | 卡片依寬度換排法、標題兩行、次要資訊收進提示、首頁側欄（requirements 不包含） |
| 有任務的框加寬度上限，剩下的寬度由 flex 分給沒到上限的框 | 改最窄 150px、沒單 40px 直欄、八欄空帶、份數 1 到 6 |
| 擠的框維持「畫滿兩排＋N 筆」 | 改「＋N 筆」按下去的行為、手機版 |
| `cardsPerRow` 與 CSS 排出的欄數一致 | 改卡片的資訊、色條、顏色 |
| 初始資料守衛多守一種情況 | 新增預覽情境 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 能不能獨立合併 |
|---|---|---|---|
| 1 | 初始資料守衛 | `scripts/seed-verify.mjs` 多守一條：有一框（不含不處理）開著 3 到 6 筆。現有初始資料不夠才補 `seed/` | 能。不碰畫面 |
| 2 | 卡片變寬 | 欄數與框寬上限的算法、量寬 hook、`BoxCards` 與 `BoxView` 寫出 CSS 變數、`.box-cards` 與 `.map-box` 的 CSS、測試 | 能。依賴 1 的初始資料才錄得到「變寬但沒到上限」，所以排在 1 之後 |

## 4. Architecture

```mermaid
flowchart LR
  A[BoxView] -->|--need 兩排放完需要幾欄| B[.map-box max-width]
  A --> C[BoxCards]
  C --> D[useCardsPerRow 量內寬]
  D --> E[cardsPerRow 放得下幾欄]
  E --> F[colsOf 取較小]
  F -->|--cols| G[.box-cards 格線]
  F --> H[畫幾張與＋N 筆]
```

| 節點 | 說明 |
|---|---|
| BoxView | 既有。多寫一個 `--need` 到 `.map-box`，值是 `ceil(任務數 / rows)` |
| useCardsPerRow | 既有，改簽名：多收任務數與排數，回傳實際欄數 |
| cardsPerRow | 既有純函式，算法不變（放得下幾欄，130 起算） |
| colsOf | 新，純函式，放 `layout.ts`：`min(cardsPerRow(內寬), ceil(任務數 / rows))` |
| `.box-cards` | 既有 CSS，格線改為固定欄數、每欄 0 到 220px |
| `.map-box` | 既有 CSS，加 `max-width`，由 `--need` 算出 |

為什麼不用純 CSS：「放得下幾欄」純 CSS 要靠 `auto-fill`，而 `auto-fill` 會讓空欄佔位，卡片就不變寬。欄數改由量出來的數字決定，CSS 只負責用它。量寬不依賴欄數（`.box-cards` 是塊級格線，寬度等於框內寬），所以沒有循環。

框寬上限用 `--need`（欄數）而不是「卡片數」：requirements 2.1 寫「卡片數 × 220px」，但兩排排法下，n 張卡只要 `ceil(n/2)` 欄，用 n 當上限會讓 2 張卡的框寬到 440px、單欄卡片拉到 440px，違反 1.2。見第 11 節。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `scripts/seed-verify.mjs` | 改。加「有一框開著 3 到 6 筆」一條 | 1 |
| `seed/issues.json` | 只在現有資料不夠時補（見 11） | 1 |
| `src/web/map/layout.ts` | 改。加 `CARD_MAX`（220）、`BOX_PAD`、`colsOf`、`boxMaxWidth` | 2 |
| `src/web/map/useCardsPerRow.ts` | 改。簽名多收任務數與排數 | 2 |
| `src/web/map/PipelineMap.tsx` | 改。`BoxView` 寫 `--need`；`BoxCards` 寫 `--cols`、用新的欄數算 `shown` | 2 |
| `src/web/styles.css` | 改。`.box-cards` 與 `.map-box` | 2 |
| `src/web/map/layout.test.ts`、`mapLayoutStyles.test.ts`、`Home.test.tsx` | 改。因欄數算法與 CSS 變了而紅的斷言，加新的 | 2 |

不動：`MapCard.tsx`、卡片的 `of #N` 容器查詢（見 6.2）、`src/shared/`、`src/server/`、`.factory/contract.json`、`SPEC.md`。

## 6. Components & Interfaces

### 6.1 欄數與框寬上限（Full Block，Boundary 2）

| 項目 | 規則 |
|---|---|
| `cardsPerRow(innerWidth)` | 不變：`max(1, floor((innerWidth + 5) / (130 + 5)))` |
| `colsOf(innerWidth, count, rows)` | `min(cardsPerRow(innerWidth), max(1, ceil(count / rows)))`。`rows` 是 0 的框不畫卡片，不呼叫 |
| `useCardsPerRow(ref, count, rows)` | 回傳 `colsOf` 的結果。還沒量到（第一次畫、沒有 ResizeObserver）回 1 |
| 畫幾張 | `shown = tasks.slice(0, cols * rows)`；`more = tasks.length - shown.length`。不擠時 `cols * rows ≥ count`，全畫；擠時 `cols` 是放得下的欄數，與現狀相同 |
| `.box-cards` | `grid-template-columns: repeat(var(--cols), minmax(0, 220px))`，間距 5px，`justify-content: start`。每欄最大 220px；欄數 1 且框內寬不到 130px 時卡片縮到內寬（`minmax(0, …)`） |
| `.map-box` 上限 | `max-width: calc(var(--need) * 220px + (var(--need) - 1) * 5px + 18px)`。18px 是左右內距 8px×2 加邊框 1px×2；`flex: var(--w) 1 0` 與 `min-width: 150px` 不動 |
| 不套用上限 | `[data-empty]`（40px 直欄）、`[data-resting]`（八欄空帶）：不帶 `--need`，CSS 的 `max-width` 用 `var(--need, …)` 的預設值取消，或用 `:not` 選擇器限定在有任務的框 |

邊界條件：

| 情況 | 結果 |
|---|---|
| 1 張 | `need` 1，框上限 `220 + 18 = 238px`，一欄，卡片最寬 220px |
| 2 張 | `need` 1，同上。兩張疊成兩排，卡片 220px |
| 3 張 | `need` 2，框上限 `445 + 18 = 463px`，兩欄，第二排 1 張 |
| 擠（`ceil(n/2)` 超過放得下的欄數） | `cols` 等於放得下的欄數，畫滿兩排，其餘「＋N 筆」；`.map-box` 上限 `need` 大，實際不限 |
| 一條帶裡所有框都到上限 | flex 的預設 `justify-content: flex-start`，靠左，右邊留白 |
| 擠的框因別的框到上限而分到更多寬度 | `ResizeObserver` 回報新內寬，`cols` 重算，`shown` 與 `more` 跟著變，「＋N 筆」的 N 與畫出的張數一致 |

畫面上的每一個欄位（沒有新增欄位，卡片內容不變）：

| 欄位 | 從哪來 |
|---|---|
| 框的張數、排數 | `tasksInBox(...).length`、`Cell.rows`，都已經有 |
| 內寬 | `useCardsPerRow` 量的 `box-cards` 內寬，已經有 |
| `--need`、`--cols` | 新的 CSS 變數，由上面兩者算出，只存在 DOM 上，不進資料模型 |

### 6.2 卡片 `of #N` 的容器查詢門檻（Summary Only，Boundary 2）

門檻是 89px 與 139px（內容寬），都是「寬不到就藏」。卡片最小仍是 130px，變寬只增加內容寬，所以只會讓 `of #N` 更常顯示，不會與編號、等待時間重疊。不改 CSS，只加一條樣式測試固定門檻不被這一筆動到。

### 6.3 初始資料守衛（Summary Only，Boundary 1）

`seed-verify.mjs` 加一條：一框（不含不處理）開著 3 到 6 筆，讓「卡片變寬到 220px 以內、框沒被上限限住」看得到。既有的「兩排放不下」（實作框 13 筆以上）、「1 到 2 筆」兩條不動，所以 5.1、5.2 已涵蓋。

## 7. Data Models

不改。`--need`、`--cols` 是樣式變數，不存、不傳。

## 8. System Flows

```mermaid
sequenceDiagram
  participant R as ResizeObserver
  participant H as useCardsPerRow
  participant B as BoxCards
  participant C as CSS 格線與 flex
  R->>H: 內寬變了
  H->>B: cols
  B->>C: --cols、shown、more
  C-->>R: 框寬因 flex 重分，可能再觸發
```

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `useCardsPerRow` 的 observer 回呼 | 只在框的內寬變了才叫：視窗縮放、別的框的張數變了。不是每秒、不是每次 poll | 一次除法與一次 `min`，再 `setState`；值沒變時 React 不重畫 |
| `colsOf` | 同上，外加每次 `BoxCards` 畫的時候不重算（用 state） | O(1) |
| 框寬上限 | 純 CSS，不跑 JS | 瀏覽器排版一次 |

沒有輪詢、沒有計時器、沒有新增請求或讀檔，所以不排請求預算測試。

回饋迴圈：框因 flex 重分而改寬 → observer 回報 → `cols` 變 → 格線變。`cols` 只影響框內的格線，不影響框寬（框寬由 flex 與 `--need` 決定，`--need` 只看張數與排數），所以不會再改框寬，一輪就收斂。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `colsOf` | `layout.test.ts`：內寬 1000、2 張→1；內寬 1000、5 張→3；內寬 400、14 張→3（擠，放得下的）；內寬 100、任意→1；0 張時不被呼叫 |
| `boxMaxWidth`（若抽成函式）或 CSS 公式 | `mapLayoutStyles.test.ts`：`.map-box` 含 `max-width` 與 `var(--need)`；`[data-empty]`、`[data-resting]` 不受限 |
| `.box-cards` | `mapLayoutStyles.test.ts`：含 `repeat(var(--cols), minmax(0, 220px))`，不含 `auto-fill`；`220px` 與 `CARD_MAX`、間距與 `CARD_GAP` 相同 |
| 畫幾張 | `Home.test.tsx`：stub 內寬 1000，3 張全畫、沒有「＋N 筆」；stub 內寬 265，13 張畫 4 張與「＋9 筆」；內寬改變後重算 |
| 卡片內容不變 | 既有 `MapCard.test.tsx` 照舊通過 |
| `of #N` 門檻 | 樣式測試：89px 與 139px 兩條仍在 |
| 初始資料 | `npm run seed:verify` 通過；把 3 到 6 筆的框拿掉它就失敗 |
| 水平捲動、真實寬度 | jsdom 量不到，由驗證站在 1440、1280、1024 錄 |

## 10. Integration & Migration Notes

順序：1（初始資料守衛）→ 2（卡片變寬）。沒有資料遷移、沒有 server 變更。合併後直接生效，改回去只要還原 CSS 與 `colsOf`。

## 11. Open Questions / Risks

| # | 事 | 怎麼處理 |
|---|---|---|
| 1 | requirements 2.1 寫「卡片數 × 220px」，與 1.2、1.3 的兩排排法不符 | design 採 `ceil(卡片數 / 排數) × 220px` 加留白，這樣 2 張的框是 238px、卡片 220px。若廠主要的是字面的「張數 × 220」，改 `--need` 的算法一處即可。規格核准時請看一眼 |
| 2 | 現有初始資料有沒有 3 到 6 筆的框 | 沒查過全部。Boundary 1 的守衛會失敗並印各框筆數，失敗才補 `seed/` |
| 3 | 展開的框（requirements 提的 320px） | 目前 `.map-box` 的 CSS 裡沒有 320px 規則，不加上限、不動。若別處有展開的框，它仍走 `.map-box`，上限由張數決定，與一般框一致 |
| 4 | 留白 18px 看截圖是否順眼 | requirements 已列為廠主看截圖再調，只改常數 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| 1.1 卡寬不小於 130px | 6.1 `colsOf` 與 `.box-cards` 的 `minmax(0, …)` |
| 1.2 卡寬不大於 220px | 6.1 `.box-cards` 每欄上限 |
| 1.3 兩排放完的欄數排欄、變寬 | 6.1 `colsOf` |
| 1.4 框寬改變重算 | 6.1 `useCardsPerRow`、第 8 節 |
| 1.5 每排畫的張數等於 CSS 欄數 | 6.1 `--cols` 與 `shown` 同一個數字 |
| 1.6 沒有水平捲動 | 6.1 `minmax(0, …)`、`min-width: 150px` 不動；驗證站錄 |
| 2.1 框有寬度上限 | 6.1 `.map-box` 上限 |
| 2.2 卡片少的框不被拉寬 | 6.1 邊界條件的 1、2、3 張 |
| 2.3 剩下的寬度分給沒到上限的框 | 6.1 flex 與 `max-width`（`flex-grow` 遇到上限會把剩的分給其他項） |
| 2.4 最窄、40px 直欄、份數不變 | 6.1 不套用上限那一列；第 5 節不動的清單 |
| 2.5 全部到上限靠左 | 6.1 邊界條件最後第二列 |
| 3.1 擠的框維持現狀 | 6.1 `shown`／`more` |
| 3.2 不新增也不消失「＋N 筆」 | 6.1 擠的判斷沿用放得下的欄數 |
| 3.3 擠的框重算 N | 6.1 最後一列、第 8 節 |
| 4.1、4.2 卡片內容不變 | 第 5 節不動 `MapCard.tsx` |
| 4.3 `of #N` 門檻 | 6.2 |
| 5.1、5.2、5.3 初始資料 | 6.3 |
| 5.4 不加參數錄得到 | 6.3；沒有新增預覽方法，不改 `contract.json` |
