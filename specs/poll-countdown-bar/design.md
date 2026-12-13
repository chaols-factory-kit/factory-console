# 技術設計 — poll-countdown-bar

## 1. Overview

首頁頂端列下緣加一條 3px 的倒數進度條，讀 `usePoll` 已經有的 `status` 與 `intervalMs`，用 CSS 動畫從滿縮到空。請求中（`status === "reading"`）停在空，回應回來（`reading` 結束，成功失敗都算）換一個 key 重掛，動畫從頭跑。`StaleBanner` 的文字改成「資料於 HH:MM 更新」。

不改 `usePoll` 的排程、`/api/poll`、任何 server 介面與任務資料。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 首頁進度條，跟著 `intervalMs`，含預覽的 `seed-poll-ms` | 其他頁、展示版的進度條 |
| 請求中停住，回應才重新倒數 | 換顏色、進度條上的文字 |
| 減少動態時整條不畫 | 動 `UpdatedAt` 那行（沒畫在畫面上，廠主說不要） |
| `staleText` 改文字 | 改重讀間隔、重試方式、請求次數 |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 橫幅文字 | `staleText` 改成「資料於 HH:MM 更新」，並更新用到它的測試 |
| 2 | 倒數進度條 | 新元件 `PollBar`、`Shell` 在首頁掛它、樣式、減少動態、測試 |

兩塊互不點名對方新增的東西，可並行。

## 4. Architecture

```mermaid
flowchart LR
  A[usePoll] -->|status, intervalMs| B[App.tsx 首頁 Shell]
  B -->|poll prop| C[Shell]
  C --> D[PollBar]
  E[usePageVisible] --> D
  D --> F[CSS 動畫]
```

| 節點 | 說明 |
|---|---|
| usePoll | 不改。`status` 已經有 `reading`，`intervalMs` 已經有 |
| Shell | 首頁而且有 `poll` 時，在 `TopBar` 後面畫 `PollBar` |
| PollBar | 自己數「一輪」：`status` 離開 `reading` 就加一，當 key |
| usePageVisible | 既有。背景時暫停動畫 |
| CSS | `transform: scaleX` 動畫，`prefers-reduced-motion: reduce` 時 `display: none` |

進度條在 `TopBar` 外面、`Shell` 裡面，不動 `TopBar` 的高度，也不影響 `--top-bar-h`。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/poll/UpdatedAt.tsx` | 改 `staleText` 的文字 | 1 |
| `src/web/poll/UpdatedAt.test.tsx` | 改斷言 | 1 |
| `src/web/poll/App.poll.test.tsx` | 改斷言 | 1 |
| `src/web/poll/PollBar.tsx` | 新增 | 2 |
| `src/web/poll/PollBar.test.tsx` | 新增 | 2 |
| `src/web/nav/TopBar.tsx` | `PollView` 加 `status` | 2 |
| `src/web/Shell.tsx` | 首頁畫 `PollBar` | 2 |
| `src/web/App.tsx` | 傳給 Shell 的 `poll` 加 `status` | 2 |
| `src/web/styles.css` | 加 `.poll-bar` 樣式；減少動態那條放檔尾 | 2 |

`PollView`（TopBar.tsx）是前端元件的 props 型別，不是資料模型，加一個 `status` 欄位不碰 server 與任務資料（Requirement 6 第 2 條）。

## 6. Components & Interfaces

### 6.1 橫幅文字（Summary Only）

`staleText(at)` 回傳 `資料於 ${formatClock(at)} 更新`。`StaleBanner` 與 `UpdatedAt` 的警告圖示與框線不動。

### 6.2 PollBar（Full Block）

`PollBar({ status, intervalMs })`，沒有其他來源。

| 欄位 | 從哪來 |
|---|---|
| 一輪的長度 | `usePoll` 回傳的 `intervalMs`（既有），經 `Shell` 的 `poll` prop 傳入。seed 模式已經跟 `seed-poll-ms` |
| 現在是不是請求中 | `usePoll` 回傳的 `status`（既有 `PollStatus`），要經 `PollView` 新加的 `status` 傳入 |
| 分頁看不看得見 | `usePageVisible()`（既有） |

行為：

| 狀態 | 畫面 |
|---|---|
| `status === "reading"` | 空（`scaleX(0)`），沒有動畫 |
| 其他，分頁看得見 | 動畫：`scaleX(1)` → `scaleX(0)`，時間 `intervalMs`，`linear`，`forwards` |
| 其他，分頁在背景 | 動畫 `animation-play-state: paused` |
| `status === "off"` | 不畫（回 `null`） |

輪次：元件用 `useRef` 記上一個 `status`，從 `reading` 變成別的就把計數加一，計數當進度條元素的 `key`，所以每次回應回來元素重掛、動畫從滿重跑。第一次掛上（還沒讀過）就是滿的、開始倒數。

DOM：一個 `<div className="poll-bar" aria-hidden="true">`，裡面一個 `<div className="poll-bar-fill">`，沒有文字。軌道淡灰，填色是主題強調藍，用主題變數，不寫死色碼。成功與失敗同色。

邊界條件：

| 情況 | 結果 |
|---|---|
| `intervalMs` 變了（預覽換間隔） | 元素重掛，新間隔從滿開始 |
| 分頁背景 → 前景，`usePoll` 馬上重讀 | `status` 變 `reading`，停在空，回應後重掛 |
| 背景時沒有請求中，切回來時 `usePoll` 已被動重讀 | 同上 |
| 回首頁時 `usePoll` 馬上重讀 | 掛上的第一個畫面可能有一幀是滿的，隨即變 `reading`。可接受 |
| 讀失敗 | `status` 經 `reading` → `stale`，離開 `reading`，照成功一樣重掛倒數 |

### 6.3 Shell（Summary Only）

首頁而且 `poll !== undefined` 時，在 `<TopBar>` 後面畫 `<PollBar status intervalMs />`。其他頁與展示版（`usePoll` 在展示版不輪詢，`App.tsx` 傳的 `status` 不會是 `reading`，展示版另在 6.4 處理）。

### 6.4 展示版與減少動態（Summary Only）

| 情況 | 做法 |
|---|---|
| 展示版 | `PollBar` 在 `SHOWCASE` 為真時回 `null`（既有旗標 `src/web/showcase/flag.ts`） |
| 減少動態 | 樣式 `@media (prefers-reduced-motion: reduce) { .poll-bar { display: none; } }`，放在 `styles.css` 檔尾。`loadingStyles.test.ts` 取的是檔裡第一條 `prefers-reduced-motion`，不能放前面 |

## 7. Data Models

沒有新的資料。`PollView`（前端 props）加 `status: PollStatus`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as usePoll
  participant B as PollBar
  P->>B: status fresh（滿，開始縮）
  B->>B: 縮到空
  P->>B: status reading（停在空）
  P->>B: status fresh 或 stale（重掛，重新填滿）
```

**頻率與成本（4.6）：**

| | 多久一次 | 一次多貴 |
|---|---|---|
| `PollBar` 重新渲染 | 每次 `status` 或 `visible` 變，一輪約 2 次 | 一個 div，無讀取 |
| 進度條動畫 | 瀏覽器合成器，不經 React | 一個 `transform` 動畫，不觸發排版 |
| 請求 | 不新增，不改 | 不新增 |

沒有 `setInterval`、`requestAnimationFrame`、輪詢或讀檔，所以進度條對機器的成本是零個請求。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `staleText` 文字 | 單元測試 |
| `PollBar`：fresh 有動畫、`reading` 停在空、`reading` → `fresh` 與 `reading` → `stale` 都重掛、`off` 不畫 | 元件測試，看 class 與 `key` 造成的元素替換 |
| `PollBar` 用 `intervalMs` 當動畫時間 | 元件測試看行內 `animationDuration` |
| 背景暫停 | 把 `document.visibilityState` 設 `hidden`，看暫停 class |
| 沒有文字、`aria-hidden` | 元件測試 |
| 首頁畫、其他頁不畫、展示版不畫 | `Shell` 測試 |
| 減少動態整條不畫 | 讀 `styles.css`，檢查 `.poll-bar` 在 `prefers-reduced-motion: reduce` 裡 `display: none`，而且那一條不在檔裡第一條 |
| 請求預算 | 在 `App.poll.test.tsx` 用假時鐘跑 3 輪，數 `/api/poll` 請求恰好 3 次，證明進度條沒有多打。上限寫死 |
| 完整 | `npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` |

## 10. Integration & Migration Notes

兩塊可任意順序合併。沒有 migration，沒有新的初始資料，不改 `contract.json` 的 `preview.scenarios`（預覽既有的 `seed-poll-ms` 已經夠看倒數）。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 回首頁第一幀 | 見 6.2 邊界條件，可能閃一幀滿。不處理，看證據再說 |
| 動畫時間與真實時間 | 動畫照 `intervalMs` 走，請求耗時不在內，所以縮到空的時刻與請求發出的時刻差在瀏覽器計時誤差內。分頁背景暫停時，計時器被 `pause` 清掉，切回來會馬上讀，所以兩者不會失去對齊 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 頂端下緣細進度條 | 6.2、6.3 |
| R1.2 首頁以外不畫 | 6.3 |
| R1.3 展示版不畫 | 6.4 |
| R2.1 重讀結束重新填滿並倒數 | 6.2 輪次 |
| R2.2 倒數走完停在空 | 6.2 `forwards` |
| R2.3 請求中停住 | 6.2 `reading` |
| R2.4 從請求結束開始倒數 | 6.2 輪次（離開 `reading` 才重掛） |
| R2.5 `seed-poll-ms` | 6.2 `intervalMs` |
| R2.6 背景暫停 | 6.2 `visible` |
| R2.7、R2.8 切回、回首頁馬上讀就停住 | 6.2 邊界條件 |
| R2.9 失敗照成功 | 6.2 邊界條件 |
| R3.1 同色 | 6.2 DOM |
| R3.2 沒有文字 | 6.2 DOM |
| R3.3 螢幕閱讀器不念 | 6.2 `aria-hidden` |
| R4.1 減少動態不畫 | 6.4 |
| R5.1–R5.3 橫幅 | 6.1 |
| R6.1 不改重讀 | 第 1、8 節，不改 `usePoll` |
| R6.2 不新增型別欄位或 server 介面 | 第 7 節（只有前端 props） |
| R6.3 無控制項無憑證 | 6.2 DOM |
| R6.4 四條指令 | 第 9 節 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R5 |
| 6.2 | R1.1、R2、R3 |
| 6.3 | R1.1、R1.2 |
| 6.4 | R1.3、R4 |
