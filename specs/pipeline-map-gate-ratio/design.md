# 設計文件 — pipeline-map-gate-ratio

## 1. Overview

產線圖待核准那一條帶的三個關卡，欄位改成 2:2:3：規格關卡第 1–2 欄、審查關卡第 3–4 欄、驗證關卡第 5–7 欄。有任務時，零筆的關卡的寬度上限，從一欄改成它在 2:2:3 裡的欄數。只動這一條帶。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 三個關卡都沒任務時佔滿七欄 | 產線與暫停兩條帶 |
| 零筆的關卡有任務時最寬到 2／2／3 欄 | 手機版（519px 以下） |
| 其餘規則（份數、150px、40px 直欄）不變 | 有任務的關卡的分寬度規則 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 關卡欄位比例 | 一塊就夠：版面表、零筆框的寬度上限、對應的測試。改動小，三處互相咬住（欄位表與 CSS 同一組數字），拆開會有一塊合併後 CI 紅 |

## 4. Architecture

沿用現在的做法，不新增機制。

- 沒任務的帶：`.map-grid[data-band-empty]` 七欄格線，框用 `--col` 與 `--span` 排。關卡的 `col`、`span` 改成 1/2、3/2、5/3 就會佔滿。
- 有任務的帶、零筆的框：`.map-box[data-empty]` 的上限現在寫死一欄 `(100% - 48px) / 7`。改成跟著 `--span`：`(100% - 48px) / 7 * span + (span - 1) * 8px`。`--span` 沒設就當 1，所以產線與暫停兩條帶的結果與現在一樣。
- `--span` 只在待核准那一條帶的零筆框上設（`cell.row` 是 `top`）。暫停那條的待補充、待裁決、異常 span 是 2，不能被帶進來。
- 手機版媒體查詢（519px 以下）不動。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/map/layout.ts` | `CELLS` 三個關卡的 `col`、`span`；更新檔頭說明 |
| `src/web/map/PipelineMap.tsx` | 零筆的框（`data-empty`）在 `cell.row` 是 `top` 時多帶 `--span` |
| `src/web/styles.css` | `.map-box[data-empty]` 桌面的 `max-width` 改用 `--span`（沒設當 1） |
| `src/web/map/layout.test.ts` | 欄位表改成新值；拿掉「關卡與站同欄」那三條，改成驗關卡三個加起來蓋滿七欄、不重疊 |
| `src/web/map/mapLayoutStyles.test.ts` | 補一條：CSS 的 `max-width` 用 `--span` |
| `src/web/Home.test.tsx` | 若有寫死關卡欄位的斷言就跟著改；它讀 `CELLS`，大多不用動 |

## 6. Components & Interfaces

**關卡欄位與寬度上限（Summary Only）。** 一段話：關卡的欄位表改值，零筆框的寬度上限改成吃 `--span`。不新增型別、介面、資料來源。畫面欄位沒有新增：框名、圖示、「<框名>：0 筆」都沿用現有。

| 畫面欄位 | 從哪來 |
|---|---|
| 框名與圖示 | `Cell.box` 與 `BoxIcon`，現有 |
| 欄位起點與跨幾欄 | `Cell.col`、`Cell.span`，現有欄位，只改值 |
| 零筆框的寬度上限 | `--span`（`PipelineMap.tsx` 從 `Cell.span` 設），現有欄位 |

## 7. Data Models

沒有改。

## 8. System Flows

畫面渲染時一次算好，沒有輪詢、計時器、新請求。多久被叫一次：每次產線圖重畫（既有）。一次做多少事：CSS 多算一個乘法。成本不變。

要點：

1. 三關卡零筆：整條帶走 `data-band-empty`，各框 `--col`／`--span` 排進七欄。
2. 有任務、也有零筆：零筆框走 `data-empty`，上限是 `--span` 欄寬；有任務的框照現有 `--w`、`--need`。
3. 空間擠：零筆框放不下 40px 以上時照現有規則縮成 40px 直欄（`min-width: 40px`、container query 88px 才橫寫）。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 欄位表新值、三個關卡蓋滿七欄 | `layout.test.ts` |
| 零筆的框桌面上限用 `--span`；手機規則沒動 | `mapLayoutStyles.test.ts` 讀 CSS |
| 待核准零筆框帶 `--span`，產線與暫停的零筆框不帶 | `Home.test.tsx` 或 `PipelineMap` 測試 |
| 1440／1280／1024 無水平捲動 | 驗證站證據（要真瀏覽器量寬度） |

沒有新的輪詢或每次請求都跑的路由，不需要請求預算的測試。

## 10. Integration & Migration Notes

一次合併。沒有資料搬移。預覽用既有情境與初始資料就造得出三種情況，不新增 `preview.scenarios`。

## 11. Open Questions / Risks

- 關卡不再對齊下面的站，是廠主「佔滿空間」要的取捨（requirements 已寫）。
- 驗證關卡有任務、其他兩個零筆時，兩個零筆的各上限兩欄，加上驗證關卡的份數，可能超過一排而換行。這是 flex 既有的換行行為，和 #1477 同。靠證據確認。
- 有任務的兩個關卡怎麼分寬度：照建議走，不改（requirements 已寫）。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1.1 | 關卡欄位與寬度上限（`CELLS` 新值） |
| Req 1.2 | 關卡欄位與寬度上限（`--span` 上限） |
| Req 1.3 | 關卡欄位與寬度上限（沿用 40px 直欄規則，不改） |
| Req 1.4 | 關卡欄位與寬度上限（沿用現有分寬度規則，不改） |
| Req 1.5 | 關卡欄位與寬度上限（上限算式含間距，總寬不超過容器） |
| Req 2.1–2.5 | 關卡欄位與寬度上限（只對 `top` 設 `--span`；手機媒體查詢、份數、讀寫都不動） |
| Req 3.1–3.3 | 關卡欄位與寬度上限（既有預覽情境，不新增） |
