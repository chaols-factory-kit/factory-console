# 實作任務 — pipeline-map-gate-ratio

- [ ] 1. 關卡欄位與寬度上限
- [ ] 1.1 改版面表、零筆框上限與測試
  - `layout.ts` 的 `CELLS`：規格關卡 col 1 span 2、審查關卡 col 3 span 2、驗證關卡 col 5 span 3；更新檔頭說明
  - `PipelineMap.tsx`：零筆的框在 `cell.row` 是 `top` 時帶 `--span`；其餘零筆框不帶
  - `styles.css`：`.map-box[data-empty]` 桌面 `max-width` 改成 `(100% - 48px) / 7 * var(--span, 1) + (var(--span, 1) - 1) * 8px`；手機規則不動
  - 測試：`layout.test.ts` 欄位表改新值，拿掉三條「關卡與站同欄」，改驗三個關卡蓋滿七欄不重疊；`mapLayoutStyles.test.ts` 驗上限用 `--span`；驗待核准零筆框帶 `--span`、產線與暫停的不帶
  - 可觀察完成狀態：`CELLS` 三個關卡的 `[col, span]` 是 `[1,2]`、`[3,2]`、`[5,3]`；渲染待核准零筆框的 `--span` 是 2、2、3，產線與暫停零筆框沒有 `--span`；CSS 的零筆框桌面上限含 `var(--span`；`checks.json` 的測試全綠
  - 驗證站證據：1440、1280、1024 寬各一張：三個關卡都沒任務（佔滿七欄、無水平捲動）、只有一個關卡有任務（零筆的最寬到 2／2／3 欄）、任務多（縮成 40px 直欄）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3_
  - _Boundary: 關卡欄位與寬度上限_
