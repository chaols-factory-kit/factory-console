# 實作任務 — outer-loop-running-group

- [x] 1. 六站分組
  - _Depends: none_
- [x] 1.1 還在跑時前三站包成一組
  - 改 `src/web/outer/Stations.tsx`，照 `design.md` 第 6 節的結構，畫面照 `ui/running-group.html`
  - `finding` 時三站不是按鈕；那一組帶名稱與目前步驟；「進行中」只寫一次，報讀器不重念
  - 拿掉 `aria-pressed` 為 `finding` 開的特例
  - 改 `src/web/outer/OuterLoopPage.test.tsx`：判斷「能不能點」要認得不是按鈕的站
  - 可觀察完成狀態：測試看得到 `running` 有一組、六站都點不下去、組裡沒有可聚焦的東西、只有那一組是目前步驟；其他狀態沒有那一組，現有的狀態表照舊是綠的
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.1, 2.2, 2.3_
  - _Boundary: 六站分組_
- [x] 1.2 框與「進行中」的樣式
  - 改 `src/web/outer/OuterLoopPage.module.css`：框、組裡的站、「進行中」、深色、手機
  - 補上那一組接「開任務」的線
  - 顏色只用主題變數
  - 可觀察完成狀態：測試讀樣式檔看得到組裡的站沒有底色、藍圈與粗體，手機寬度有自己的字大小，深色有自己的框色，線的規則認得「組接著站」
  - _Requirements: 1.2, 1.3, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 六站分組_
- 驗證站證據：情境「外迴圈頁：各種狀態」。`/?seed-outer=running#/outer-loop` 與 `/?seed-outer=decide#/outer-loop`（手機寬 390 開 `#/m/outer-loop`），兩個狀態、電腦與手機、淺色與深色都要。還在跑：一個框、一個「進行中」、三站沒有選中的底色、六個圈在同一條水平線、手機不重疊也不左右捲。等你決定：沒有框，前面的站打勾，「決定」是選中的
