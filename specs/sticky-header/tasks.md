# 實作任務 — sticky-header

只有一個 Boundary，開成一筆子任務。第 6 節的節號指 `design.md`。

- [x] 1. 固定頁首
  - _Depends: none_
- [x] 1.1 量頁首高度的程式搬出來，手機版也用
  - 新增 `src/web/nav/useHeaderHeight.ts`，把 `TopBar.tsx` 量高度那一段搬過去（6.1）
  - `TopBar.tsx` 與 `MobileShell.tsx` 的頁首都用它
  - 新增 `src/web/mobile/MobileShellHeader.test.tsx`
  - 可觀察完成狀態：換掉 `ResizeObserver` 的測試裡，手機頁首的高度寫進根元素的 `--top-bar-h`；`TopBar.test.tsx` 量高度的測試照樣過；沒有 `ResizeObserver` 時不丟錯
  - _Requirements: 4.1, 4.3_
  - _Boundary: 固定頁首_
- [x] 1.2 頁首固定，加上變數
  - 照 6.1 寫 `--page-top` 與 `--sticky-base`；任務抽屜的值不改
  - 照 6.2 改 `.top-wrap` 與 `.m-shell`，拿掉 `mobile.css` 三條設計稿頁規則與 `ReqHits.module.css` 開頭兩條手機規則
  - 改 `TopBar.test.tsx` 與 `designPreviewCss.test.ts` 裡對應的舊斷言
  - 新增 `src/web/stickyHeaderCss.test.ts`
  - 可觀察完成狀態：樣式測試確認 `.top-wrap` 是 `sticky`、`top: 0`、`z-index: 100`，`.m-shell` 是 `overflow-x: clip`，拿掉的五條規則不在樣式檔裡，抽屜、光箱、確認視窗的層數都高於 100
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.8, 1.9, 5.1, 5.2, 5.3_
  - _Boundary: 固定頁首_
- [x] 1.3 貼頂的東西往下讓
  - 照 6.3 那張表改左欄、決定頁右欄、目錄按鈕、`ReqHits` 的 `.bar`、「資訊」鈕與抽屜、任務頁標題列
  - 改 `readingTocCss.test.ts` 目錄按鈕的 `top` 那一條
  - 可觀察完成狀態：`stickyHeaderCss.test.ts` 對 6.3 表裡每一條要改的規則各有一條斷言；讀 `--page-top` 的地方都寫 `var(--page-top, 0px)`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 4.1_
  - _Boundary: 固定頁首_
  - _偏離原計畫：design 6.3 寫左欄 `max-height: calc(100vh - P)`。內容區下面有 1rem 內距，整頁捲到最底時左欄被往上推，上緣 16px 躲到頁首後面。改成 `calc(100vh - P - 1rem)`_
  - _偏離原計畫：design 沒寫手機任務頁的讓位。目錄按鈕固定之後蓋到設計稿區的列；原本只有緊接按鈕的那一段讓 44px。照電腦版改成後面每一段都讓（`mobile.css` 的 `.m-step-content > .reading-toc-float ~ *`）_
- [x] 1.4 跳過去的目標停在頁首下面
  - 照 6.4 加根元素的 `scroll-padding-top` 與頁首裡元素的負 `scroll-margin-top`
  - 照 6.4 改 `DesignPreview.module.css` 與 `position.module.css`，不重複算頁首
  - `useReadingToc.ts` 的上緣線與 `rootMargin` 從頁首下緣算起
  - 新增 `src/web/task/useReadingTocTop.test.tsx`，改 `designPreviewCss.test.ts` 跳段距離那一條
  - 可觀察完成狀態：測試裡給了 `--page-top` 與標題位置，目錄標的是停在頁首下面的那一個標題；沒給 `--page-top` 時結果跟改之前一樣；樣式測試確認 6.4 表裡四條規則
  - _Requirements: 3.1, 3.2, 3.3, 4.2_
  - _Boundary: 固定頁首_
  - _偏離原計畫：design 6.4 寫 `.framed` 的 `scroll-margin-top: calc(64px - P)`。「更多」的「電腦版」會在手機寬度畫電腦版外殼，頁首約 189px，扣完目標停在頁首後面。改成 `max(16px, calc(64px - P))`_
- [x] 1.5 手機版貼底列照舊
  - 照 6.5 在 `mobile.css` 加擋回原樣的規則，`.spec-bar` 裡的決定列排除
  - 可觀察完成狀態：樣式測試確認那一條規則在，而且排除了 `.spec-bar`
  - _Requirements: 1.5_
  - _Boundary: 固定頁首_
- [x] 1.6 頁首的下拉看得完整
  - 照 6.6 改 `.settings-popover`、`.bell-scroll`、`.repo-popover` 的高度
  - 可觀察完成狀態：樣式測試確認三個下拉的高度都從 `--top-bar-h` 算；手機版鈴鐺清單的規則沒有改
  - _Requirements: 1.4_
  - _Boundary: 固定頁首_
  - _偏離原計畫：design 6.6 寫鈴鐺清單高度扣 `H + 32px`。清單上面還有標題列與分頁，視窗高 500 時底部超出畫面 44px。電腦版加一條 `.top-bar .bell-scroll` 改扣 `H + 96px`；手機版的清單不受影響_

## 驗證站證據

情境都是已經登記的，不用新增。手機版一起拍。

- 驗證站證據：「按鈕列貼底：長內文的驗證頁」。電腦與手機捲到最下面，頁首還在；捲著打開設定、通知、repo 三個下拉，看得完整；亮色與暗色各一次，頁首不透。
- 驗證站證據：「設計稿預設打開」。電腦與手機捲在打開的資料夾裡，資料夾那一條與檔案那一條停在頁首下面；手機不能左右捲。
- 驗證站證據：「浮動目錄：標題夠多」。捲下去目錄按鈕按得到；點一項，標題停在頁首下面。
- 驗證站證據：「對應需求」。按跳到需求，最上面那一行與目標都在頁首下面。
- 驗證站證據：「手機與窄視窗」。800 寬與更窄讓頁首換成兩行：左欄、目錄按鈕、「資訊」鈕在頁首下面；「資訊」鈕與資料夾那一條都按得到；打開「資訊」抽屜，蓋在頁首上面；拉動視窗寬度，位置跟著改。手機橫放，頁首一樣固定。
- 驗證站證據：「按鈕列貼底：長內文的驗證頁」。電腦版視窗高度縮到 400 左右，`#/task/9726/verify` 的左欄捲得到最後一項。
- 驗證站證據：「腳手架差異：關卡會變鬆」。按升級，確認視窗蓋在頁首上面。
- 驗證站證據：「光箱：很多張的縮圖列，沒有標註」。光箱蓋在頁首上面。
- 驗證站證據：短頁面沒有捲軸。手機用「手機完整歷史頁」的 `#/m/task/999999/history`，電腦開 `#/task/abc`。
- 驗證站證據：「按鈕列貼底：長內文的驗證頁」與「下一筆：沒有下一筆」。手機底部的決定列與下一筆那一條，位置跟改之前一樣。
- 驗證站證據：頁首已經有外迴圈圖示的話（#3470 先合併），捲下去它照常顯示、按得到。

決定頁的右欄現在沒有畫面在用，不排畫面證據（`design.md` 第 11 節）。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3435 | 不是，只是改同一個檔案。它拿掉舊的 `.history-*` 樣式 | 不用等 |
| #3470 | 不是，只是改同一個檔案。它在頁首加一個圖示，這一筆量頁首高度、讓它貼頂 | 不用等 |
