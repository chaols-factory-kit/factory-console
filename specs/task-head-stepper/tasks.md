# 實作任務 — task-head-stepper

- [x] 1. 標題列元件與電腦版任務頁
- [x] 1.1 新增 `CrumbTitle` 並讓電腦版任務頁頂端用它
  - 新增 `src/web/task/CrumbTitle.tsx` 與 `CrumbTitle.test.tsx`，樣式加進 `src/web/styles.css`
  - `ThreeColHead` 改用它，GitHub 圖示放在標題右邊，「前往目前位置」留在下一行
  - 刪 `ParentLine.tsx` 與 `.parent-line*`、`.heading-title:has(> .title-line)` 的樣式；改寫 `TaskPage.test.tsx` 與其他查到舊選擇器的測試
  - `.factory/contract.json` 的 `allowance` 裡 `.parent-line` 換成新的主任務段選擇器，理由不變。**任務內文要寫明：改 `contract.json` 的 `allowance`**
  - 可觀察完成狀態：子任務的任務頁頂端只有一行，文字順序是「主任務編號、主任務標題、斜線、這一筆編號、這一筆標題」，主任務段是連到 `#/task/<主任務>` 的連結，沒有「主任務」三字、沒有 `#`；不是子任務、關係讀不到、主任務不在清單時沒有斜線與主任務段；GitHub 圖示在標題行內，「前往目前位置」在下一行；標題含 `<script>` 時沒有 script 元素；`.parent-line` 在 `src` 與 `contract.json` 裡沒有殘留；請求預算測試仍過；`npm test`、`npm run build` 綠
  - 驗證站證據：電腦版子任務（寬欄與窄欄長標題）與非子任務的頂端，亮暗各一
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 6.1, 6.2, 6.7, 6.8, 6.9_
  - _Boundary: 標題列元件與電腦版任務頁_

- [ ] 2. 決定頁與手機版任務頁採用
- [ ] 2.1 決定頁與手機版換成 `CrumbTitle`
  - 前提：第 1 塊已合併（`CrumbTitle` 在程式裡）
  - `decide/Header.tsx` 標題換 `CrumbTitle`，不傳 GitHub；刪 `TitleLine.tsx` 與它的測試
  - `MobileTaskHead` 標題換 `CrumbTitle`，連結指向 `#/m/task/N`，GitHub 改成標題右邊的圖示（`target="_blank"`、有 `aria-label`），拿掉「主任務：#M」與文字連結；`mobile.css` 補可點範圍 `min-height: 44px`
  - 改寫 `MobileSubtask.test.tsx`、`MobileTask.test.tsx` 與決定頁測試
  - 可觀察完成狀態：決定頁與手機版子任務頁頂端與電腦版同一套寫法；決定頁沒有 GitHub 圖示，狀態圖示、說明按鈕、標籤列照舊；手機版沒有「主任務：」字樣，也沒有新的 button；`TitleLine` 在 `src` 沒有殘留；首頁、鈴鐺、已完成頁的 `of #N` 測試照過；請求預算測試仍過；`npm test`、`npm run build` 綠
  - 驗證站證據：決定頁子任務、手機版子任務與非子任務的頂端
  - _Requirements: 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.5, 7.1, 7.2, 7.3_
  - _Boundary: 決定頁與手機版任務頁採用_

- [x] 3. 左欄 stepper 的 padding 與子站 L
- [x] 3.1 改 stepper 樣式
  - 只改 `src/web/styles.css` 的 `.step-tab`、`.line-tab.step-tab`、`.step-tab-doc` 一族與對應測試，不改 `StepRail.tsx`
  - 照 design 6.4 的數值
  - 可觀察完成狀態：樣式裡 `.line-tab.step-tab` 的 padding 是 `8px 10px`，主線 `left` 是 `22px`；`.step-tab-doc` 的 `::before` 有 `border-bottom-left-radius`，舊的 `.step-tab-doc .step-dot::before` 橫線沒有了；`StepRail` 的 `data-*` 與 aria 屬性測試照過；沒有規格的任務沒有 `.step-tab-doc`；`npm test`、`npm run build` 綠
  - 驗證站證據：規格四個子站與選取、hover 的格，圓點中心與線對齊，亮暗各一
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 6.7_
  - _Boundary: 左欄 stepper 的 padding 與子站 L_
  - _偏離原計畫：design 6.4 寫主圓點 `margin-left` 改 0，但主線 `left: 22px` 的算式（10 + 2 + 11 − 1）要主圓點留 2px，畫面稿也留 2px。所以主圓點不動，只有子站圓點改 0。另外舊的 `.step-tab-doc` padding-left 被 `.line-tab.step-tab` 蓋掉沒生效，新的 36px 寫在 `.line-tab.step-tab-doc`。預覽裡量圓點中心沒做，留給驗證站。_

## 跟別的規格重疊

| 編號 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 `.factory/contract.json`。#1049 改 `preview.up_command` 與 `preview.scenarios`；第 1 塊只改 `allowance` 的一條選擇器 | 不用等 |
