# 設計文件 — sticky-header

## 1. Overview

每一頁往下捲，頁首都留在畫面最上面。

電腦版把頁首改成貼頂。手機版的頁首本來就寫了貼頂，但外殼的 `overflow-x: hidden` 讓它失效，改成 `overflow-x: clip`。其他貼頂的東西與跳段位置，都照同一個量到的頁首高度往下讓。

只改樣式與兩支量測用的前端程式。不碰資料，不加路由。

## 2. Goals / Non-Goals

**做：**
- 電腦版與手機版每一頁的頁首固定。
- 貼頂的欄位、列、按鈕停在頁首下面。
- 跳過去的目標停在頁首下面。
- 頁首的下拉選單在固定的頁首裡看得完整。

**不做：**
- requirements.md「本次範圍不包含」那幾條。
- 改手機版貼底列的行為。外殼改了之後，有兩種貼底列會開始生效，這次把它們擋回原樣。見 6.5。
- 改 `specs/design-preview-open/`。那一份不動，它的三條手機規則在這次拿掉。

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| 固定頁首 | 頁首固定、貼頂的東西往下讓、跳段位置、頁首下拉的高度。電腦與手機一起 | Full Block |

只切一個。電腦與手機共用同一組變數與同一支量高度的程式，拆開的話每一半都要廠主看一次證據，而共用的部分兩邊都碰。

## 4. Architecture

頁首高度只量一次，寫成一個變數。其他規則都從它算。

```mermaid
flowchart LR
  A[頁首] --> B[量高度]
  B --> C[頁首高度]
  C --> D[內容區要讓多少]
  C --> E[跳段要讓多少]
  D --> F[貼頂的東西]
  G[抽屜與視窗] --> F
```

| 圖上的字 | 是什麼 |
|---|---|
| 頁首 | 電腦的 `header.top-bar`，手機的 `header.m-header` |
| 量高度 | `useHeaderHeight`，用 `ResizeObserver` |
| 頁首高度 | `--top-bar-h`，寫在根元素上。現在就有，只有電腦版在寫 |
| 內容區要讓多少 | `--page-top`，只在內容區裡有值 |
| 跳段要讓多少 | 根元素的 `scroll-padding-top` |
| 貼頂的東西 | 第 6.3 節那張表 |
| 抽屜與視窗 | 它們畫在內容區外面，拿不到 `--page-top`，所以是 0，照舊 |

**為什麼手機版用 `clip`，不把頁首改成 `position: fixed`：** 改 `fixed` 只救得了頁首。目錄按鈕也要貼住，它需要外殼不是捲動範圍。`clip` 一樣不讓整頁左右捲，repo 裡已經有兩處在用。

## 5. File Structure Plan

| 檔案 | 做什麼 |
|---|---|
| `src/web/nav/useHeaderHeight.ts` | 新增。把 `TopBar.tsx` 裡量高度那一段搬出來 |
| `src/web/nav/TopBar.tsx` | 改用 `useHeaderHeight` |
| `src/web/mobile/MobileShell.tsx` | 手機頁首也用 `useHeaderHeight` |
| `src/web/styles.css` | 頁首貼頂、變數、跳段、貼頂的東西、下拉高度 |
| `src/web/mobile/mobile.css` | 外殼改 `clip`、拿掉三條設計稿頁規則、變數、貼底列擋回原樣 |
| `src/web/docs/ReqHits.module.css` | 拿掉兩條手機規則，那一行改停在頁首下面 |
| `src/web/task/design/DesignPreview.module.css` | 跳段距離不重複算頁首 |
| `src/web/task/position/position.module.css` | 手機的跳段距離不重複算頁首 |
| `src/web/task/useReadingToc.ts` | 「現在讀到哪」從頁首下緣算起 |
| `src/web/stickyHeaderCss.test.ts` | 新增。檢查第 6 節的樣式規則 |
| `src/web/mobile/MobileShellHeader.test.tsx` | 新增。手機頁首高度有寫進變數 |
| `src/web/task/useReadingTocTop.test.tsx` | 新增。跳過去之後目錄標的是那一個標題 |
| `src/web/nav/TopBar.test.tsx` | 改「`.top-wrap` 是 relative 且沒有 z-index」那一條 |
| `src/web/task/design/designPreviewCss.test.ts` | 改手機外殼那一組與跳段距離那一條 |
| `src/web/task/readingTocCss.test.ts` | 改目錄按鈕的 `top` 那一條 |

## 6. Components & Interfaces

### 固定頁首（Full Block）

畫面沒有新的欄位。唯一新用到的值是頁首高度，從頁首元素的 `offsetHeight` 拿。

#### 6.1 變數

| 變數 | 寫在哪 | 值 |
|---|---|---|
| `--top-bar-h` | 根元素，`useHeaderHeight` 寫 | 頁首的 `offsetHeight` |
| `--page-top` | `.shell-main` | `var(--top-bar-h, 64px)` |
| `--page-top` | `.m-main` | `var(--top-bar-h, 48px)` |
| `--page-top` | `.m-pane` | `0px`。分頁自己捲，頁首不在它裡面 |
| `--sticky-base` | `.shell-main`、`.m-main` | `var(--page-top)` |
| `--sticky-base` | `.m-pane` | `0px` |
| `--sticky-base` | 任務抽屜的 `.body` | `-12px`，照舊，不改 |

讀的一方一律寫 `var(--page-top, 0px)`。抽屜、光箱、確認視窗畫在內容區外面，自然是 0。

`useHeaderHeight(ref)`：沒有 `ResizeObserver` 就不量。行為跟 `TopBar.tsx` 現在那一段一樣。

#### 6.2 頁首本身

| 規則 | 改成 |
|---|---|
| `.top-wrap` | `position: sticky`、`top: 0`、`z-index: 100` |
| `.m-shell` | `overflow-x: clip` |
| `.m-shell:has([data-block="design-preview"])` 那三條 | 拿掉 |
| `ReqHits.module.css` 開頭兩條 `:global(.m-shell):has(.bar)` | 拿掉 |
| `.m-header` | 不改 |

100 是 repo 裡註解寫的頁首層數。抽屜是 150，說明視窗 200 以上，光箱 1000，都在它上面。

底色兩邊本來就不透，下框線本來就有，不用改。

#### 6.3 貼頂的東西

下面寫的 `P` 是 `var(--page-top, 0px)`。

| 東西 | 改成 |
|---|---|
| 任務頁左欄 `.three-col-left` | `top: P`，`max-height: calc(100vh - P)` |
| `.decision-right` | `top: calc(P + 8px)`，`max-height: calc(100vh - P - 16px)`。窄視窗那一段不改 |
| 目錄按鈕 `.reading-toc-float` | `top: calc(P + 12px)` |
| 窄視窗、不在抽屜裡的目錄按鈕 | `top: calc(P + 46px)`，讓開「資訊」鈕 |
| 需求最上面那一行 `ReqHits` 的 `.bar` | `top: P` |
| 設計稿的資料夾與檔案列 | 不改。它們照 `--sticky-base` 排，6.1 給了值就會往下讓 |
| 窄視窗的「資訊」鈕 `.info-toggle`，收著 | `top: calc(P + 8px)` |
| 「資訊」鈕，打開 `[aria-expanded="true"]` | `top: 8px`，`z-index: 151` |
| 「資訊」抽屜 `[data-block="info-rail"][data-open="true"]` | `z-index: 150` |
| 窄視窗、不在抽屜裡的任務頁標題列 `.three-col-head` | `padding-right: 56px`，不被「資訊」鈕蓋住 |

「窄視窗」照現有的 `@container (max-width: 900px)`。「不在抽屜裡」用 `.three-col:not([data-in-drawer])`。

表格的表頭、抽屜裡的列，在自己的捲動範圍裡，不改。

#### 6.4 跳過去的目標

| 規則 | 內容 |
|---|---|
| 根元素 | `scroll-padding-top: var(--top-bar-h, 0px)` |
| `.top-wrap *`、`.m-header *` | `scroll-margin-top: calc(-1 * var(--top-bar-h, 0px))` |
| 設計稿裡的標題 | `scroll-margin-top: calc(var(--sticky-base, 0px) - P + var(--head-h) * (var(--depth, 0) + 1))` |
| 執行紀錄定位 `.framed`，寬 640 以下 | `scroll-margin-top: calc(64px - P)` |

第一條一次管住所有跳到某處的動作：目錄、跳段按鈕、需求定位、決定定位。不用一個一個改。

第二條是防呆。有第一條之後，鍵盤聚焦到頁首裡的按鈕時，瀏覽器可能以為它被擋住而把頁面往上捲。負的值把它抵銷。

第三、四條：原本的值已經含了頁首，或含了貼住的列。扣掉 `P` 才不會算兩次。抽屜裡 `P` 是 0，結果跟現在一樣。

`useReadingToc` 判斷「現在讀到哪」的兩個地方：
- 上緣線改成 `Math.max(el 的上緣, pageTop) + 8`。
- `IntersectionObserver` 的 `rootMargin` 上邊改成 `-pageTop`。
- `pageTop` 是從 `el` 讀到的 `--page-top`，讀不到就是 0。

#### 6.5 手機版的貼底列照舊

外殼改成 `clip` 之後，裡面寫了貼底的東西會開始生效。這一筆只處理頂端，所以擋回原樣：

```
.m-shell .action-dock:not([data-flow]),
.m-shell [data-block="return-bar"]:not(.spec-bar *) { position: relative; }
```

`.spec-bar` 裡的決定列要排除。`.spec-bar` 自己會捲，那裡的貼底現在就有作用。

其他貼底的東西，手機版本來就另有 `fixed` 或 `static` 的規則，不受影響。

#### 6.6 頁首的下拉

頁首固定之後，下拉超出視窗的部分捲不到。下拉的高度要照頁首實際高度算。下面寫的 `H` 是 `var(--top-bar-h, 64px)`。

| 下拉 | 改成 |
|---|---|
| `.settings-popover` | `max-height: calc(100dvh - H - 16px)` |
| `.bell-scroll` | `height: min(560px, calc(100vh - H - 32px))`，`max-height: calc(100vh - H - 32px)` |
| `.repo-popover` | `max-height: calc(100dvh - H - 16px)`，`overflow-y: auto` |

頁首一行時，前兩個算出來跟現在一樣。手機版的鈴鐺清單有自己的規則，不改。

## 7. Data Models

沒有。

## 8. System Flows

1. 頁首畫出來，`ResizeObserver` 量高度，寫 `--top-bar-h`。
2. 視窗變窄、頁首換行，它再量一次。貼頂的位置由樣式跟著算，不用重新整理。
3. 廠主點目錄，瀏覽器照根元素的 `scroll-padding-top` 停在頁首下面。

`ResizeObserver` 只在頁首大小改變時叫一次，做一件事：寫一個變數。沒有新的輪詢、計時器或路由。

## 9. Testing Strategy

**CI 跑得到的：**

| 測什麼 | 怎麼測 |
|---|---|
| 6.2、6.3、6.4、6.5、6.6 的樣式規則 | 讀樣式檔比對，跟現有的 `designPreviewCss.test.ts` 同一種做法 |
| 手機頁首高度寫進變數 | 換掉 `ResizeObserver`，跟 `TopBar.test.tsx` 那一組同一種做法 |
| 目錄「現在讀到哪」 | 給 `--page-top` 與標題位置，看標的是哪一個 |

這些測試不排版。實際樣子要在預覽裡看。

**預覽裡看的。** 情境用已經登記的，不用新增：

| 要看什麼 | 情境的名字 |
|---|---|
| 長頁面捲到底，頁首與選單 | 「按鈕列貼底：長內文的驗證頁」 |
| 資料夾列停在頁首下面 | 「設計稿預設打開」 |
| 目錄按鈕與點目錄 | 「浮動目錄：標題夠多」 |
| 跳到需求 | 「對應需求」 |
| 窄視窗、資訊鈕、頁首兩行 | 「手機與窄視窗」，任務用上面那幾筆 |
| 確認視窗 | 「腳手架差異：關卡會變鬆」，按升級那一顆 |
| 光箱 | 「光箱：很多張的縮圖列，沒有標註」 |
| 短頁面沒有捲軸 | 手機用「手機完整歷史頁」的 `#/m/task/999999/history`。電腦開 `#/task/abc` |

左欄捲到最後一項：把視窗高度縮到 400 左右就看得到，不用造資料。

## 10. Integration & Migration Notes

一個 PR，沒有資料要搬，沒有上線順序。

#3470、#3461、#3435 也會改畫面。後做的那一筆照各任務寫的檢查：頁首的圖示按得到、新的貼頂東西停在頁首下面。新的貼頂東西用 `var(--page-top, 0px)`。

## 11. Open Questions / Risks

沒有要廠主回答的題目。

| 風險 | 說明 | 怎麼看 |
|---|---|---|
| 「決定頁的右欄」現在沒有畫面在用 | `.decision-right` 只剩測試在畫。現在的決定頁是任務頁，它的右欄不貼頂，跟著頁面捲，按鈕本來就捲得到。Requirement 2 第 5 條的那一項與第 6 條因此本來就成立。樣式照 6.3 改，以後接回畫面才不會被蓋住 | 不排畫面證據 |
| 「資訊」抽屜蓋不過頁首 | 抽屜畫在任務頁裡面。repo 裡抽屜樣式的註解顯示外層不會把它關住，但沒有實際看過 | 預覽裡打開抽屜看 |
| 通知提示蓋住「資訊」鈕 | 兩個都在頁首下面的右上角。提示在上面，按叉收掉就按得到 | 不處理 |
| 頁首裡的設定視窗在任務抽屜下面 | 頁首多了層數，它裡面開的東西不會高過抽屜。抽屜打開時本來就蓋住右上角那幾顆按鈕 | 不處理 |
| 外迴圈的圖示 | 現在頁首還沒有。#3470 先合併的話，Requirement 1 第 9 條要看一次 | 合併順序決定 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 哪一節 |
|---|---|---|
| 1.1 | 固定頁首 | 6.2 |
| 1.2 | 固定頁首 | 6.2 |
| 1.3 | 固定頁首 | 6.2 |
| 1.4 | 固定頁首 | 6.2、6.4、6.6 |
| 1.5 | 固定頁首 | 6.2 只改貼頂與層數 |
| 1.6 | 固定頁首 | 6.2 `clip` |
| 1.7 | 固定頁首 | 6.2 貼頂不佔高度 |
| 1.8 | 固定頁首 | 6.2 底色 |
| 1.9 | 固定頁首 | 11 |
| 2.1 | 固定頁首 | 6.3 |
| 2.2 | 固定頁首 | 6.3 |
| 2.3 | 固定頁首 | 6.2、6.3 |
| 2.4 | 固定頁首 | 6.1、6.3 |
| 2.5 | 固定頁首 | 6.3、11 |
| 2.6 | 固定頁首 | 6.3、11 |
| 2.7 | 固定頁首 | 6.1 抽屜裡是 0 |
| 3.1 | 固定頁首 | 6.4 |
| 3.2 | 固定頁首 | 6.4 |
| 3.3 | 固定頁首 | 6.4 |
| 4.1 | 固定頁首 | 6.1、6.3 |
| 4.2 | 固定頁首 | 6.1、6.4 |
| 4.3 | 固定頁首 | 8 |
| 5.1 | 固定頁首 | 6.2、6.3 |
| 5.2 | 固定頁首 | 6.2 |
| 5.3 | 固定頁首 | 6.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3435 | 不是，只是改同一個檔案。它拿掉舊的 `.history-*` 樣式 | 不用等 |
| #3470 | 不是，只是改同一個檔案。它在頁首加一個圖示，這一筆量頁首高度、讓它貼頂 | 不用等 |
