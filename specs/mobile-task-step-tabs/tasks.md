# 實作任務 — mobile-task-step-tabs

- [x] 1. A. 分成兩塊的 tab
- [x] 1.1 stepper 與內容分開
  - `MobileStepper` 只畫 11 列步驟（不再濾掉 `spec-` 開頭的四步），收 `selected`（不是 `null`）、`onSelect`、`idPrefix`，不畫內容
  - 內容抽成 `StepContent`，放在 stepper 之下，各站元件、各站留言、關卡頁按鈕沿用，規格底下四步內容用規格連結
  - `MobileTask.tsx` 的 `expanded: StepKey | null` 換成 `selected: StepKey`，一進頁面用 `initialStep`；頂端狀態那一行選著現在的站
  - 按已選著的站不變；不能選的站 `aria-disabled`，按了不動；被選著的按鈕 `aria-current="true"` 並加粗
  - 拿掉展開收合的程式與舊測試斷言；`mobile.css` 補兩塊的樣式，可以按的東西 `min-height: 44px`
  - 可觀察完成狀態：測試看得到內容區塊不在 stepper 的 DOM 裡、在它之後；有 11 列；一進頁面剛好一站 `aria-current` 且內容是那一站；按另一站內容與 `aria-current` 換、列數與順序不變；按已選著的站不變；不能選的站按了不動；正在跑與等你決定的圓點在沒被選著時照樣有標示；每一則留言的字整頁只出現一次；內文、留言含 `<script>` 字樣是文字節點；進頁面 `fetch` 為 0 次、實作與上線各至多 1 次；電腦版測試全數照舊通過
  - 驗證站證據：視窗 390×844，錄一進頁面、切站、第一屏 11 列
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 4.2, 4.3, 4.4, 5.3_
  - _Boundary: A. 分成兩塊的 tab_

- [x] 2. B. 浮著的按鈕與面板（`--blocked-by` 第 1 塊）
- [x] 2.1 浮著的按鈕與底部面板
  - 新增 `MobileStepFloat.tsx`：用 `IntersectionObserver` 觀察主 stepper 外層，離開畫面才在右下畫按鈕，字「正在看 · 點這裡切換站」加站名與圓點；沒有 `IntersectionObserver` 的環境不畫；不聽 scroll、不開計時器
  - 按按鈕開面板（`role="dialog"`、`aria-modal`、標題「切換站」、「關閉」），裡面是同一個 `MobileStepper`，`idPrefix="sheet-"`
  - 面板裡按可以選的站：`onSelect`、關面板、`scrollIntoView({ block: "start" })` 到內容區塊（沒有這個方法就略過）；按已選著的站也關面板並捲過去；不能選的站不能按
  - 按暗處、「關閉」、Escape 關面板，選著的站不變；開面板時焦點到「關閉」
  - `MobileTask.tsx` 掛上它；`mobile.css` 補按鈕、暗處、面板的樣式：按鈕固定在分頁列之上、不遮分頁列、高度不低於 44px，層級高於分頁列，面板 `max-height: 75%` 自己捲。實作前先讀 `mobile.css` 與殼的分頁列高度與 `z-index`
  - 可觀察完成狀態：測試用偽造的 `IntersectionObserver`，`isIntersecting: false` 才有按鈕、`true` 就沒有，按鈕字含現在選著的站名；按按鈕出現 `role="dialog"`，裡面有同一組 11 列且 id 不與主 stepper 重複；面板裡按一站後面板關、內容換成那一站、`scrollIntoView` 被叫一次；按暗處、「關閉」、Escape 都關且選著的站不變；`IntersectionObserver` 只被建立一次、頁面沒有 `scroll` 的 `addEventListener`；偽造計時器推進 60 秒不增加請求；頁內沒有 `form`、`textarea`，沒有核准或退回的按鈕文字；寬度大於等於 640 時 `#/m/task/<n>` 不畫手機任務頁與按鈕
  - 驗證站證據：視窗 390×844，往下捲出現按鈕、按下開面板、切一站後面板收起並捲到內容開頭；量按鈕高度不低於 44px 且不遮住分頁列
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 4.1, 4.4, 5.1, 5.2_
  - _Boundary: B. 浮著的按鈕與面板_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| （尚無） | — | — |
