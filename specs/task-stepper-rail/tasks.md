# 實作任務 — task-stepper-rail

- [ ] 1. 左欄 stepper
- [ ] 1.1 左欄改成圓點加連接線的直排
  - `StepRail.tsx`：每一步的按鈕內加圓點外框（`aria-hidden`），圓點裡放現有的 `MARK[status]`；最後一步帶 `data-last="true"`
  - `styles.css`：`.step-rail`、`.step-tab`、`.step-tab-doc` 改成 stepper 樣式。連接線畫在圓點下方，走過的上色，其餘灰色，最後一步不畫；規格四步圓點縮小並縮排；選中整列底色加粗體；文字區長了換行
  - 不改 `steps.ts`、`stepHref.ts`、`TaskPage.tsx`、手機版
  - 可觀察完成狀態：`renderToStaticMarkup` 的輸出裡，每一步都有圓點外框；七種狀態的圓點各渲染不同圖示；只有最後一步帶 `data-last`；規格四步帶 `step-tab-doc`；文字區仍含步驟名稱與原因；容器仍是 `role="tablist"`、`aria-orientation="vertical"`，選中的那一步 `aria-selected="true"`；既有 `TaskPage.test.tsx` 的鍵盤與選取測試全綠；`/api/poll` 與請求數沒變
  - 驗證站證據：預覽裡錄左欄，一般進行中與長原因、工人失敗兩種情境，看得到圓點、連接線、規格四步縮排、選中底色，淺色與深色各一
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3_
  - _Boundary: 左欄 stepper_
