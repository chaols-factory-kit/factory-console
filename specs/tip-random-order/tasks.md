# 實作任務 — tip-random-order

- [x] 1. 關鍵詞順序
- [x] 1.1 server 在預覽回報固定順序
  - `src/shared/model.ts` 的 `GlossaryResponse` ok 那一支加選填欄位 `tip_order?: "fixed"`
  - `src/server/routes/read.ts` 的 `/api/glossary`：seed 模式且 `seed-tip-order` 等於 `fixed` 才帶 `tip_order`
  - 可觀察完成狀態：測試看得到：seed 模式帶 `fixed` 回應有 `tip_order: "fixed"`；帶別的值沒有；github 模式帶 `fixed` 也沒有；`unreadable` 沒有；`entries` 的內容與順序不受參數影響
  - _Requirements: 2.1, 2.2, 2.3_
  - _Boundary: 關鍵詞順序_
- [x] 1.2 前端帶參數並抽一次順序
  - `src/web/detail/useGlossary.ts`：網址有 `seed-tip-order` 就原樣帶給 `/api/glossary`，ok 狀態帶 `tipOrder`
  - `src/web/load/Tip.tsx`：新增 `shuffled`，在詞表第一次是 ok 時抽一次，鍵是詞的內容；`tipOrder` 是 `fixed` 時不抽；`Tip` 多選填的 `rng` 屬性
  - 可觀察完成狀態：測試看得到：固定的 `rng` 得到固定的排列；走滿一圈每個詞各出現一次且詞數與輸入相同；換詞與重繪之後順序不變；同內容重讀後順序與目前顯示的詞不變；`tipOrder` 是 `fixed` 時順序等於輸入且 `rng` 沒被呼叫；零個詞不顯示、一個詞不換；一次載入內 `/api/glossary` 的 fetch 次數是 1
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3_
  - _Boundary: 關鍵詞順序_
- [x] 1.3 登記預覽情境
  - `.factory/contract.json` 的 `preview.scenarios` 加一列：名稱「關鍵詞說明：順序固定」，how 寫 seed 模式、網址加 `?seed-tip-order=fixed`、讀取畫面的詞照 `CONTEXT.md` 順序，from 寫 `specs/tip-random-order/`
  - 任務內文寫明：改 `contract.json` 的 `preview.scenarios`
  - 可觀察完成狀態：`contract.json` 是合法 JSON；`scenarios` 有一列 `from` 為 `specs/tip-random-order/` 而且 how 含 `seed-tip-order=fixed`；既有的列沒被動到。`npm test` 綠
  - _Requirements: 2.4_
  - _Boundary: 關鍵詞順序_
- 驗證站證據：沒有可操作的畫面變動。預覽加 `?seed-tip-order=fixed` 截兩次讀取畫面，詞相同；不加參數載入兩次，第一個詞可以不同

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json` 的 `preview.scenarios`）。各加各的一列 | 不用等 |
