# 實作任務 — article-image-source

順序：B1 與 B3 可以並行。B2 等 B1 與 B3（B2 要錄的情境與初始資料在 B3）。

- [x] 1. B1 來源與 Text 退而求其次
- [x] 1.1 新增來源與最新 PR 的算法
  - 新增 `src/web/article-lightbox/pullSource.tsx`：`latestPullNumber`、`ArticlePullSource`（`pulls` 版與 `issue` 版）、`useArticlePull`、`TaskPullsProvider`
  - 最內層的來源蓋過外層；`issue` 是 `null` 或查不到任務時值是 `undefined`
  - 提供的值是一個數字或 `undefined`，不是物件
  - 可觀察完成狀態：單元測試看得到：多個 PR 取編號最大的、開著與合併與關掉不影響、空的回 `undefined`；巢狀時內層蓋過外層；`issue` 對不到任務時是 `undefined`
  - _Requirements: 1.3, 2.5_
  - _Boundary: B1 來源與 Text 退而求其次_
- [x] 1.2 `Text` 沒收到 `pull` 時用來源
  - 改 `src/web/Text.tsx`：`pull` 沒傳才用 `useArticlePull()`；`rewriteEvidenceSrc` 不改
  - 實作站先查 `mergeSlim` 與 `Task.pulls`：精簡版沒帶 `pulls` 的話，那種任務退成「圖片未載入」，在 PR 內文寫明，不新增 API
  - 可觀察完成狀態：元件測試看得到：外層有來源、`Text` 不傳 `pull`，圖載成 `/api/pulls/N/evidence/…` 且有放大鈕；`Text` 傳了 `pull` 而外層來源是別的號碼，用傳的那個；來源沒有 PR 時顯示「圖片未載入」且沒有放大鈕；外部網址、`//`、`/` 開頭、含 `..`、反斜線都不載入；圖載入失敗是壞圖沒有放大鈕；點圖開光箱，兩張以上有切換與側欄；整個 `src/` 沒有新的外部請求位址
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: B1 來源與 Text 退而求其次_

- [x] 2. B2 各處接上
- [x] 2.1 各處外層包上來源
  - _偏離原計畫：規格列 `TaskDrawerContext.tsx`、`LineView.tsx`、`StationTabs.tsx` 要包。實際上抽屜的內容走 `TaskPage`，`TaskDrawerContext.tsx` 不畫任何內容；`LineView.tsx`、`StationTabs.tsx` 只剩測試在用。這三個不改，任務頁與抽屜包在 `TaskPage.tsx` 一處_
  - _偏離原計畫：規格沒提 `DesignPreview.tsx`。它在任務頁裡畫設計稿的文件，不是任務文字，相對路徑的圖不能拿 PR 證據圖頂替，所以在那裡把來源清掉_
  - _偏離原計畫：規格寫沿用 B3 的預覽情境。#9782 的一般留言在現在的任務頁沒有地方畫，改成分辨站的路線說明，多加一輪分辨的標籤事件；`preview.scenarios` 那一條的網址跟著改，手機規格頁改開 `#/m/specs/image-demo`_
  - `src/web/App.tsx` 電腦版與手機版外層包 `TaskPullsProvider`
  - 任務頁、抽屜、各站、手機任務頁、手機待裁決、手機規格頁（`TaskPage.tsx`、`TaskDrawerContext.tsx`、`LineView.tsx`、`StationTabs.tsx`、`MobileTask.tsx`、`MobileAnswer.tsx`、`MobileSpec.tsx`）用手上的 `task.pulls` 包 `ArticlePullSource`
  - `src/web/docs/SpecDocs.tsx` 用 `feature.issue` 包 `ArticlePullSource`
  - 查 `ArticleQuestion.tsx`：它在包好的外層裡，不改
  - 照「畫任務文字的 `Text` 有沒有被包到」查所有呼叫端，多出來的外層一起包，在 PR 內文列出每一個呼叫端的檢查結果
  - 可觀察完成狀態：元件測試看得到：任務內文、留言、待裁決的提問、規格頁各一次，電腦版與手機版都載圖；規格頁 `issue` 是 `null` 或對不到任務時顯示「圖片未載入」；手機寬度開光箱沿用現有做法
  - 驗證站證據：預覽情境「文章裡的圖：任務內文與留言」：內文、留言、待裁決的提問、規格頁各點圖開光箱；沒有 PR 的那一筆顯示「圖片未載入」；手機寬度各看一次
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4, 2.5, 3.4_
  - _Boundary: B2 各處接上_

- [x] 3. B3 預覽造情境
- [x] 3.1 初始資料加情境並登記
  - _偏離原計畫：規格寫加一筆有 PR 的任務、用現有截圖。新的 PR 需要自己的證據資料夾，複製圖檔的指令被允許清單擋住。改成不開新 PR：#9782 用 PR #9791 內文的 `Closes #9782` 掛到現有的證據資料夾，原本掛它的 #9780 不受影響_
  - 實作站先看 `seed/` 現有任務怎麼放，照同一種放法加：一筆有 PR 的任務，內文、一則留言、一則待裁決的提問、一份規格各引用 `seed/evidence/pr-*/` 現有的截圖，另有一張不存在的圖；再加一筆還沒有 PR 的任務，內文引用同樣的圖
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加「文章裡的圖：任務內文與留言」，寫 `name`、`how`（開哪個網址、點哪裡、手機網址）、`from`
  - 驗證：沒有可操作的畫面（這一筆只加資料與登記，畫面要等子任務 2 才看得到圖），證據指向測試
  - 可觀察完成狀態：測試看得到初始資料有那兩筆任務，有 PR 的那一筆的內文、留言、提問、規格都含圖片引用，且引用的檔案在 `seed/evidence/` 裡；`contract.json` 的 `preview.scenarios` 有那一條，三個欄位都不空
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: B3 預覽造情境_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/App.tsx`），加的是不同的東西 | 不用等 |
| #2877 browser-tab-product | 不是，只是改同一個檔案（`src/web/App.tsx`），加的是不同的東西 | 不用等 |
