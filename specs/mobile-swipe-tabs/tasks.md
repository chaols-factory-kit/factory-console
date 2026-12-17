# 實作任務 — mobile-swipe-tabs

- [x] 1. A. 手勢核心
- [x] 1.1 手勢判斷純函式與 hook
  - 新增 `src/web/mobile/swipe.ts`：`decideSwipe`（8px 方向鎖定、三分之一寬、0.5 px/ms 速度、盡頭 0.25 阻力上限 24px）、`findScroller`、具名常數
  - 新增 `src/web/mobile/useSwipePager.ts`：回傳 `bind`、`dragX`、`edge`、`dragging`；`enabled` 為 false 時不收事件
  - 新增 `src/web/mobile/swipe.test.ts`
  - 不接進任何畫面，不改既有檔案
  - 可觀察完成狀態：測試涵蓋「橫大於直鎖橫、鎖了不改」「剛好三分之一不換、超過換」「速度夠快方向相同換、方向相反不換」「第一頁往右與最後一頁往左 stay 且拖動量不超過 24px 並回報 edge」「輸入框回 blocked」「還捲得動的橫向區塊回 inner、捲到頭的回 pager」；`git diff` 只有上述三個新檔
  - _Requirements: 1.4, 1.5, 1.6, 2.1, 2.2, 2.4, 3.1, 3.2_
  - _Boundary: A. 手勢核心_

- [x] 2. B. 窗格外殼
- [x] 2.1 橫帶與窗格
  - 新增 `src/web/mobile/Pager.tsx`，`MobileShell` 在 `m-line`、`m-home`、`m-done`、`m-specs`、`m-more` 用它；匯出 `neighborsOf(tab)`
  - 換頁動畫結束後把網址換成新分頁的 href；`prefers-reduced-motion` 不動畫
  - `mobile.css`：橫帶、窗格各自垂直捲動、外層 `overflow: hidden`、`touch-action: pan-y`、盡頭細線
  - 隔壁窗格先是空殼（`inert`、`aria-hidden`）
  - 通知泡泡、頂端、分頁列留在窗格外面
  - 可觀察完成狀態：測試看得到「五個根路由有橫帶，其餘九條路由（`m-task`、`m-spec`、`m-answer`、`m-review`、`m-verify`、`m-learn`、`m-new-task`、`m-dispatch`、`m-spec-view`）沒有，拖動不回應」「模擬放手換頁後 `location.hash` 是新分頁的 href、`aria-current` 在新的一格」「按分頁列的格照舊換頁」「第一頁往右拖不換頁」「外層 `overflow-x` 為 hidden」；現有各手機頁測試全數照舊通過
  - 驗證站證據：慢拖看到隔壁窗格滑進來、過三分之一放手換頁、不夠彈回、第一頁往右出細線（隔壁此時還是空的，內容由第 3 塊補）
  - _Requirements: 1.1, 1.7, 1.8, 2.3, 3.1, 3.2, 5.1, 5.3_
  - _Boundary: B. 窗格外殼_

- [x] 3. C. 背景預讀隔壁
- [x] 3.1 隔壁頁掛進隔壁窗格並隔離登記
  - `src/web/App.tsx`：把五個分頁根路由那幾支抽成 `pageForTab(tab)`，目前窗格與隔壁窗格共用；目前頁 `ready` 之後才掛左右隔壁，掛過的不卸載、不重掛
  - `src/web/ready/ReadyRegistry.tsx`：加隔壁窗格用的隔離登記，裡面的 `ReadyWhen`、`useIsReady` 不影響目前頁
  - `closedToRead`：目前頁的隔壁是已完成時也讀已關任務的關係，key 不變不重讀
  - 先確認五個頁面元件沒有全域副作用（`document.title`、全域 listener）；有的留給目前窗格
  - 新增 `src/web/mobile/PagerPreload.test.tsx`
  - 可觀察完成狀態：測試看得到「目前頁 ready 之前沒有隔壁頁的讀取請求，隔壁窗格是空的」「ready 之後左右隔壁掛上，內容與直接打開那一頁相同」「隔壁的 `ReadyWhen` 沒完成時目前頁的 ready 不被延後，隔壁的讀取畫面不出現在目前窗格」「來回換頁同一個分頁的讀取只發一次」「隔壁讀取失敗時，拖過去看到該頁現有的失敗文字」「預讀期間沒有 POST、PUT、DELETE」「換頁後一段時間內 `fetch` 總數不超過寫死的上限、不隨時間增加；200 次移動事件 `fetch` 為 0」
  - 驗證站證據：慢拖時隔壁窗格已有內容，五個分頁各拖一次；待決定上排小分頁上滑只捲小分頁；點進任務頁拖不動
  - _Requirements: 1.2, 1.3, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2_
  - _Boundary: C. 背景預讀隔壁_

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，照它印的補在這裡。目前沒有已知重疊：這一筆改的 `MobileShell.tsx`、`mobile.css`、`App.tsx` 在別的進行中規格也可能被改，但加的不是同一個東西，不用等。
