# 實作任務 — loading-placeholder

- [x] 1. 共用 skeleton
- [x] 1.1 新增 `Skel` 元件與 `.skel` 樣式
  - 新增 `src/web/skeleton/Skel.tsx`：`<span className="skel" aria-hidden="true">`，接選用的 `w`、`h`、`round`
  - `src/web/styles.css` 檔尾加 `.skel`（淡色底、圓角）與由左向右掃過的亮光 keyframes
  - 檔尾加 `@media (prefers-reduced-motion: reduce)`：`.skel` 不播動畫、維持淡色。不要排在檔裡第一條 reduced-motion 前面
  - 可觀察完成狀態：CSS 測試讀得到 `.skel` 帶動畫與 keyframes，也讀得到減少動態時 `animation: none`；`loadingStyles.test.ts` 仍綠；`Skel` 渲染出的節點帶 `aria-hidden="true"`
  - _Requirements: 3.1, 3.2, 3.4_
  - _Boundary: 共用 skeleton_
  - 驗證：沒有可操作的畫面（還沒有人用它）

- [x] 2. 鈴鐺占位
- [x] 2.1 鈴鐺讀取中畫照 `BellRow` 的列
  - `Bell.tsx` 的 loading 分支：保留外層 `bell-skeleton`（`role="status"`、`aria-label="讀取中"`）與 5 列
  - 每列高度 `--bell-row-h`，列內在圖示、路線（兩塊）、標題、時間的位置各放一個 `Skel`；不畫未讀點與日期標題
  - 拿掉 `.bell-skel-row` 的灰色整列樣式，換成列的版面樣式
  - 失敗、空、ready 分支不動
  - 可觀察完成狀態：`Bell.test.tsx` 在 loading 時數到 5 列，每列有 4 種位置的 `.skel`，所有 `.skel` 都 `aria-hidden`，外層只有一個 `role="status"`；失敗時沒有 `.skel` 而有重試鈕；第一頁回來後 `.skel` 為 0
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.3_
  - _Boundary: 鈴鐺占位_
  - 驗證站證據：打開鈴鐺，錄到占位列有形狀、有亮光掃過，然後換成通知列

- [ ] 3. 設定占位
- [ ] 3.1 設定讀取中畫照設定版面的占位
  - `SettingsContent.tsx` 的 `settings === null` 分支：換成 `settings-content` 外層（`role="status"`、`aria-label="讀取中"`），沿用讀好之後的 class 與間距
  - 內容：1 列最大工人數量（標籤塊加寬 120 的輸入框塊）、一排 4 塊模式、3 個站分組各 3、1、1 列（站名塊，每列標籤塊加開關塊）；數量寫成常數，不讀 `settings`
  - 結構跟 #1095 改完的設定選單一致；開工前先確認 #1095 的設定選單那一塊已合併，以它在 code 裡的結構為準
  - `loadError` 與 `status !== "ok"` 照舊畫失敗訊息；讀取中不畫儲存列
  - 可觀察完成狀態：`SettingsContent.test.tsx` 在 load 未回來時，數到 1 列工人數、4 塊模式、3 組 3／1／1，文字裡沒有「讀取設定中」，所有 `.skel` 都 `aria-hidden`；load 失敗時沒有 `.skel`；load 回來後 `.skel` 為 0 並出現內容
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.3_
  - _Boundary: 設定占位_
  - 驗證站證據：打開設定選單，錄到占位版面與讀好之後的位置對得上，然後換成內容

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1095 | 不是，只是改同一個檔案（`styles.css`、`SettingsContent.tsx`、`SettingsContent.test.tsx`） | 第 1、2 塊不用等。第 3 塊 `--blocked-by` #1095 本身，因為占位結構要跟它改完的版面一致 |
| #1093 | 不是，只是改同一個檔案（`styles.css`，它加 `.gate-tip-rows` 內距，這邊加 `.skel`） | 不用等 |
