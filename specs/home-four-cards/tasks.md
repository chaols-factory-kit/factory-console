# 實作任務 — home-four-cards

- [x] 1. B1 拿掉異常卡
- [x] 1.1 程式與樣式拿掉異常卡
  - `src/web/standing/cells.ts`：`CellKey` 拿掉 `"anomaly"`，拿掉 `Card.anomalyReasons`、異常原因的判法與計數函式、`MULTI_LABEL`、`MULTI_PR`、`OFF_TABLE`，`computeCards` 只回四張
  - `src/web/standing/StatusCard.tsx`：拿掉 `anomaly` 的問號、圖示、補充行與不再用的 import
  - `src/web/standing/StatusRow.tsx`：註解改成四張
  - `src/web/styles.css`：拿掉 `.status-card.is-anomaly` 與 `.status-card.is-anomaly .status-icon`，註解的「五張」改四張
  - 可觀察完成狀態：`computeCards` 回傳的 key 依序是 `waiting`、`major`、`running`、`queued`；畫面 `.map-stats-row > [data-cell]` 是四個；`src/web` 底下找不到 `"anomaly"` 卡的 key、`is-anomaly`、`anomalyReasons`；產線圖仍畫「異常」框，待決定卡的筆數仍含異常框的任務
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3_
  - _Boundary: B1 拿掉異常卡_
- [x] 1.2 區塊說明與名詞表
  - `CONTEXT.md`：拿掉「異常卡」整節；「頁面最上面五張卡的第 N 張」改成四張；「多狀態」條目那句「在異常卡下段的膠囊依序列出」改成不指向卡；「想了解更多：多狀態」移到「待決定」區塊說明最後
  - 可觀察完成狀態：`CONTEXT.md` 找不到「異常卡」與「五張」；「待決定卡」說明沒有指向異常卡的字；「待決定」區塊說明帶「想了解更多：多狀態」；覆蓋測試通過
  - _偏離原計畫：「想了解更多」解析器只取第一條（`blockHelp.ts` 的 `learn ??=`），「待決定」區塊原有的「想了解更多：待決定」排在前面會擋掉新的。改成把那一行換成「想了解更多：多狀態」，不是再加一行。_
  - _Requirements: 1.5, 1.6, 2.4, 3.3_
  - _Boundary: B1 拿掉異常卡_
- [x] 1.3 預覽檢查與測試跟著改
  - `scripts/seed-verify.mjs`：卡的集合拿掉「異常」，異常框任務數與「同時多狀態與多PR」的檢查留著，註解不再寫卡
  - 測試：`src/web/standing/cells.test.ts`、`cells.seed.test.ts`、`cells.max.test.ts`、`standing.test.tsx`、`src/web/load/LoadGapBanner.test.tsx`、`src/web/map/mapLayoutStyles.test.ts`（算式改 `4 * 下限 + 3 * 間距`）、`src/server/glossary/statusHelp.test.ts`、`blockHelp.test.ts` 改成四張，拿掉異常卡的斷言；三個縮寫的測試改讀「待決定」區塊
  - 可觀察完成狀態：`commands.test` 全綠；全部測試找不到「異常卡」、`[data-cell="anomaly"]`、`is-anomaly`；`seed-verify.mjs` 通過，預覽初始資料仍有異常框任務
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: B1 拿掉異常卡_
- 驗證站證據：首頁最上面是四張卡，四張等寬排成一排、右邊沒有空位卡；產線圖仍有「異常」框。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/styles.css` 與 `src/web/standing/standing.test.tsx`。它改 `.waiting-go` 與「每張卡都有決定」的斷言；這一筆拿掉 `.is-anomaly` 與異常卡的斷言 | 不用等 |
