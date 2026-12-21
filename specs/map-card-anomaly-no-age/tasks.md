# 實作任務 — map-card-anomaly-no-age

- [ ] 1. 異常框卡片不畫等待時間
- [ ] 1.1 MapCard 在異常框不畫等待時間，並補測試
  - `src/web/map/MapCard.tsx`：等待時間那一格的條件加上 `place.box !== "異常"`
  - `src/web/map/MapCard.test.tsx`：補異常框與非異常框兩組測試
  - 可觀察完成狀態：測試看得到：異常框、等待中的卡片沒有 `.mc-age`，整張卡片文字不含「?」，標題與其他標記還在；非異常框、等待中的卡片照舊有 `.mc-age`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 1. 異常框卡片不畫等待時間_
- 驗證站證據：產線圖上異常框的卡片頭一行沒有「?」
