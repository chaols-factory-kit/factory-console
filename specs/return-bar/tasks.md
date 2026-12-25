# 實作任務 — return-bar

順序：1 與 5 可以先做。2 不依賴別的。3 等 1、2。4 等 1。6 等 3、5。5 另外等 #2598。

- [x] 1. B1 退回去向
- [x] 1.1 共用函式 `returnTarget` 與前端 `returnTargetOf`
  - 新增 `src/shared/return-target.ts` 與測試。`current` 是 `fac-review-clean`、`fac-review-flagged`、`fac-evidence` 回 `fac-ready`，其他回 `previous`
  - `src/web/actions/StepBack.tsx` 加 `returnTargetOf(task)`，回 `{ from, to }`，沒有狀態標籤或任務異常回 `null`。`stepBackOf` 不動
  - 可觀察完成狀態：`return-target.test.ts` 對三個標籤回 `fac-ready`、對其他標籤回 `previous`；`returnTargetOf` 對驗證、審查任務回 `to: fac-ready`，對沒有狀態標籤回 `null`
  - _Requirements: 7.1, 7.2_
  - _Boundary: B1 退回去向_
- [x] 1.2 server 的 `step-back` 換目標
  - `src/server/routes/actions.ts` 的目標由 `returnTarget(current, previous)` 算；請求的 `to` 等於算出的目標或等於 `previous` 都收，兩個都不是回 `STALE`
  - 拿掉對這三種標籤「沒有上一個狀態標籤」的擋；來源任務標籤不是剛好一個照舊拒絕；驗證、commit 圖、留言、換標籤的順序不變
  - 可觀察完成狀態：路由測試涵蓋：驗證、審查的退回換成 `fac-ready`；`previous` 是 `null` 也能退到 `fac-ready`；`to` 是 `previous`（右欄舊請求）也收；`to` 兩個都不是回 `STALE`；規格的退回不經過這一條
  - _Requirements: 7.1, 7.2, 7.3, 7.6, 7.7_
  - _Boundary: B1 退回去向_

- [x] 2. B2 ReturnBar 元件
- [x] 2.1 標註的清空與復原
  - `src/web/article-annotate/store.ts` 加 `snapshotDrafts`；`useAnnotationSubmit.ts` 加 `clearAll`（回傳 snapshot 並清掉）與 `restore`
  - 只動草稿，不碰網路與憑證
  - 可觀察完成狀態：測試中 `clearAll` 後 `count` 是 0，`restore(snapshot)` 後 `count` 與標註內容回到清空之前
  - _Requirements: 4.1, 4.4_
  - _Boundary: B2 ReturnBar 元件_
- [x] 2.2 `ReturnBar` 四個狀態
  - 新增 `src/web/task/ReturnBar.tsx` 與 `ReturnBar.module.css`，介面照 design 第 6 節：`primary`、`scope`、`docs`、`hint`、`onSubmit`、`returnLabel`
  - 平常、退回、有標註、清空之後四個畫面；標註從 0 變多自動切退回、游標不跳、原因欄一行高點進去變高不縮回；送出字樣帶 N；刪光標註回平常或留下；清空標註與復原；送出失敗不收、失敗原因 `role="alert"`
  - 貼底 `position: sticky; bottom: 0`、不透明底色、上面 1px 的線、左右碰到中欄的框；DOM 上有 `data-sticky="bottom"`、`data-rule="1px"`；按鈕大小照 `decide`
  - 這一筆先不接任何一站
  - 可觀察完成狀態：元件在測試裡逐條滿足 R1.4、R1.5、R2.1–2.7、R3.1–3.10、R4.1–4.6、R5.1–5.5、R6.1–6.3（逐條的測試放在子任務 6）；元件用 Mantine，`noDefaultControls.test.ts` 綠
  - _Requirements: 1.4, 1.5, 2.1–2.7, 3.1–3.10, 4.1–4.6, 5.1–5.5, 6.1–6.3_
  - _Boundary: B2 ReturnBar 元件_

- [x] 3. B3 三站接上與貼底
- [x] 3.1 驗證、審查接上
  - `ActionDock.tsx`（`DockStepBack`、`VerifyGateActions`、審查關卡那一段）、`stations/VerifyDecide.tsx`、`stations/ReviewDecide.tsx` 改用 `ReturnBar`，主要按鈕分別是「合併 PR #N」、「看過了」；送出用 `returnTargetOf` 的 `to`
  - `.merge-annotated`、`.decide-scope` 的說明字放在按鈕列上面一行，不放進貼底那排；`needsReviewed` 為假時只有「退回」一顆
  - 可觀察完成狀態：驗證頁平常只有「合併 PR #N」與「退回」兩顆；審查頁只有「看過了」與「退回」；按「退回」之後主要按鈕收起來、有原因欄；送出的請求 `to` 是 `fac-ready`
  - _Requirements: 1.1, 1.2, 2.1, 2.3, 2.4, 5.1, 7.1, 7.2_
  - _Boundary: B3 三站接上與貼底_
  - _偏離原計畫：`ReturnBar` 的 `onSubmit` 多傳第二個參數（原因本身），驗證的退回要用它重新組帶標示圖的內容；另加選填的 `locked`，合併或看過了送出中時鎖住「退回」，維持原本同一排互鎖。新增 `useReturnSubmit`（送出退回）、`ReviewedNote`（看過了的說明字）、`Merge`／`Reviewed` 的 `withNote`，讓說明字能放到按鈕列上面。審查與驗證不再包 `.action-dock`，包了就貼不住底。_
- [x] 3.2 規格頁接上，拿掉舊樣式
  - `stations/SpecBar.tsx` 的退回改用 `ReturnBar`，主要按鈕是「核准」，說明字寫「回到規格站」，送出仍走 `specs/<名稱>/return`
  - `src/web/styles.css` 拿掉三站不再用的 `.action-dock`、`.spec-bar` 那幾條，其餘不動。`mobile.css` 的 `.m-shell .spec-bar` 留著
  - 可觀察完成狀態：規格頁平常只有「核准」與「退回」，按「退回」後沒有「核准」，說明字是「送出後回到規格站，工人照這段話改。」；三站的按鈕列都貼底、上面有 1px 的線
  - _Requirements: 1.3, 2.8, 5.1, 5.2, 5.3, 5.4, 7.6_
  - _Boundary: B3 三站接上與貼底_
  - _偏離原計畫：`.spec-bar` 沒有整條拿掉，留下一條只設 `--return-bar-inset` 與 `display: contents` 的外殼規則（手機版的 `.m-shell .spec-bar` 要靠這個 class 固定在底部），並加選填的 `--return-bar-inset-left` 讓規格頁在步驟裡的縮排碰到框。`mobile.css` 的規則只加了兩行變數。沒有來源任務的規格沒有「退回」，只畫「核准」，不貼底。_

- [x] 4. B4 手機版去向
- [x] 4.1 手機版退回目標與確認字句
  - `src/web/mobile/MobileStepBack.tsx` 的目標與確認字句改用 `returnTargetOf`，排版不動；補 `MobileStepBack.test.tsx`
  - 手機版規格頁共用 `SpecBar`，在 390 寬下確認不超出；超出就在任務上回報，不自己改手機版設計
  - 可觀察完成狀態：手機版驗證與審查的確認字句寫「退回 `fac-ready`」，送出的請求 `to` 是 `fac-ready`；測試涵蓋兩站
  - _偏離原計畫：規格站的 `SpecBar` 還是舊的（子任務 3 還沒做），390 寬的檢查現在只能看舊樣式：`.m-shell .spec-bar` 是 `left: 0; right: 0` 加 `overflow-y: auto`，沒有橫向超出的設定。換成 `ReturnBar` 之後要在子任務 3 之後再看一次。_
  - _Requirements: 7.4, 7.5_
  - _Boundary: B4 手機版去向_

- [ ] 5. B5 初始資料與情境
- [ ] 5.1 一筆長內文的驗證任務
  - 等 #2598 做完，資料寫到它搬完之後的位置（以 #2598 的規格為準），不往舊的 `seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json` 加
  - 加一筆帶 `fac-evidence` 的任務、它的 PR 與證據，內文與風險說明長到按鈕列貼底時會蓋住後面的字，讓「合併 PR #N」出得來
  - `.factory/contract.json` 的 `preview.scenarios` 登記一條：`name`、`how`（開哪個網址、捲到哪裡）、`from`
  - 可觀察完成狀態：預覽重置後開那一筆的驗證頁，內文高度超過一個畫面，按鈕列貼底；`contract.json` 有那一條情境且格式測試綠
  - _Requirements: 8.5_
  - _Boundary: B5 初始資料與情境_

- [ ] 6. B6 測試
- [ ] 6.1 三站的版面測試
  - 新增 `src/web/task/ReturnBar.test.tsx`；改 `ActionDock.test.tsx`、`stations/Spec.stepper.test.tsx`、`mobile/MobileSpec.test.tsx` 到新的按鈕列
  - 平常（兩顆、沒有原因欄、送出退回、取消）、按了退回（有原因欄、沒有主要按鈕、沒字沒標註時送出退回停用）、貼底與 1px 線（讀 `data-sticky`、`data-rule` 或樣式，不靠 class 名稱），三站各一份
  - 可觀察完成狀態：把貼底、線、原因欄任一條改壞，測試就紅；`help/coverage.test.ts` 綠
  - _Requirements: 8.1, 8.2, 8.3, 8.4_
  - _Boundary: B6 測試_
- 驗證站證據：用 B5 登記的情境，錄驗證頁平常、按退回、有標註、清空標註、捲到中間與捲到底；審查頁與規格頁各錄平常與按退回

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2598 seed-one-file-each | 子任務 5 `--blocked-by` #2598，資料寫到它搬完之後的位置 |
| #1049、#2661、#2670、#2737、#2742 | 只是改同一個檔案，加的不是同一個東西，不用等 |
