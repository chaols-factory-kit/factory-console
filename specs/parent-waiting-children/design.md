# 技術設計 — parent-waiting-children

## 1. Overview

規格 `phase` 是 `implementing` 的母任務，卡片「在等什麼」現在是空的：`classify` 只在 `place.blocker_station` 為真時才看 blocked-by，而這種母任務 `blocker_station` 是假（`specReadsCode` 對 `implementing` 回 false）。

這次加一條新的分類：母任務在等子任務。判法逐條照 `dispatch.py` 3808–3831 行那一段。分類結果是 `BlockView` 的三個新種類，卡片、詳細頁、手機首頁共用同一個 `waitingOn` 入口，不另寫一套。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `implementing` 的母任務列出還開著的子任務，每筆帶狀態 | 改 `.factory/dispatch.py` |
| 子任務停在等廠主時，那一筆旁邊寫來源 | 把母任務算成等廠主（Requirement 2 第 4 條） |
| 兩個例外：補開、等合併 | 新增 GitHub 請求：子任務清單來自既有的 `Relations.children`，任務狀態來自既有的任務清單 |
| 對照派工的測試 | 子任務之間的 blocked-by、母任務自己的 blocked-by 規則（照舊） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 判斷與資料 | server 在 `Place` 多帶兩個欄位；shared 的 `waitingOn` 多三種 `BlockView`；對照派工的測試；預覽用的初始資料 |
| 畫面 | 卡片、詳細頁、手機首頁把新的 `BlockView` 畫出來 |
| 名詞表 | `CONTEXT.md` 卡片「在等什麼」那幾條 |

順序：判斷與資料 → 畫面。名詞表不依賴別塊，並行。

## 4. Architecture

```mermaid
flowchart LR
  A[spec.json 與 tasks.md] --> B[derivePlace]
  B --> C[Place.awaiting_children 與 spec_blocks]
  D[Relations.children] --> E[waitingOn]
  C --> E
  F[任務清單] --> E
  E --> G[BlockView]
  G --> H[卡片 詳細頁 手機首頁]
```

| 節點 | 說明 |
|---|---|
| B、C | server 已有 `specFor`，不新讀檔。多算兩個值 |
| E | `classify` 在 blocker 那條之前，先看母任務這一條 |
| G | 新增 `children`、`spawning`、`merging` 三種 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/model.ts` | `Place` 加 `awaiting_children`、`spec_blocks` |
| `src/server/line/place.ts` | `derivePlace` 算那兩個欄位；`BLOCK_RE` 對照 `dispatch.py` 的 `BLOCK_RE` |
| `src/shared/waiting-on.ts` | `BlockView` 加三種；`classify` 加母任務那一條；`QUEUED_STATE` 補三個鍵 |
| `src/shared/waiting-on.test.ts` | 單元測試 |
| `src/shared/waiting-on.dispatch.test.ts` | 對照派工的「在等子任務」那一段 |
| `src/web/map/MapCard.tsx` | 畫三種 |
| `src/web/map/cardState.ts` | 三種都算等待中 |
| `src/web/map/classify.ts` | `unknownNote`、計數認得新種類 |
| `src/web/detail/BlockedNow.tsx` | 詳細頁畫三種 |
| `src/web/detail/TaskSummary.tsx` | 摘要畫三種 |
| `seed/issues.json` | 加一筆母任務與子任務 |
| `seed/specs/parent-demo/spec.json` | 新增，`issue` 是那筆母任務，`phase` 是 `implementing` |
| `seed/specs/parent-demo/tasks.md` | 新增，塊數與子任務筆數對得上 |
| `CONTEXT.md` | 卡片「在等什麼」那幾條 |

## 6. Components & Interfaces

### 6.1 Place 的兩個欄位（Full Block）

碰判斷，標 Full Block。

| 欄位 | 型別 | 來源 |
|---|---|---|
| `awaiting_children` | `boolean` | `box === "規格"`、skill 是 `fac-spec`、`spec.phase === "implementing"`。照 `dispatch.py` 3809 行 |
| `spec_blocks` | `number \| null` | `tasks.md` 用 `^- \[[ xX]\] (\d+)\. ` 取不重複的塊號個數。讀不到、或 `awaiting_children` 為假是 `null` |

邊界條件：`tasks.md` 在 `specs` 清單裡沒有（讀不到）是 `null`，不是 0。`null` 時不判「補開」，跟 `dispatch.py` 的 `if blocks and total < blocks` 一致。

### 6.2 BlockView 的三種（Full Block）

| 種類 | 欄位 | 什麼時候 |
|---|---|---|
| `children` | `open: ChildItem[]`（最多 3 筆，編號小的在前）、`more: number` | 掛上的筆數不少於塊數（或塊數是 `null`），還開著的至少一筆 |
| `spawning` | `got: number`、`blocks: number` | 掛上的筆數少於塊數。照派工，不寫「在等子任務」 |
| `merging` | 無 | 子任務都關了，而且有一筆還沒合併完（見第 11 節第 1 題） |

`ChildItem`：

| 欄位 | 從哪來 |
|---|---|
| `number` | `Relations.children` |
| `state` | `stateOf(n, relations, byNumber)` 既有，回 `BlockerState` |
| `waitingFor` | 同上，`holding` 時有值 |
| `source` | 子任務是 `place.state === "waiting"` 且 box 是 `待裁決` 時，`sourceText(那筆任務)`；其他是 `null` |

分類順序（`classify` 內）：

1. 不是 `queued` 的照舊 `FREE`。
2. `place.awaiting_children` 為真：走母任務這一條，**不再看 blocker_station**（這種母任務 `blocker_station` 本來就是假）。
3. 其他照舊。

母任務這一條的細節：

| 情況 | 結果 |
|---|---|
| 關係還在讀 | `pending` |
| 關係整份失敗、沒憑證、這一筆讀不到 | `unknown`，帶原因（Requirement 3 第 3 條） |
| 掛上的筆數 < `spec_blocks` | `spawning` |
| 還開著的至少一筆 | `children` |
| 都關了、有一筆還沒合併完 | `merging` |
| 都關了、都合併了、或 0 筆 | `FREE` |

「還開著」：以任務清單裡 `state !== "closed"` 判。不在清單裡的子任務算還開著且 `state: "unlinked"`（寫「關聯未知」），不省略（Requirement 2 第 3 條）。

### 6.3 狀態對照（Summary Only）

`ChildItem.state` 沿用 `BlockerState`：實作中（running）、等廠主（waiting）、排隊（queued）、等待中（holding）、關聯未知（unlinked）。字由 `stateText` 出，不新寫。`BlockerState` 的 `waiting` 在卡片上寫「等廠主」並接 `source`。

### 6.4 畫面（Full Block）

`ui/plan-a.html` 的做法：在既有的 `mc-block` 那一行寫。

| 畫的欄位 | 在畫面這一側從哪拿 |
|---|---|
| 「在等子任務」字樣與子任務編號 | `BlockView.children.open[].number` |
| 每筆的狀態圖示與字 | `open[].state`，`StateIcon` 與 `stateText` 既有 |
| 「等廠主」旁邊的來源 | `open[].source`（新增，6.2） |
| 「另 N 筆」 | `BlockView.children.more`（新增，6.2） |
| 「在等規格站補開子任務 N/M」 | `spawning.got`、`spawning.blocks` |
| 「子任務都關了，等合併」 | `merging`，固定字 |
| 原因 | `unknown` 既有的 `unknownNote` |

每個欄位都是 `BlockView` 與 `Place` 的欄位，不需要新的 API。

`BLOCKERS_SHOWN`（卡片上最多列 3 個）既有，母任務這一條沿用同一個常數，不新寫一個 3。

### 6.5 cardState 與計數（Summary Only）

三種都算「等待中」（`QUEUED_STATE` 對到 `holding`），不算等廠主。`countsOf` 與 `orderInBox` 把新種類當 `waiting` 處理。

### 6.6 對照派工的測試（Full Block）

`waiting-on.dispatch.test.ts` 加一個 `extractChildrenRules`，用正規式從 `dispatch.py` 取：

| 取什麼 | 對到 |
|---|---|
| `spec.get("phase") == "implementing"` | `awaiting_children` 的 phase |
| `在等子任務` 字樣 | 卡片的字 |
| `total < blocks` 與 `開了…塊`／`子任務只開了` | `spawning` 的條件 |
| `子任務都關了，但` | `merging` 的字 |
| `BLOCK_RE` 的樣式 | `place.ts` 的 `BLOCK_RE` |

取不出來就丟錯，訊息同既有那幾條。

## 7. Data Models

沒有新的持久資料。`Place` 兩個欄位是 server 每次重算，不存。

## 8. System Flows

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `derivePlace` 算兩個欄位 | 每次載入與每次 poll，每筆開著的任務一次 | 已有的 `specFor` 加一次正規式掃 `tasks.md` 的文字，只對 `awaiting_children` 為真的任務做 |
| `waitingOn` 母任務這一條 | 畫面每次算 `classifyQueued`，每筆排隊任務一次 | 對每個子任務查任務清單的 Map，一次最多一層 `stateOf` |

沒有新的請求、沒有新的檔案讀取。子任務編號來自已經載入的 `Relations`，任務狀態來自已經載入的任務清單。

時鐘與資料：`waitingOn` 不看時間，所以畫面每一秒的重畫不會多做事。

## 9. Testing Strategy

| 測試 | 檔案 | 看什麼 |
|---|---|---|
| 單元 | `waiting-on.test.ts` | 六條 Requirement 1、四條 Requirement 2、三條 Requirement 3 的情況：0 筆、1 筆、4 筆、關一筆少一筆、子任務在待裁決、不在清單、關係讀不到、補開、等合併 |
| 對照派工 | `waiting-on.dispatch.test.ts` | 6.6 |
| server | `place.test.ts` | `awaiting_children` 與 `spec_blocks`：phase 不同、`tasks.md` 缺、塊號重複 |
| 元件 | `MapCard.test.tsx` | 三種的字、「另 N 筆」、等廠主的來源 |
| 請求預算 | `relations-budget.test.ts` 既有那一支 | 加一筆 `implementing` 母任務與 10 筆子任務，請求數與沒有它時一樣（第 4.6 節） |

## 10. Integration & Migration Notes

| 順序 | 做 |
|---|---|
| 1 | 判斷與資料：型別、server、`waitingOn`、測試、seed |
| 2 | 畫面，等 1 |
| 並行 | 名詞表 |

`Place` 多的是新欄位。快取或快照裡舊的 `Place` 沒有它，讀的一側當 `false`、`null`，不報錯。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`。它改 `href`，這一筆加 `Waiting` 旁邊畫三種新的 `BlockView` | 不用等 |
| #1265 card-family-highlight | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`、`seed/issues.json`。它加 icon 與標記、加一筆多子任務的主任務；這一筆畫新的等待行、加一筆 `implementing` 的母任務 | 不用等 |
| #1286 dispatch-stopped-owner | 不是，只是改同一個檔案 `src/shared/model.ts`、`seed/issues.json`。它在 `Task` 加 `dispatch_stopped`，這一筆在 `Place` 加 `awaiting_children`、`spec_blocks`；seed 加的是不同的任務 | 不用等 |

## 11. Open Questions / Risks

1. **「合併還沒 fetch 到」控制台看不到。** 那是派工本機的 git 狀態（`merges_missing` 先 fetch 再比對）。控制台只讀 GitHub。建議：控制台用「都關了，但其中一筆的 `task/<N>` PR 還是 open」當 `merging` 的條件。它比派工的條件窄，派工可能多等一輪而卡片沒寫。猜錯了的影響只是卡片少寫一行，改 `classify` 那一條。**這是對 Requirement 3 第 2 條的近似，不是逐字照派工。**
2. **子任務不在任務清單裡**（太舊沒載入）。建議：算還開著、寫「關聯未知」，不省略。猜錯了會多列一筆。
3. 「在等什麼」的行高：3 筆加「另 N 筆」在窄卡片可能換行。畫面站用 Tooltip 補全部，與既有的「＋N」同一個做法。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 在等子任務加編號 | 6.2 `children`；6.4 |
| R1.2 只列開著的 | 6.2 「還開著」 |
| R1.3 關了下次不列 | 6.2、第 8 節（每次重算） |
| R1.4 超過 3 筆 | 6.2 `children.more`；6.4 沿用 `BLOCKERS_SHOWN` |
| R1.5 0 筆不寫 | 6.2 表末列 |
| R1.6 不依所在的框 | 6.1 `awaiting_children` 由 `spec.phase` 與 skill 判 |
| R2.1 每筆寫狀態 | 6.2 `ChildItem.state`；6.3 |
| R2.2 等廠主寫來源 | 6.2 `ChildItem.source` |
| R2.3 讀不到寫關聯未知 | 6.2 「不在清單裡」；`unknown` |
| R2.4 不算等廠主 | 6.5 |
| R3.1 補開 | 6.2 `spawning` |
| R3.2 等合併 | 6.2 `merging`；第 11 節第 1 題 |
| R3.3 讀不到寫原因 | 6.2 `unknown` |
| R3.4 對照派工的測試 | 6.6 |
| R4.1、R4.2 名詞表 | 第 3 節「名詞表」那一塊；第 5 節 `CONTEXT.md` |
