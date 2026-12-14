# 設計文件 — home-four-cards

## 1. Overview

首頁現況卡從五張變四張：拿掉異常卡。卡的清單、圖示、樣式、區塊說明、預覽檢查與測試裡的異常卡一併拿掉。異常的判法（`line.anomaly`、`tasksInBox(tasks, "異常")`）、產線圖的異常框、通知不動。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 對到 requirements 的三個 Requirement |
| Non-Goals | 產線圖異常框、異常判法、通知、手機版、待決定卡下段的字（見 requirements「不包含」） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| B1 拿掉異常卡 | `cells.ts` 不再算異常卡；`StatusCard` 不再畫異常卡的問號、圖示、補充行；樣式拿掉 `.is-anomaly`；`CONTEXT.md` 拿掉「異常卡」與「五張」字樣；預覽檢查與測試跟著改 |

只有一塊。程式、`CONTEXT.md`、測試要同一個 PR 一起動：覆蓋測試要求每一條區塊說明都有前端用到，先拿 `CONTEXT.md` 或先拿前端，CI 都會紅（5.3 第一關）。

## 4. Architecture

沒有新元件、沒有新資料。全部是拿掉既有的東西。四張卡排法沿用 `.map-stats-row` 的 `auto-fit`，不改斷點（requirements：照建議走）。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/standing/cells.ts` | `CellKey` 拿掉 `"anomaly"`；拿掉 `Card.anomalyReasons`、`reasonFlags`、`anomalyReasons`、`countReasons`、`MULTI_LABEL`、`MULTI_PR`、`OFF_TABLE`、`computeCards` 的異常那一張；`tasksInBox` 的引用若只剩這裡用就一併拿掉 import |
| `src/web/standing/StatusCard.tsx` | 拿掉 `help`、`glyph`、`extra` 的 `anomaly` 分支與 `Warn`、`MULTI_*` 的 import |
| `src/web/standing/StatusRow.tsx` | 註解改成四張 |
| `src/web/styles.css` | 拿掉 `.status-card.is-anomaly`、`.status-card.is-anomaly .status-icon`；註解「五張」改四張，「一欄五張」改一欄四張；`--card-red` 還有別處用（進行中警示），保留 |
| `CONTEXT.md` | 拿掉「異常卡」整節與它的「想了解更多：多狀態」；「頁面最上面五張卡的第 N 張」改成四張；「多狀態」條目那句「在異常卡下段的膠囊依序列出」改成不指向卡；「想了解更多：多狀態」移到「待決定」區塊說明的最後 |
| `scripts/seed-verify.mjs` | 「五張卡的情境」那一段拿掉卡「異常」的集合；異常框任務數與「同時多狀態與多PR」的檢查留著，改成對異常框的檢查，註解不再寫卡 |
| `src/web/standing/cells.test.ts`、`src/web/standing/cells.seed.test.ts`、`src/web/standing/cells.max.test.ts`、`src/web/standing/standing.test.tsx`、`src/web/load/LoadGapBanner.test.tsx` | 四張卡、`KEYS` 四個、`.map-stats-row > [data-cell]` 長度四；拿掉異常卡的斷言與 `is-anomaly` 樣式斷言 |
| `src/web/map/mapLayoutStyles.test.ts` | 「五張卡同排」改成四張：`4 * 下限 + 3 * 間距 <= 1024 - 100` |
| `src/server/glossary/statusHelp.test.ts`、`src/server/glossary/blockHelp.test.ts` | 區塊名清單拿掉「異常卡」；三個縮寫的測試改讀「待決定」區塊的 `terms` 與 `learn`；「五條卡說明」改四條 |

## 6. Components & Interfaces

### 6.1 B1 拿掉異常卡 — Full Block

`computeCards` 回傳四張，順序 `waiting`、`major`、`running`、`queued`。簽名不變。

| 畫面上的東西 | 從哪來 |
|---|---|
| 四張卡的標籤、筆數、下段 | 既有的 `Card`（`label`、`count`、`items`），不變 |
| 待決定卡的筆數 | `waitingTasks(tasks)`，照舊含異常框的任務 |
| 產線圖異常框 | `PipelineMap` 的 `tasksInBox`，不動 |

邊界條件：

| 情況 | 長什麼樣 |
|---|---|
| 沒有異常框的任務 | 四張卡與以前相同 |
| 有異常框的任務 | 它們只出現在產線圖異常框與待決定卡（筆數、下段已等多久） |
| 1024 寬 | 四張一排，每張至少 160px |
| 容器窄於 320px | 一欄 |

`tasksInBox` 仍由 `PipelineMap` 匯出，其他地方在用，不動。

## 7. Data Models

`Card` 少一個欄位 `anomalyReasons`，`CellKey` 少一個值。沒有新型別，沒有資料搬移。

## 8. System Flows

沒有新的請求，沒有輪詢，沒有新計時器。卡的輪播計時器少一個（五個變四個），成本只降不升。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 四張卡的順序與結構 | `standing.test.tsx`、`cells.test.ts`：`computeCards` 的 key 是四個；畫面 `.map-stats-row > [data-cell]` 是四個 |
| 沒有異常卡 | `[data-cell="anomaly"]` 不存在；原始碼與 `CONTEXT.md` 找不到「異常卡」 |
| 待決定卡仍含異常框的任務 | 既有的 `cells.test.ts` 待決定筆數斷言保留 |
| 版面 | `mapLayoutStyles.test.ts` 四張同排的算式；一欄的斷言保留 |
| 說明覆蓋 | `coverage.test.ts` 與 `blockHelp.test.ts` 通過：沒有條目指向已拿掉的卡 |
| 預覽資料 | `seed-verify.mjs` 與它的測試通過，異常框任務仍在 |

不排請求預算的測試：沒有新增被反覆叫的東西。

## 10. Integration & Migration Notes

一個 PR 一次上線，不需要順序。沒有資料搬移，沒有設定。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 「多狀態」的說明入口 | 原本由異常卡的「想了解更多」指向。拿掉後改掛在「待決定」區塊（那裡寫異常原因）。這是照既有的寫法推的，沒有人另外要求 |
| 預覽初始資料的異常任務 | 不改資料，只拿掉卡的集合檢查；異常框的檢查留著 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/styles.css` 與 `src/web/standing/standing.test.tsx`。它改 `.waiting-go` 與「每張卡都有決定」的斷言；這一筆拿掉 `.is-anomaly` 與異常卡的斷言 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 只有四張卡 | 6.1（`cells.ts`、`StatusCard.tsx`） |
| R1.2 四張一排等寬 | 6.1 邊界條件；`styles.css` 沿用 `auto-fit`；`mapLayoutStyles.test.ts` |
| R1.3 窄時一欄 | 6.1 邊界條件；`styles.css` 既有一欄規則不動 |
| R1.4 產線圖異常框 | 6.1 表（不動） |
| R1.5 區塊說明沒有異常卡、五張卡 | 6.1（`CONTEXT.md`） |
| R1.6 `CONTEXT.md` 字樣 | 6.1（`CONTEXT.md`） |
| R2.1 判法不變 | 6.1 表（不動判法） |
| R2.2 待決定卡含異常框任務 | 6.1 表 |
| R2.3 通知不變 | 6.1（不動） |
| R2.4 待決定卡說明不指向異常卡 | 6.1（`CONTEXT.md`） |
| R3.1 預覽資料有異常框任務 | 6.1（`seed-verify.mjs` 檢查留著） |
| R3.2 測試不期待異常卡 | 第 9 節 |
| R3.3 覆蓋測試通過 | 第 9 節 |
