# 設計文件 — band-sub-count

## 1. Overview

產線圖每條帶的標題（`.band-head`）旁加一個副標「N 筆」。N 是這條帶每一框開著的任務數加總。零筆也寫「0 筆」。只動畫面這一側，不動資料、不動輪詢。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 三條帶各一個副標；與標題同行；比標題小、比標題淡；窄螢幕不換行；名詞表與舊測試跟上 |
| Non-Goals | 拆成待派工、等待中或各框的筆數；改框標題；已完成筆數；手機版另外的版面（理由見 requirements 的「不包含」） |

## 3. Boundary Commitments

只有一塊：

| Boundary | 內容 |
|---|---|
| 帶副標 | 算帶總數、畫副標、樣式、名詞表、測試 |

一塊就夠：改動小、彼此互相依賴，拆開沒有一塊能單獨驗。

## 4. Architecture

沿用現有的 `PipelineMap` 畫法。`BANDS.map` 已經對每條帶算過 `bandIsEmpty`，副標在同一處用同一份 `tasks` 算數字。不新增狀態、不新增資料來源。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/map/PipelineMap.tsx` | 新增 `bandCount(tasks, row)`；`band-head` 裡加副標 |
| `src/web/styles.css` | 新增 `.band-sub`；`.band-head` 加不換行 |
| `CONTEXT.md` | 「產線圖」的「名詞與筆數」補一條 |
| `src/web/map/blocked.test.tsx` | 改「三條帶只有帶名」那一條 |
| `src/web/map/bandSub.test.tsx` | 新增，算數與零筆的測試 |

## 6. Components & Interfaces

### 帶副標（Summary Only）

一段話：`bandCount(tasks, row)` 把這條帶每一框的 `tasksInBox(tasks, box).length` 加起來。`tasksInBox` 已經只取 `state === "open"`，所以已關掉的任務不算。副標寫在 `h3.band-name` 之後、同一個 `.band-head` 裡，用 `span.band-sub`（不用 `.heading-sub`，因為它是 `p`、而且既有測試斷言產線圖裡沒有 `.heading-sub`）。

畫面欄位來源：

| 欄位 | 從哪來 |
|---|---|
| 帶名 | 既有 `BANDS[].name`（`layout.ts`） |
| N | 既有 `tasksInBox`、`CELLS`、`Task.state`，在 `PipelineMap.tsx` 新增 `bandCount` 加總。不需要新欄位或新介面 |
| 「筆」 | 固定字 |

樣式：`.band-sub` 12px、`opacity: 0.75`、`white-space: nowrap`；數字用既有的 `tabular-nums`。`.band-head` 已是 `align-items: baseline`，大小不同的字照字底對齊。`.band-head` 加 `flex-wrap: nowrap`，副標不換到下一行；標題與副標都短，窄螢幕放得下。

## 7. Data Models

沒有新增。

## 8. System Flows

畫面每次 render 時算一次。沒有輪詢、計時器、新路由。

| | |
|---|---|
| 多久被叫一次 | 跟著現有的 render：poll 帶來新任務時一次，不新增任何觸發 |
| 一次做多少事 | 對記憶體裡的 `tasks` 過濾三次（每條帶各一次，各框合計 16 次 filter），不讀檔、不打請求 |

## 9. Testing Strategy

| 測什麼 | 在哪 |
|---|---|
| 各帶的 N 等於各框開著的任務加總；已關掉的不算 | `bandSub.test.tsx` |
| 全空的帶寫「0 筆」（用 `bottom-empty` 與全空資料） | `bandSub.test.tsx` |
| 副標與標題在同一個 `.band-head`，副標元素在標題之後 | `bandSub.test.tsx` |
| `.band-sub` 的字級小於 `.band-name`、不換行 | `mapLayoutStyles.test.ts` 風格的 CSS 字串斷言，放進 `bandSub.test.tsx` |
| 舊測試改成「帶名加副標」 | `blocked.test.tsx` |
| 1440、1280、1024 寬不出現水平捲動 | 驗證站證據；測試看不到真實排版 |

不新增請求預算測試：沒有新的請求或讀檔（第 8 節）。

## 10. Integration & Migration Notes

不用 migration，不動 `contract.json`（預設初始資料有任務，`?seed-board=empty`、`?seed-board=bottom-empty` 已登記，錄得到「0 筆」）。一塊一個 PR。

## 11. Open Questions / Risks

沒有。風險：副標加在標題旁，最窄的手機寬度要靠驗證站確認不撐出水平捲動。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/PipelineMap.tsx` 與 `src/web/styles.css`。它改 `waitingTasks` 與 `.waiting-go`；這一筆加 `bandCount` 與 `.band-sub` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 副標「N 筆」 | 帶副標（`bandCount` 與 `span.band-sub`） |
| R1.2 零筆「0 筆」 | 帶副標（`bandCount` 回 0 照樣畫） |
| R1.3 不拆分 | 帶副標（只輸出一個總數） |
| R1.4 不含已關掉 | 帶副標（沿用 `tasksInBox` 的 open 篩選） |
| R2.1 同一行旁邊 | 帶副標（同一個 `.band-head`） |
| R2.2 小且淡 | 帶副標（`.band-sub` 12px、opacity 0.75） |
| R2.3 窄不換行 | 帶副標（`white-space: nowrap`、`.band-head` 不換行） |
| R2.4 三種寬度無水平捲動 | 帶副標（樣式；驗證站證據） |
| R3.1 名詞表 | 帶副標（`CONTEXT.md`） |
| R3.2 舊測試 | 帶副標（`blocked.test.tsx`） |

塊對得到條件，條件對得到塊。
