# 設計文件 — mobile-swipe-smooth

## 1. Overview

改 `specs/mobile-swipe-tabs/` 做出來的橫帶。不加功能，修兩件事：拖動時卡、換頁後閃。

原因沒有在真機上重現過。下面的原因是**讀 code 讀出來的**，每一條都配一個測試去證實或推翻。測試先寫、先紅，才改 code。

| # | 症狀 | 在 code 裡看到的原因 | 在哪 |
|---|---|---|---|
| 1 | 拖動卡 | 每一次 `pointermove` 都 `setDragX`、`setEdge`、`setDragging`，`Pager` 整個重算。重算時對左右兩個隔壁各呼叫一次 `renderTab(t)`，每次都產生新的元素樹，隔壁整頁跟著對一次 | `useSwipePager.ts`、`Pager.tsx` |
| 2 | 拖動卡 | 每次重算的 layout effect 在 `.m-shell` 上寫 `--m-swipe`。自訂屬性會被繼承，改它等於讓整個外殼底下的元素都重算樣式 | `Pager.tsx` |
| 3 | 換頁閃 | 計時器到了換網址，`tab` 變了，但 `settling` 要到下一個 effect 才歸零。這中間有一幀：帶子還偏著一整格、`data-settling` 還在，於是帶子從 −200% 往 −100% 滑回來，露出錯的窗格 | `Pager.tsx` 的 `useEffect(() => setSettling(null), [tab])` |
| 4 | 換頁閃（待證實） | 隔壁窗格用 `renderTab(t)`，變成目前窗格後用 `children`。兩者應是同一個型別，但沒有測試守著。若不是，換頁時整頁重掛 | `Pager.tsx`、`App.tsx` 的 `pageForTab` |

原因 1、2 屬於「卡」，3、4 屬於「閃」。兩組互不依賴，所以拆兩塊。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 拖動期間 React 不重畫任何窗格 | 改換頁門檻、邊緣阻力、斜拖判斷（`swipe.ts` 不動） |
| 換頁那一幀就是靜止位置，沒有殘留的動畫 | 改動畫長度與曲線（仍是 200ms ease-out） |
| 兩個測試：重畫次數、重掛 | 改預讀隔壁的時機（`ReadyRegistry.tsx`、`App.tsx` 的預讀條件不動） |
| 錄影與逐幀截圖交給驗證站 | 換成別的動畫套件 |

## 3. Boundary Commitments

| Boundary | 內容 | 可獨立合併 |
|---|---|---|
| A. 拖動不重畫 | 原因 1、2。拖動位置不進 React state；橫帶位移與藍線量直接寫 DOM；重畫次數的測試 | 是 |
| B. 換頁不閃 | 原因 3、4。換頁那一幀歸零；重掛的測試；若測出原因 4 成立就一併修 | 是，但同改 `Pager.tsx`，排在 A 之後 |

## 4. Architecture

```mermaid
flowchart LR
  P[pointermove] --> H[useSwipePager]
  H -->|每幀一次| D[onDrag 直接寫 DOM]
  D --> S[橫帶 transform]
  D --> T[藍線 --m-swipe]
  H -->|鎖橫與放手才呼叫| R[React state]
  R --> V[Pager 重算]
```

| 步驟 | 說明 |
|---|---|
| 拖動中 | 手指移動不進 React。`useSwipePager` 把最新的 `dx` 記在 ref，用 `requestAnimationFrame` 合併成每幀一次 `onDrag(dx)` |
| `onDrag` | 由 `Pager` 提供，只做兩個 DOM 寫入：橫帶的 `transform`，與藍線的 `--m-swipe` |
| React state | 只在兩個時間點變：鎖橫那一刻（`dragging` 為真，`edge` 設值）與放手那一刻（`dragging` 為假，進入換頁或彈回）。邊緣狀態在拖動中跨過邊界時才變，不是每次移動 |
| 放手 | 先把當下位置寫成橫帶的 inline `transform`，再切到有 transition 的目標位置，動畫從手指放開的地方接著走 |

橫帶的 `transform` 完全由 `Pager` 用 ref 寫，**不再放進 React 的 `style` prop**。React 與手寫的值並存時，React 看到自己的值沒變就不寫，DOM 會停在手寫的舊值上。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/mobile/useSwipePager.ts` | 改：不再回傳 `dragX` state；新增 `onDrag` 選項；用 rAF 合併 | A |
| `src/web/mobile/Pager.tsx` | 改：橫帶位移改 ref 寫入；藍線量寫到 `.m-tab-bar` 自己身上；`settling` 帶出處的分頁 | A、B |
| `src/web/mobile/mobile.css` | 改：`.m-tab-bar` 的 `translate` 讀它自己身上的 `--m-swipe`；拿掉 `.m-shell` 那一層的依賴 | A |
| `src/web/mobile/PagerDrag.test.tsx` | 新增：重畫次數 | A |
| `src/web/mobile/PagerSettle.test.tsx` | 新增：換頁前後重掛、換頁那一幀的位移 | B |
| `src/web/mobile/Pager.test.tsx` | 照舊通過，必要時只改它讀 `dragX` 的地方 | A |
| `src/web/mobile/swipe.ts`、`swipe.test.ts` | 不動 | — |

## 6. Components & Interfaces

### 6.1 `useSwipePager`（Full Block）

深度：Full Block。它是手勢進 React 的唯一入口，改錯會壞所有拖動。

| 項目 | 規格 |
|---|---|
| 新選項 `onDrag` | `(dx: number) => void`。鎖橫之後，每個動畫幀最多呼叫一次，`dx` 是 `decideSwipe` 算出的 `dragX`（盡頭已套阻力與 24px 上限） |
| 回傳 | `bind`、`edge`、`dragging`。**拿掉 `dragX`** |
| `edge` | 只在值變了才 `setEdge`，用 ref 記上一個值比對 |
| `dragging` | 鎖橫時設真，`reset` 時設假。只有這兩次 |
| 放手 | `finish` 取消還沒跑的 rAF，用放開那一刻的位置呼叫一次 `onDrag`，再 `reset()`、`onSettle(delta)` |
| 取消 | `pointercancel` 同上，`onSettle(0)` |
| 卸載 | 取消 rAF |
| 不變 | `decideSwipe` 的輸入輸出、`findScroller`、鎖橫後交還給內部捲動的行為 |

邊界條件：同一幀內多次移動只取最後一次。放手時沒有排隊的幀也要寫一次，不然最後一個位置丟了，動畫會從舊位置起跳。

### 6.2 `Pager`（Full Block）

深度：Full Block。換頁那一幀的歸零邏輯在這裡。

| 項目 | 規格 |
|---|---|
| 橫帶位移 | 一個 `applyOffset(px, animate)`，寫橫帶的 `style.transform` 與 `data-settling`。拖動中 `animate` 為假 |
| 藍線量 | `onDrag` 與 settle 時，把 `--m-swipe` 寫在 `.m-tab-bar` 元素自己的 `style` 上，不寫 `.m-shell`。`data-dragging` 仍在 `.m-shell`，只在鎖橫與放手時變 |
| `settling` 的型別 | 從 `-1 \| 0 \| 1 \| null` 改成 `{ from: Tab; delta: -1 \| 0 \| 1 } \| null`。**只有 `from === tab` 才算數**，算數的判斷在 render 裡做 |
| 換頁那一幀 | 網址換掉、`tab` 變了的那一次 render，`from !== tab`，所以位移是 −100%、`data-settling` 不設。不用等 effect |
| 清掉舊的 `settling` | 用 `useLayoutEffect`，只做清理，不是歸零的唯一途徑 |
| `renderTab` | 不變。**不在拖動期間被呼叫**（因為 `Pager` 不重算） |
| 目前窗格與隔壁窗格的形狀 | 見 6.3 |

### 6.3 目前窗格與隔壁窗格同型（Summary Only）

測試先證實原因 4 是否成立：同一個頁面在隔壁時掛一次，換成目前頁後它的元素是不是同一個。成立不了（現況就是同型）就只留測試；成立就改成目前窗格也走 `renderTab(tab)`（有給時），讓兩邊是同一個呼叫。這是 `Pager.tsx` 內的改動，不動 `App.tsx`。

### 6.4 畫面上的欄位

沒有新畫面、沒有新欄位。

## 7. Data Models

沒有新的資料模型。唯一的型別變動是 `Pager` 內部的 `settling`（見 6.2），不匯出。

## 8. System Flows

```mermaid
sequenceDiagram
  participant F as 手指
  participant H as useSwipePager
  participant P as Pager
  participant U as 網址
  F->>H: 移動（鎖橫前）
  H->>P: 鎖橫：dragging 設真
  F->>H: 移動（每秒約 60 到 120 次）
  H->>P: 每幀一次 onDrag，寫 DOM
  F->>H: 放開
  H->>P: 最後一次 onDrag，onSettle
  P->>P: 寫目前位置，再切到目標位置，200ms 動畫
  P->>U: 動畫完，換網址
  U->>P: tab 變了
  P->>P: 同一次 render 就是靜止位置，無動畫
```

### 8.1 多久一次 × 一次多貴

| | 多久一次 | 一次做多少事 |
|---|---|---|
| 現況：拖動中每次移動 | 每秒約 60 到 120 次（觸控取樣率） | 三次 `setState`、整個 `Pager` 重算、兩個隔壁頁各重建一次元素樹、一次 `.m-shell` 自訂屬性寫入（整個外殼重算樣式） |
| 改後：拖動中 | 每秒最多 60 次（每幀一次） | 零次 React 重算、兩次 DOM 樣式寫入（橫帶、藍線） |
| 改後：鎖橫、放手 | 每次手勢各一次 | 一次 `Pager` 重算 |
| 隔壁窗格內容 | 拖動期間 0 次重畫 | 預讀仍照 `ReadyRegistry` 現在的時機與次數 |

時鐘與資料分開：這一塊沒有計時器，不碰「畫面上的現在」。

## 9. Testing Strategy

測試工具是 Vitest 與 jsdom，沿用 `Pager.test.tsx` 的做法（送 pointer 事件、`rAF` 用假計時器推）。

| 測試 | 檔案 | 檢查什麼 | 擋的是 |
|---|---|---|---|
| 重畫預算 | `PagerDrag.test.tsx` | `renderTab` 與目前頁的測試元件各自數 render。鎖橫後送 200 次移動事件、推 60 幀：`renderTab` 被呼叫的次數增加 0，隔壁頁與目前頁 render 增加 0，`Pager` 本身 render 增加 ≤ 2（鎖橫、放手各一）。上限寫死在測試裡 | 原因 1 |
| 位置跟上手指 | `PagerDrag.test.tsx` | 移動到 `dx = -120` 並推一幀，橫帶的 inline `transform` 含 `-120px`；連續移動後最後一幀是最後一個位置 | Requirement 1.1 |
| 放手接續 | `PagerDrag.test.tsx` | 放手時橫帶 inline `transform` 先是放手位置，之後才是目標位置，不經過起點 | Requirement 1.4 |
| 藍線不碰外殼 | `PagerDrag.test.tsx` | 拖動中 `.m-shell` 的 `style` 沒有 `--m-swipe`；`.m-tab-bar` 有 | 原因 2 |
| 不重掛 | `PagerSettle.test.tsx` | 隔壁頁放一個掛載計數的元件（mount 與 unmount 各數）。放手、推 200ms、網址換掉之後，它的 mount 仍是 1、unmount 是 0 | Requirement 2.2、3.2 |
| 換頁那一幀 | `PagerSettle.test.tsx` | 網址換掉的同一次 render，橫帶沒有 `data-settling`、位移是 −100% | 原因 3 |
| 捲動與展開保留 | `PagerSettle.test.tsx` | 隔壁窗格內有一個已展開的元件與捲動位置，換頁後同一個節點、`scrollTop` 與展開狀態不變 | Requirement 2.3 |
| 隔壁讀取中 | `PagerSettle.test.tsx` | 隔壁頁讀取中時換頁，目前窗格第一個畫面就是讀取畫面，不是空的 | Requirement 2.4 |
| 既有測試 | `swipe.test.ts`、`Pager.test.tsx`、`PagerPreload.test.tsx` | 全數照舊通過 | Requirement 4.1、4.2 |

這些測試跑在 `checks.json` 的 `commands.test` 裡，CI 擋得到。

真瀏覽器的部分交給驗證站：手機尺寸加模擬觸控，錄拖動與換頁，再對換頁前後逐幀截圖，看有沒有白畫面。jsdom 不畫圖，這一段它量不到。

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 1 | A 先合併。它改 `useSwipePager` 的回傳，拿掉 `dragX` |
| 2 | B 接著做，同一個 `Pager.tsx`，在 A 合併後的版本上改，免得兩邊衝突 |

沒有資料遷移，沒有新依賴，沒有新的預覽情境（不動 `contract.json` 的 `preview.scenarios`）。

## 11. Open Questions / Risks

| # | 項目 | 怎麼辦 |
|---|---|---|
| 1 | 原因都是讀 code 推的，沒有真機量過。A、B 改完卡或閃還在的話，原因是別處 | 驗證站的錄影與逐幀截圖會看到。看到了開新任務，不在這一筆硬補 |
| 2 | `will-change: transform` 讓橫帶是獨立圖層。三個窗格都是整頁寬，記憶體吃得多 | 不改。要量得到問題才處理 |
| 3 | 原因 4 能不能成立，要測了才知道 | B 的第一步就是那個測試。紅了就修，綠了只留測試 |
| 4 | 真瀏覽器的 `pointermove` 有 coalesced events，rAF 合併後最後的位置不受影響，但中間點會丟 | 可接受：畫面本來就是每幀一次 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1 條 | 6.1 `onDrag` 每幀一次；6.2 `applyOffset` |
| Requirement 1 第 2 條 | 6.2 `renderTab` 不在拖動期間被呼叫；第 4 節 React 不重算 |
| Requirement 1 第 3 條 | 6.1 `dragging` 與 `edge` 只在兩個時間點變 |
| Requirement 1 第 4 條 | 6.1 放手；第 8 節時序 |
| Requirement 1 第 5 條 | 6.2 藍線量寫在自己身上；8.1 每幀兩次 DOM 寫入 |
| Requirement 2 第 1 條 | 6.2 換頁那一幀；6.3 |
| Requirement 2 第 2 條 | 6.3；第 9 節不重掛 |
| Requirement 2 第 3 條 | 6.3；第 9 節捲動與展開保留 |
| Requirement 2 第 4 條 | 6.3；第 9 節隔壁讀取中 |
| Requirement 3 第 1 條 | 第 9 節重畫預算 |
| Requirement 3 第 2 條 | 第 9 節不重掛 |
| Requirement 3 第 3 條 | 第 9 節最後一段：驗證站證據 |
| Requirement 4 第 1 條 | 第 2 節不動 `swipe.ts`；第 9 節既有測試 |
| Requirement 4 第 2 條 | 第 2 節不動預讀；第 9 節既有測試 |
| Requirement 4 第 3 條 | 6.2 橫帶外層 `overflow` 不變；第 9 節既有測試 |

## 跟別的規格重疊

這一份不新增跨規格共用的名字。`Pager.tsx`、`useSwipePager.ts`、`mobile.css` 屬於已完成的 `mobile-swipe-tabs`，那一份是 `done`，不會再改。
