# 實作任務 — warning-above-breadcrumb

- [x] 1. 警告移到麵包屑上面
- [x] 1.1 外殼改順序並留間隔
  - `src/web/Shell.tsx`：`RelationsBar` 移到 `Breadcrumb` 前面，仍在 `GateTip` 後面
  - `src/web/styles.css`：外殼裡的 `.relations-bar` 下外距 12px，選擇器含 `.shell-main`，手機版不吃到
  - 先量麵包屑與標題之間現在是不是 16px，維持不動；量出來不是 16px 就在 PR 內文回報，不改需求的數字
  - _偏離原計畫：沒有量。jsdom 沒有版面，預覽也還沒起。樣式表裡麵包屑本身沒有外距，不確定 16px 從哪來，留給驗證站的錄影看。這一塊沒有動麵包屑下面的間隔。_
  - 可觀察完成狀態：渲染 `Shell` 且警告為失敗時，輸出裡警告早於麵包屑；沒有警告時輸出沒有 `relations-bar`，也沒有多出的空節點；樣式表裡 `.shell-main .relations-bar` 的下外距是 12px；既有手機測試（`PagerRelationsBar.test.tsx`）照舊綠
  - 驗證站證據：桌機任務頁與規格內頁各錄有警告與沒有警告兩種，警告在麵包屑上面、間隔看得出來；沒有警告時畫面與改之前一樣
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 警告移到麵包屑上面_
  - `src/web/Shell.test.tsx`：補上面三條測試

## 跟別的規格重疊

push-spec 若印出重疊的規格，這裡只改同一個檔案、加的不是同一個東西：寫「不用等」，不掛 blocked-by。
