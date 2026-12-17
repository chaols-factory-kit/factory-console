# 實作任務 — mobile-lightbox-swipe

- [ ] 1. A. 手勢核心
- [ ] 1.1 新增手勢純函式模組與測試
  - 新增 `src/web/updatelog/lightbox-gesture.ts`：具名常數 `SWIPE_MIN_PX`（48）、`DOUBLE_TAP_MS`（300）、`DOUBLE_TAP_PX`（30）、`TAP_MAX_PX`（10）、`DOUBLE_TAP_ZOOM`（3）
  - 實作 `decideSwipe`、`isDoubleTap`、`thumbScrollLeft`，規則照 `design.md` 第 6 節 A
  - 新增 `lightbox-gesture.test.ts`
  - 不改任何現有檔案，不呼叫它
  - 可觀察完成狀態：測試涵蓋：位移剛好 48px 換、不到 48px 不換；向左 +1、向右 -1；橫位移不大於直位移回 0；`zoom > 1` 回 0；第一張向右與最後一張向左回 0；連點間隔 300ms 內且 30px 內為 true，超過任一為 false，沒有上一次為 false；縮圖已在可見範圍不動、在右邊外與左邊外會置中、第一張夾在 0、只有一張回 `current`。`commands.test` 全綠，畫面沒有任何變化
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 4.1, 4.3_
  - _Boundary: A. 手勢核心_

- [ ] 2. B. 手機版光箱
- [ ] 2.1 窄螢幕光箱：全寬、無箭頭、滑動、連點兩下、縮圖列跟著捲、擋事件
  - `Lightbox.tsx`：用 `matchMedia("(max-width: 640px)")` 判斷窄螢幕（沒有 `matchMedia` 當電腦版），窄螢幕不渲染「上一張」「下一張」
  - 單指滑動呼叫 `decideSwipe` 後 `go`；連點兩下用 `isDoubleTap` 在 100% 與 `DOUBLE_TAP_ZOOM` 之間切換；影片同樣只縮放並 `preventDefault`
  - 窄螢幕點空白處關閉改成延後 `DOUBLE_TAP_MS`，第二次點擊到了就取消，卸載時清計時器；電腦版立刻關
  - 換張時用 `thumbScrollLeft` 寫 `.ul-side` 的 `scrollLeft`（只在窄螢幕）
  - `.ul-lb` 對指標與觸控事件 `stopPropagation`，不呼叫 `preventDefault`
  - `updatelog.css` 640px 以下：`.ul-st` 單欄、`.ul-xf` 寬 100%、圖片與影片 `width: 100%`、`height: auto`、`max-height: 100%`
  - 新增 `Lightbox.test.tsx`，照 `design.md` 第 9 節
  - 可觀察完成狀態：測試模擬窄螢幕時找不到「上一張」「下一張」，電腦版找得到；窄螢幕向左滑一次，標題「N / M」加一、縮放顯示 100%；第一張向右滑與最後一張向左滑維持原張；連點兩下顯示 300%，再連點兩下顯示 100%，300% 時單指橫滑不換張且位移改變，兩指放大不超過 800%；連點空白處兩下光箱不關、單點一下計時後才關；影片連點兩下 `play` 沒被呼叫；換張後 `.ul-side` 的 `scrollLeft` 等於 `thumbScrollLeft` 的值且現在那一張 `aria-current` 為 true；外層掛的指標事件監聽在光箱裡滑動時收不到、光箱關閉後收得到；滑動加連點兩下期間 `fetch` 為 0 且同時最多一個計時器；樣式斷言 640px 以下單欄與寬 100%。`commands.test` 全綠
  - 驗證站證據：視窗 390×844，錄左右滑換張且縮圖列跟著捲、盡頭滑不動、連點兩下放大再回來、放大後單指移動、影片連點兩下、電腦寬度仍有箭頭、光箱開著滑只換證據不換底部分頁
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 5.1, 5.2_
  - _Boundary: B. 手機版光箱_

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，在這裡一個編號一列補寫。目前的檔案清單只有 `src/web/updatelog/` 底下的光箱檔案與新模組，不與 #1686 的 `src/web/mobile/` 重疊，也不新增與別份規格同值的東西。
