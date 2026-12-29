# 設計文件 — parent-waiting-order

來源任務：#3263。需求見 `requirements.md`。改 `specs/station-task-order/` 的框內順序。

## 1. Overview

框內順序由 `orderInBox` 決定，分四組。它現在只把分類是「被別的任務擋住」的放進「等待中」那一組。母任務的三種分類（在等子任務、等合併、等補開）都落進「待派工」那一組。這一筆讓「在等子任務」與「等合併」改進「等待中」那一組。「等補開」照舊。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 改 `orderInBox` 的分組條件 | 改分類的判法（`waitingOn`） |
| 三種主任務的測試 | 改筆數的算法（`countsOf`）、卡片樣子、派工 |
| 名詞表與預覽情境的說明跟著改 | 改 `sortInBox`、`compareSince`、待決定清單、決定頁、首頁現況卡清單 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 框內排序 | `orderInBox` 的分組、測試、`CONTEXT.md`「等待中」、預覽情境說明 |

只有一個。改動只有一處判斷，拆開沒有可以獨立合併的單位。

## 4. Architecture

```mermaid
flowchart LR
  A[classifyQueued] --> C[orderInBox]
  B[tasksInBox] --> C
  C --> D[PipelineMap]
  C --> E[StationDrawer]
  C --> F[visibleNumbers]
```

| 節點 | 說明 |
|---|---|
| classifyQueued | 照舊。每一筆排隊任務給一個分類 |
| tasksInBox | 照舊。這一框開著的任務 |
| orderInBox | 唯一要改的地方 |
| PipelineMap | 產線圖的框與「＋N 筆」 |
| StationDrawer | 站的抽屜 |
| visibleNumbers | 換框閃動用的「看得到的卡」 |

三個使用者都呼叫同一個函式，順序因此一致。手機產線頁用的是同一個 `PipelineMap` 與 `StationDrawer`，不另外改。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/map/PipelineMap.tsx` | `orderInBox` 的分組條件與註解 |
| `src/web/map/orderInBox.test.tsx` | 加三種主任務的排序測試 |
| `src/web/map/StationDrawer.test.tsx` | 加抽屜裡三種主任務的順序測試 |
| `CONTEXT.md` | 「這個產品」的「等待中」那一詞 |
| `.factory/contract.json` | `preview.scenarios`「站的抽屜：每一種說明」裡，規格框卡片位置那幾句 |

## 6. Components & Interfaces

### 框內排序 — Full Block

簽名不變：`orderInBox(list: Task[], kinds: ReadonlyMap<number, BlockView>): Task[]`。

只有排隊任務的分組改了。進行中與等廠主決定照舊。

| 分類（`BlockView.kind`） | 派工派不派 | 組 | 改了嗎 |
|---|---|---|---|
| `waiting`（被別的任務擋住） | 不派 | 等待中 | 否 |
| `children`（在等子任務） | 不派 | 等待中 | **是** |
| `merging`（子任務都關了，等合併） | 不派 | 等待中 | **是** |
| `spawning`（子任務還沒開齊） | 叫規格站回來補開 | 待派工 | 否 |
| `free` | 派 | 待派工 | 否 |
| `unknown`、`pending`、`kinds` 沒有它 | 不知道 | 待派工 | 否 |

組內次序照舊：`sortInBox`（等級由高到低，同級再照編號）。所以兩種「等待中」的任務自然混在一起排。

不能沿用 `countsOf` 的歸類。它把 `spawning` 也算在等待中，而順序上 `spawning` 要留在待派工。

畫面上沒有新欄位。排序用到的值：

| 用到的值 | 從哪來 |
|---|---|
| 狀態 | `Task.place.state` |
| 分類 | `BlockView.kind`，由 `classifyQueued` 給 |
| 等級 | `Task.severity` |
| 編號 | `Task.number` |

名詞表要寫明的三件事：

| 主任務 | 「等待中」那一詞要寫的 |
|---|---|
| 子任務還開著 | 排在「等待中」那一組 |
| 子任務都關了、合併還沒到 | 排在「等待中」那一組 |
| 子任務還沒開齊 | 順序排在「待派工」那一組；框標題的筆數仍算在等待中 |

## 7. Data Models

沒有新資料、新欄位、新型別。

## 8. System Flows

讀到任務與關係 → `classifyQueued` 給分類 → 每一框 `tasksInBox` 過濾 → `orderInBox` 排序 → 畫卡。

關係讀回來之前，母任務的分類是 `pending`，先排在待派工那一組；讀回來才移到後面。被別的任務擋住的任務現在就是這樣。

沒有新的輪詢、計時器、請求或讀檔。這一筆只多比兩個字串。

## 9. Testing Strategy

| 測什麼 | 對到 |
|---|---|
| 在等子任務的主任務排在待派工後面，等級比較高也一樣 | R1.2、R1.8 |
| 子任務都關了、合併還沒到的主任務排在待派工後面 | R1.3 |
| 子任務還沒開齊的主任務留在待派工那一組 | R1.4 |
| 子任務都關了、合併都到了的主任務留在待派工那一組 | R1.5 |
| 等待中那一組混排：等級高在前，同級編號小在前 | R1.6、R1.7 |
| 抽屜列出的順序與 `orderInBox` 相同 | R2.1、R3.1 |
| 既有的 `orderInBox` 測試不改就通過 | R1.1、R1.9 |

三種主任務的測試用真的任務與關係，經過 `classifyQueued` 再排。只手寫分類的話，分類與排序接不起來也測不出來。

預覽不用造新資料。情境「站的抽屜：每一種說明」在規格框已經有這幾筆：

| 任務 | 是哪一種 | 改完排在哪一組 |
|---|---|---|
| #9880 | 子任務還沒開齊 | 待派工 |
| #1302 | 一般的待派工，未分級 | 待派工 |
| #9883 | 子任務都關了、等合併 | 等待中 |
| #9885 | 在等子任務，等級「一般」 | 等待中 |
| #811 | 在等子任務，未分級 | 等待中 |

#9885 的等級比 #1302 高，現在排在它前面，改完排在它後面。

## 10. Integration & Migration Notes

單一 PR。沒有資料搬移，沒有上線順序。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改預覽的啟動指令與展示版情境，這一筆只改「站的抽屜：每一種說明」那一條的說明 | 不用等 |
| #3204 page-opens | 不是，只是改同一個檔案 `.factory/contract.json`。它加「每一頁」那幾條新情境 | 不用等 |
| #3255 machine-history | 不是，只是改同一個檔案 `.factory/contract.json`。它加自己的新情境 | 不用等 |

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 框標題的「等待中 M」含子任務還沒開齊的主任務，順序上它在待派工 | `requirements.md` 已寫明，這一筆不改筆數 |
| 改完之後，#9883、#9885 可能收進規格框的「＋N 筆」，預覽情境原本寫的卡片位置就不對 | 同一筆子任務改那幾句。實際位置開預覽看過再寫 |
| 「等合併」是控制台的近似判法（子任務關了而 PR 還開著） | 既有行為，這一筆不改 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 四組 | 框內排序（既有的四組） |
| R1.2 在等子任務 | 框內排序：`children` |
| R1.3 等合併 | 框內排序：`merging` |
| R1.4 還沒開齊 | 框內排序：`spawning` |
| R1.5 合併都到了 | 框內排序：`free` |
| R1.6、R1.7 混排與次序 | 框內排序：組內 `sortInBox` |
| R1.8 等級高也在後 | 框內排序：先分組再比等級 |
| R1.9 未知與還沒讀 | 框內排序：`unknown`、`pending` |
| R2.1 抽屜 | 框內排序：`StationDrawer` 呼叫同一個函式 |
| R2.2 手機 | 框內排序：手機用同一組元件 |
| R2.3 ＋N 筆 | 框內排序：框照排好的順序切 |
| R2.4、R2.5、R2.6 筆數、卡片、派工不變 | 框內排序：第 5 節沒有這幾處的檔案 |
| R3.1 測試 | 框內排序：第 9 節 |
| R3.2、R3.3 證據 | 框內排序：`tasks.md` 的驗證站證據 |
| R3.4 名詞表 | 框內排序：`CONTEXT.md` |
