# 實作任務 — decide-bar-unify

- [x] 1. A. 按鈕大小
- [x] 1.1 `ActionButton` 加 `decide`，四站的決定按鈕套用
  - `ActionButton` 加選用屬性 `decide`，為 `true` 時套 `.decide`（`min-height: 44px`、`min-width: 9em`、`flex: none`）
  - SpecBar 的「核准」「退回」「送出退回」、`Reviewed` 的「看過了」、`DockStepBack` 的「退回」、`Merge` 的「合併」都帶 `decide`
  - SpecBar 的按鈕列間距改 8px；`.review-decide`、`.verify-decide` 改成 flex、可換行、間距 8px，不加線
  - 更新讀 `.triage-buttons > button` 規則的現有測試，「送出回答」維持 9em、44px
  - 可觀察完成狀態：測試斷言上面那幾顆按鈕帶 `decide` 的 class、`ActionButton.module.css` 的 `.decide` 有 `min-height: 44px` 與 `min-width: 9em`、`.review-decide` 與 `.verify-decide` 的規則沒有 `border-top`、`.triage-buttons > button` 的規則沒變。`npm test` 綠
  - 驗證站證據：用現有初始資料，seed 模式開規格頁 #103、待裁決頁 #105、驗證頁 #110，量四站按鈕同高，錄規格頁按「退回」之後的「送出退回」
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 1.3_
  - _Boundary: A. 按鈕大小_

- [ ] 2. B. 規格頁的線
- [ ] 2.1 核准列一條線碰到框，空的容器不畫線
  - `.spec-bar` 的 `border-top` 改 1px，用負的左右外距抵銷步驟縮排與中欄框內距，內距放進一個共用的 CSS 變數；按鈕與標題用 padding 對齊內文左緣
  - 貼底時背景維持不透明、`position: sticky; bottom: 0`、`z-index` 不降
  - 規格關卡的 `ActionDock` 不畫線（沒有內容就不畫容器或容器不帶邊線）；審查、驗證、待補充、待裁決的 `.action-dock` 不變
  - 更新 `gatePanels.test.tsx` 讀 `.spec-bar`、`.action-dock` 規則的斷言
  - 可觀察完成狀態：測試斷言 `.spec-bar` 的 `border-top` 是 1px、左右外距為負、`position: sticky`、`bottom: 0`、背景不透明；規格關卡渲染出來沒有 `[data-block="action-dock"]` 的線（沒有容器，或容器的樣式沒有邊線）；審查關卡仍有 `[data-block="action-dock"]`。`npm test` 綠
  - 驗證站證據：用現有初始資料，seed 模式開規格頁 #103，量線只有一條、左右碰到中欄的框；很長而貼底的規格頁，核准列不透出內文
  - _Requirements: 1.1, 1.2, 1.3, 1.5_
  - _Boundary: B. 規格頁的線_

- [x] 3. C. 待裁決、待補充的線
- [x] 3.1 待裁決、待補充的線碰到框
  - 先看 #2653 合併後待裁決頁的樣子。線還在：`.answer-bar` 與 `.action-dock[data-flow="true"]` 的 `border-top` 左右碰到框，共用 B 的 CSS 變數
  - 線已經不在：照 `docs/design/task-decide/`，不加回來；在 PR 內文寫明
  - 可觀察完成狀態：線還在時，測試斷言那兩條規則的左右外距為負、粗細跟 `.spec-bar` 一樣；線已經不在時，測試斷言 `.answer-bar` 與等決定的 `.action-dock` 的規則沒有 `border-top`。`npm test` 綠
  - 驗證站證據：用現有初始資料，seed 模式開待裁決頁 #105，量線（若有）左右碰到框；再開一筆待補充任務
  - _偏離原計畫：子任務 2 還沒合併，`.spec-bar` 現在仍是 2px、也還沒有共用變數。這一筆照設計稿寫 1px，變數 `--three-col-mid-pad` 先放在 `.three-col-mid`（子任務 2 接著用它）；規則掛在 `.three-col-mid` 底下，手機版不受影響_
  - _Requirements: 1.4, 1.6_
  - _Boundary: C. 待裁決、待補充的線_

- [x] 4. D. 手機版核准列
- [x] 4.1 手機版核准列按鈕 44px、不超出畫面
  - 確認 `.m-shell .spec-bar` 的按鈕列換行後不超出畫面，按鈕高 44px；`.m-doc` 底部留白不夠就加大
  - 更新 `MobileSpec.test.tsx` 讀 `.m-shell .spec-bar` 規則的斷言
  - 可觀察完成狀態：測試斷言手機版核准列的按鈕帶 `decide`、`.m-shell .spec-bar` 規則仍有 `position: fixed`、`left: 0`、`right: 0`、`max-height`，且 `.m-doc` 的底部留白不小於核准列的高度。`npm test` 綠
  - 驗證站證據：手機寬度（390）開規格頁 `#/m/task/103`，看按鈕高度與核准列沒有超出畫面
  - _Requirements: 3.1, 3.2_
  - _Boundary: D. 手機版核准列_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2670 | 不是，只是改同一個檔案（`src/web/styles.css`） | 不用等 |
| #2676 | 不是，只是改同一個檔案（`src/web/styles.css`） | 不用等 |
