# 設計文件 — nav-slide-indicator

## 1. Overview

導覽「現在這一頁」的標示改成一個獨立的標示元素，換頁時它從舊的那一格移到新的那一格，用 CSS transition 做出滑動。

| | 桌面頂端主導覽 | 手機底部分頁列 |
|---|---|---|
| 標示 | 圓角底色（`--nav-cur-bg`） | 上緣 3px 藍線（`#1971c2`） |
| 位置怎麼來 | 量現在那一格的位置與大小，寫成 CSS 變數 | 五格等寬，位置 = 第幾格 × 一格寬，不用量 |
| 手指拖動 | 沒有 | 藍線跟著 Pager 的拖動量走 |

**只改標示怎麼移動。** 項目、文字、連結、`aria-current`、筆數標都不動。不新增型別、欄位、server 介面，沒有新請求，沒有輪詢，沒有計時器。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 兩邊的標示滑過去，約 0.2 秒，換頁不等 | 頁面內容的動畫、按下去的回饋 |
| 手機拖動時藍線跟手指 | 改手勢的門檻、方向鎖定、阻力（#1686） |
| 減少動態效果時直接切換 | 改導覽的項目、順序、文字、顏色 |
| 動畫沒載入也清楚標出現在這一頁 | 圖示與文字顏色粗細的動畫 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 桌面圓角底色滑動 | `MainNav` 多一個標示元素與量位置的 hook，`styles.css` 加 transition、淡入淡出、換行與減少動態效果 | R1.1–R1.8、R4.1、R4.4（桌面）、R5.1–R5.4 |
| B. 手機藍線滑動 | `MobileShell` 的分頁列多一個藍線元素，位置由第幾格決定，按格、淡入淡出、減少動態效果 | R2.1–R2.7、R4.2、R4.4（手機）、R5.1–R5.4 |
| C. 藍線跟著手指 | `Pager` 把拖動量與放手結果交給分頁列，藍線拖動中直接跟、放手後滑到定位 | R3.1–R3.6、R4.3、R5.7 |

依賴順序：A、B 各自獨立，可並行。C `--blocked-by` B（它要用 B 的藍線元素與 CSS 變數）。

每一塊合併後 CI 綠：A 與 B 只改自己那一邊的導覽，沒有人依賴新元素；C 在藍線已經在的前提下加拖動，沒有拖動時行為與 B 相同。

## 4. Architecture

```mermaid
flowchart LR
  Nav[MainNav] --> Hook[useSlideIndicator]
  Hook --> Ind[標示元素 CSS 變數]
  Shell[MobileShell] --> Bar[藍線元素]
  Pager --> Shell
  Hook2[useSwipePager] --> Pager
  Idx[第幾格] --> Bar
```

| 元素 | 說明 |
|---|---|
| 標示元素 | 純裝飾的 `<span aria-hidden="true">`，絕對定位，不是連結、不進 Tab 順序、不讀出來。`aria-current` 仍在原本的 `<a>` 上 |
| 移動 | 只改 `transform` 與 `width` 與 `opacity`，用 CSS transition，約 200ms。不用 JS 動畫迴圈 |
| 退路 | 沒量到位置（沒載入、不支援）時，桌面保留現在那一格自己的底色，手機的藍線元素本來就是純 CSS。直接切換、仍然清楚 |
| 減少動態效果 | `@media (prefers-reduced-motion: reduce)` 關掉 transition。拖動跟手不經過 transition，所以不受影響 |
| 憑證 | 沒有新增任何憑證，沒有新請求路徑 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/nav/useSlideIndicator.ts`（新） | 量現在那一格，回傳標示的位置與是否要動畫 | A |
| `src/web/nav/NavBar.tsx` | `MainNav` 畫標示元素、掛 hook | A |
| `src/web/styles.css` | `.main-nav` 變成定位容器；標示的樣式、transition、reduced-motion；量到之後現在那一格自己的底色退場 | A |
| `src/web/nav/NavBar.test.tsx` | 加標示元素的測試 | A |
| `src/web/nav/useSlideIndicator.test.tsx`（新） | hook 測試與請求預算測試 | A |
| `src/web/mobile/MobileShell.tsx` | 分頁列畫藍線元素，寫第幾格的 CSS 變數 | B |
| `src/web/mobile/mobile.css` | 藍線樣式、transition、淡入淡出、reduced-motion；`aria-current` 那一格不再自己畫上緣線 | B |
| `src/web/mobile/MobileShell.test.tsx` | 加藍線的測試 | B |
| `src/web/mobile/Pager.tsx` | 拖動量與放手結果寫進外殼的 CSS 變數 | C |
| `src/web/mobile/Pager.test.tsx` | 加藍線跟手指的測試 | C |

`.factory/contract.json` 不改：沒有新的預覽情境。驗證站用既有的預覽，桌面按導覽、手機寬度用觸控模擬。

## 6. Components & Interfaces

### A. 桌面圓角底色滑動 — Full Block（有量測、換行、淡入淡出多個邊界條件）

`useSlideIndicator(containerRef, currentKey, extraKey)`，回傳 `{ style, visible, instant }`：

| 欄位 | 說明 |
|---|---|
| `style` | `--ind-x`、`--ind-y`、`--ind-w`、`--ind-h`（px），來自現在那一格相對容器的 `offsetLeft`、`offsetTop`、`offsetWidth`、`offsetHeight` |
| `visible` | 現在這一頁在導覽裡才為 true。`current === null`（點進任務頁等）為 false，淡出 |
| `instant` | 第一次量到、從「不在導覽」回來、或新位置的 `offsetTop` 與舊的不同（換行）時為 true，這一次不做位置的 transition，只做淡入（R1.5、R1.6） |

| 規則 | 說明 |
|---|---|
| 什麼時候量 | 只在 `currentKey` 或 `extraKey`（待決定的筆數，筆數出現、消失、位數變了寬度就變）變了的時候，以及容器或現在那一格的尺寸變了的時候（`ResizeObserver`，換行與視窗縮放靠它）。**不在每次 render 都量** |
| 量的時機 | `useLayoutEffect`，畫面畫出來之前寫好變數，不閃一下 |
| 滑動中又換頁 | 只改變數的目標值。CSS transition 從當下的位置接著往新的目標走，不跳回起點（R1.4） |
| 換頁不等動畫 | 路由、`aria-current`、文字粗細與顏色走原本的 class，不經過標示元素（R1.3、R1.8） |
| 蓋住的範圍 | 取整格（含筆數標）的大小，筆數標變寬時 `ResizeObserver` 更新（R1.7） |
| 退路 | hook 還沒量到（`style` 為空）時，標示元素不畫，現在那一格保留自己的底色。量到之後，容器上掛 `data-slide="on"`，現在那一格的底色改成透明，由標示元素畫（R5.3） |

CSS：標示元素 `position: absolute; left: 0; top: 0; width: var(--ind-w); height: var(--ind-h); transform: translate(var(--ind-x), var(--ind-y)); border-radius: 999px; background: var(--nav-cur-bg);`，`transition: transform 200ms ease, width 200ms ease, height 200ms ease, opacity 200ms ease`；`data-instant` 時只留 opacity；reduced-motion 時全部 `transition: none`（R4.1、R4.4）。顏色沿用 `--nav-cur-bg`，亮暗色都跟著變（R5.4）。

畫面欄位（4.4）：標示元素畫的是位置與大小，來源是現有的 DOM 量測（`offsetLeft` 等），不新增資料欄位。

### B. 手機藍線滑動 — Summary Only

分頁列加一個 `<span className="m-tab-bar" aria-hidden="true">`。五格等寬，所以位置不用量：寬度是分頁列的五分之一，`transform: translateX(calc(var(--m-idx) * 100%))`（百分比是自己的寬度）。`MobileShell` 把 `current` 對到 0–4 寫進 `--m-idx`。

- 按任何一格：`--m-idx` 變了，transition 約 200ms，隔幾格都一樣（R2.1–R2.3）。滑動中又換，從當下位置接著走（R2.4）。
- `current === null`：藍線 `opacity: 0`，`--m-idx` 保持最後一格不變，所以淡出時不亂跑；回來時若是從 null 回來，那一次加 `data-instant`，只淡入，不滑（R2.5）。
- 藍線與格子等寬、貼著分頁列上緣，不受筆數標影響（筆數標是絕對定位，不佔格）（R2.6）。
- 藍線是 `position: absolute` 的分頁列子元素，不佔 grid 格，不造成橫向捲軸（R2.7）。
- `aria-current` 那一格不再自己畫上緣藍線；藍線元素一直在 DOM 裡，不靠 JS 量，所以沒有動畫時也直接顯示（R5.3）。
- reduced-motion 關掉 transition（R4.2、R4.4）。

### C. 藍線跟著手指 — Full Block（碰既有手勢與外殼的銜接，有盡頭與放手三種結果）

`Pager` 已有 `dragX`、`dragging`、`edge`、`settling`（#1686）。這一塊只新增：把它們換算成「藍線偏移幾格」，寫進外殼的 CSS 變數。

| 變數 | 值 |
|---|---|
| `--m-swipe` | 拖動中 = `-dragX / 一頁寬`（往左拖為正，藍線往右）。放手換頁 = `settling`（±1）。其餘 = 0 |
| `data-dragging` | 拖動中為 true，藍線 `transition: none`，直接跟著手指（R3.5） |

| 情況 | 藍線 | 條件 |
|---|---|---|
| 拖動中 | 位置 = `--m-idx + --m-swipe` 格，拖多少走多少 | R3.1 |
| 放手而換頁 | `--m-swipe` 變成 ±1，帶 transition，與頁面的換頁動畫（`SETTLE_MS`）同一個長度、同時結束；`go()` 換網址後 `--m-idx` 變成新的、`--m-swipe` 歸 0，兩者相加不變，所以不跳 | R3.2 |
| 放手而彈回 | `--m-swipe` 歸 0，帶 transition | R3.3 |
| 拖到盡頭 | `dragX` 已經是 #1686 縮小過的值（`0.25` 倍、最多 24px），藍線只走那一小段，放手彈回，不離開第一格或最後一格太遠 | R3.4 |
| reduced-motion | 拖動仍跟手；放手後 transition 關掉，直接到定位 | R4.3 |

寫入方式：`Pager` 用 `useLayoutEffect` 對最近的 `.m-shell` 元素 `style.setProperty("--m-swipe", …)`，不經過外殼的 React 狀態，不重畫外殼（R3.6）。只改一個元素的一個變數，不讀版面（一頁寬用手勢已經在讀的 `clientWidth`，不另外量）。

不改 `swipe.ts`、`useSwipePager.ts` 的任何判斷（R5.7）。

## 7. Data Models

沒有新資料。新增的只有 CSS 變數（`--ind-*`、`--m-idx`、`--m-swipe`）與 hook 的回傳型別（只在 `useSlideIndicator.ts` 內）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant R as 路由
  participant N as 導覽
  participant H as 量位置
  U->>N: 按一格
  N->>R: 換網址
  R-->>N: aria-current 立刻換
  N->>H: 現在那一格變了
  H-->>N: 寫新的位置變數
  N-->>U: 標示 transition 滑過去
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 桌面量位置 | 現在那一格變了、筆數變了、容器或那一格尺寸變了才量。沒有輪詢，沒有計時器；`MainNav` 因為 `tasks` 輪詢重畫時，依賴沒變就不量 | 讀四個 `offset*` 與寫四個變數，不讀整棵樹 |
| 手機藍線位置 | 換頁時寫一個變數一次 | 一個 `setProperty`，不量 |
| 拖動時寫 `--m-swipe` | 手指移動時每個影格一次，只在拖動中 | 一個元素一個變數，不重畫 React 樹，不讀版面 |

兩個乘起來：靜止時是 0；`tasks` 每次輪詢重畫導覽，量位置的次數仍是 0。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 標示元素在、裝飾性 | 元件測試：桌面與手機各有一個標示元素，`aria-hidden`，不是連結，不在 Tab 順序（R5.1、R5.2） |
| `aria-current` 不動 | 元件測試：換頁後只有現在那一格有 `aria-current="page"`，換頁當下就是新的（R1.3、R2.2、R5.2） |
| 桌面位置跟著現在那一格 | 元件測試（jsdom 無版面，用寫死的 `offset*` 假值）：換 `current`，`--ind-x` 等變數是新那一格的值（R1.1、R1.7） |
| 換行不斜滑 | 元件測試：新位置的 `offsetTop` 不同時 `data-instant` 為 true；同一行為 false（R1.6） |
| 不在導覽 | 元件測試：`current` 為 null 時標示 `visible` 為 false；回來那一次 `data-instant`（R1.5、R2.5） |
| 手機按格 | 元件測試：`--m-idx` 等於點的那一格，隔幾格都一樣（R2.1、R2.3） |
| 手機寬度 | CSS 斷言：藍線寬度是分頁列的五分之一，是絕對定位，不佔 grid 格（R2.6、R2.7） |
| 拖動跟手 | 元件測試：模擬 pointer 拖動，`--m-swipe` 隨 `dragX` 變，`data-dragging` 為 true；放手換頁後為 ±1 再歸 0；彈回歸 0（R3.1–R3.3） |
| 盡頭 | 元件測試：第一頁往右拖，`--m-swipe` 的絕對值不超過 24px 對應的格數（R3.4） |
| 減少動態效果 | CSS 斷言：`prefers-reduced-motion: reduce` 底下兩個標示元素的 `transition` 為 `none`；拖動時 `--m-swipe` 仍會變（R4.1–R4.4） |
| 退路 | 元件測試：hook 沒量到時，現在那一格保留自己的底色 class，沒有 `data-slide="on"`（R5.3） |
| 手勢判斷不變 | 現有 `swipe.test.ts`、`useSwipePager` 測試不改、照樣通過（R5.7） |
| 其他保證 | `npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` 照樣通過（R5.5、R5.6） |
| 請求預算 | 測試：`MainNav` 用相同的 props 連續重畫 50 次，量位置的函式呼叫次數不增加（只有一次，來自第一次畫）；拖動 200 次移動事件，`fetch` 為 0，`setProperty` 最多 200 次。上限寫死在測試裡，超過就紅。它跑在 `checks.json` 的 `commands.test` 裡（R3.6） |
| 看得到的手感 | 驗證站證據：桌面錄「按相鄰一格、按隔很遠一格、連按兩格、點進任務頁再回來、窄到換行」；手機視窗 390×844 錄「按分頁列、慢拖看到藍線跟著走、拖過三分之一換頁、拖不夠彈回、第一頁往右拖盡頭」；再各錄一次「減少動態效果」。**驗證站證據：這一項要真瀏覽器，不用核取方塊** |

## 10. Integration & Migration Notes

1. A、B 各自合併，互不等；合併後各自那一邊的導覽就會滑。
2. C 等 B 合併後才做。C 還沒合併前，手機拖動時藍線不跟，換頁後才滑，是可以接受的中間狀態（跟現在比沒有變差）。
3. 沒有資料遷移，沒有 server 改動。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | 桌面導覽有 hover 底色（`--mantine-color-default-hover`），現在那一格自己的底色退場後，hover 在它上面會露出一塊 | A 塊把現在那一格的 hover 底色也設成透明 | 小：只是視覺細節，驗證站錄影看得到 |
| 2 | 桌面用量測，字型載入後寬度會變 | `ResizeObserver` 盯現在那一格，寬度變了就更新 | 低：多一次量測，不輪詢 |
| 3 | 0.2 秒是廠主建議值，與 `SETTLE_MS` 同長 | 寫成一個 CSS 變數 `--nav-slide-ms`，兩邊共用；手感不對只改一個值 | 手感要廠主實際看過才知道 |
| 4 | `Pager` 對 `.m-shell` 寫變數，是跨元件的 DOM 寫入 | 變數名稱固定在 `Pager.tsx` 與 `mobile.css`，測試守它 | 低：只讀寫 `--m-swipe` 一個名字 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1–R1.8 桌面標示滑動 | A |
| R2.1–R2.7 手機藍線滑動 | B |
| R3.1–R3.6 藍線跟著手指 | C |
| R4.1、R4.4 桌面減少動態效果 | A |
| R4.2 手機減少動態效果 | B |
| R4.3 拖動時仍跟手 | C |
| R5.1–R5.4 既有保證（桌面） | A |
| R5.1–R5.4 既有保證（手機） | B |
| R5.5、R5.6 不新增介面、檢查照樣過 | A、B、C |
| R5.7 手勢判斷不變 | C |

塊都對得到驗收條件，驗收條件也都對得到塊。
