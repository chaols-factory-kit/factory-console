# 實作任務 — tip-count-direction

- [x] 1. 倒數條方向
- [x] 1.1 倒數條改成從空長到滿
  - `src/web/styles.css`：`.loading-screen .tip .count > i` 起始 `transform: scaleX(0)`，`@keyframes tip-count` 改成 `from scaleX(0)`、`to scaleX(1)`
  - `src/web/load/loadingStyles.test.ts`：加條的方向測試
  - 不改 `Tip.tsx`、六秒長度、一秒緩衝、停住的規則、減少動態的規則
  - 可觀察完成狀態：測試讀 `styles.css`，看到 `tip-count` 的 `from` 是 `scaleX(0)`、`to` 是 `scaleX(1)`，而且 `.count > i` 的基底是 `scaleX(0)`；既有的 `paused` 與 `animation: none` 測試照樣綠
  - 驗證：沒有可操作的畫面差異可由測試看到動畫過程，由驗證站錄條往右長的證據
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 倒數條方向_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2051 mobile-station-drawer | 不是，只是改同一個檔案 `src/web/styles.css` | 不用等 |
