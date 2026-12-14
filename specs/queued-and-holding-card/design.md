# 設計文件 — queued-and-holding-card

## 1. Overview

兩件事。第一，首頁第四張卡的大數字從「待派工」改成「待派工加等待中」，下面一行拆開寫，下段仍只列待派工。第二，任務頁標題列、任務頁摘要、手機版產線圖清單三處原本直接讀 `place.state`，所以等待中的任務被寫成待派工；改成先看分類，等待中的寫「等待中」。

判斷「在不在等」沿用 `classifyQueued` 與 `waitingOn`，不動。新增的只有一個小函式，把「這一筆要顯示哪個狀態」收成一處。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 第四張卡的標籤、大數字、下面一行照 requirements | 動 `classifyQueued`、`waitingOn` 的判定 |
| 三處任務頁與清單，等待中的寫等待中 | 決定頁標題列（`decide/Header.tsx`）與 `decide/DecidePage.tsx` 用的 `Now` |
| 不新增請求、不新增 API | 下段輪播列等待中的任務 |
| `CONTEXT.md` 與卡上寫的一致 | #1256 的問號說明整份改寫 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 一、第四張卡 | `cells.ts` 的 `computeCards` 算合計與拆開的數字；`StatusCard.tsx` 寫標籤、那一行、空狀態、變淡 |
| 二、顯示狀態 | 新增 `shownState`，任務頁標題列、摘要、手機版清單用它 |
| 三、文件 | `CONTEXT.md` 的「待派工卡」那一節 |

三塊互相不點名對方新增的東西，可以並行。第三塊只改文字。

## 4. Architecture

```mermaid
flowchart LR
  A[任務清單與關係] --> B[classifyQueued]
  B --> C[computeCards]
  C --> D[StatusCard]
  B --> E[shownState]
  E --> F[任務頁標題列]
  E --> G[任務頁摘要]
  E --> H[手機版清單]
```

| 圖上的 | 說明 |
|---|---|
| classifyQueued | 既有。每一筆排隊的任務分成 free、waiting、unknown、pending |
| computeCards | 既有。多算一個合計與 free 的筆數 |
| shownState | 新。等待中回 `holding`，其餘照 `place.state` |

**shownState 只有 waiting 才改。** 關聯未知與關係還沒讀都照 `place.state`，也就是待派工（Requirement 3 第 4 條）。這與 `cardState`（產線圖卡片，未知與還沒讀會畫斷開的連結）故意不同，所以不直接用 `cardState`。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/standing/cells.ts` | `Card` 加 `queuedFree`；待派工卡的標籤、`count`、下段來源 |
| `src/web/standing/cells.test.ts` | 對應測試 |
| `src/web/standing/StatusCard.tsx` | 「待派工」那一行、空狀態、變淡 |
| `src/web/standing/StatusCard.test.tsx` | 對應測試 |
| `src/web/map/cardState.ts` | 加 `shownState` |
| `src/web/map/cardState.test.ts` | 對應測試 |
| `src/web/detail/DetailPage.tsx` | `Top` 多收 `tasks`、`relations`，標題列用 `shownState`；`TaskSummary` 同 |
| `src/web/detail/TaskSummary.tsx` | 多收 `tasks`、`relations`，「所在」用 `shownState` |
| `src/web/detail/DetailPage.test.tsx` | 標題列與摘要的等待中 |
| `src/web/map/StationList.tsx` | `TaskLink` 與 `StationList` 多收 `kinds`，圖示用 `shownState` |
| `src/web/mobile/MobileLine.tsx` | 算一次 `classifyQueued`，傳給 `StationList` |
| `src/web/map/StationList.test.tsx` | 對應測試 |
| `CONTEXT.md` | 「待派工卡」那一節 |

## 6. Components & Interfaces

### 6.1 shownState — Full Block

```
shownState(task: Task, view: BlockView | undefined): StateKind | null
```

| 條件 | 回傳 |
|---|---|
| `task.place === null` | `null` |
| `place.state === "queued"` 而且 `view?.kind === "waiting"` | `"holding"` |
| 其餘，含 `view` 是 `undefined`、unknown、pending | `place.state` |

狀態字用既有的 `stateText(kind)`，`holding` 的字就是「等待中」。

### 6.2 第四張卡 — Full Block

`computeCards` 待派工卡：

| 欄位 | 值 | 來源 |
|---|---|---|
| `label` | `"待派工與等待中"` | 常數 |
| `count` | `queuedCounts.pending > 0 ? free : free + waiting` | `countsOf(kinds)`，`kinds` 是既有的 `classifyQueued` |
| `queuedFree`（新） | `queuedCounts.free` | 同上 |
| `blocked` | `queuedCounts.waiting` | 既有 |
| `blockedPending` | `queuedCounts.pending > 0` | 既有 |
| `blockedUnknown` | `queuedCounts.unknown` | 既有 |
| `items` | 只列 free，照 `bySince` | 既有 `queued` 清單，不動 |

`StatusCard` 畫面欄位：

| 畫面上的 | 從哪來 |
|---|---|
| 標籤 | `card.label` |
| 大數字 | `card.count` |
| 「待派工 N」 | `card.queuedFree` |
| 「等待中 M」 | `card.blocked` |
| 「關係還沒讀」 | `card.blockedPending` |
| 「關聯未知 K」 | `card.blockedUnknown`，K 是 0 不寫 |
| 下段空狀態 | `card.items`、`card.blocked`、`card.count`、`card.failed` |

那一行：`blockedPending` 為真時寫「待派工 N・關係還沒讀」，N 是 `queuedFree`，不寫等待中；否則寫「待派工 N・等待中 M」，之後接「・關聯未知 K」。

空狀態：`items` 是空、`blocked > 0` 而且不是 pending 時寫「沒有待派工的任務」；`count === 0` 寫「沒有任務」。

變淡：`count === 0 && !blockedPending`。等待中大於 0 時 `count` 就大於 0，所以不變淡。

問號區塊名 `待派工卡` 不改，`CONTEXT.md` 的條目名也不改，只改內文。

### 6.3 任務頁標題列與摘要 — Summary Only

`Top` 與 `TaskSummary` 多收 `tasks` 與 `relations`，用 `waitingOn(task, relations ?? {phase:"loading"}, tasks)` 取得 view，再 `shownState`。只有開著而且 `place.state === "queued"` 才算，不然 `view` 傳 `undefined`。圖示與狀態字都從 `shownState` 的結果取。`DetailPage` 的兩個 `Top` 呼叫都要傳。

任務頁的「目前」區（`BlockedNow`）已經對等待中寫「等待中」，不改，只補測試鎖住。`Now.tsx` 只有決定頁用，決定頁碰不到等待中，不改（見第 11 節）。

### 6.4 手機版清單 — Summary Only

`MobileLine` 對全部 `tasks` 算一次 `classifyQueued`，傳 `kinds` 給 `StationList`，再傳給每一個 `TaskLink`。`StationList` 只拿到一框的任務，自己算不出擋住者，所以要從外面給。`kinds` 沒給就全部照 `place.state`。電腦版沒有用到 `StationList`。

## 7. Data Models

沒有新資料。`Card` 多一個欄位 `queuedFree: number`，其他卡填 0。

## 8. System Flows

沒有新請求。第四張卡跟著首頁既有的輪詢重算，`classifyQueued` 本來就每次算一次，只是現在多讀它的 `free` 與 `waiting`，成本不變。任務頁與手機版清單每次畫多算一次 `waitingOn`（一筆）或一次 `classifyQueued`（全部），都用記憶體裡已載入的清單與關係，不讀檔、不打 API。這一塊沒有新增輪詢或計時器。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `shownState` 單元 | 表中四種條件各一 |
| `computeCards` | 合計等於 free 加 waiting；pending 時 `count` 是 free；unknown 不進合計；下段只有 free |
| `StatusCard` | 那一行三種寫法；M 是 0 寫「等待中 0」；K 是 0 不寫；只有等待中時「沒有待派工的任務」；兩邊都 0 時變淡且寫「沒有任務」 |
| 任務頁 | 等待中的任務標題列與摘要寫「等待中」；關係讀不到時寫「待派工」；非排隊的任務不變 |
| 手機版清單 | 等待中的一筆圖示是等待中；沒給 `kinds` 時照舊 |
| 說明文件 | 既有的 `CONTEXT.md` 覆蓋測試維持綠 |

預覽用 `src/server/source/seed.ts` 的初始資料，其中已有帶 `blocked_by` 的任務，驗證站錄得到等待中。

## 10. Integration & Migration Notes

三塊沒有先後。`CONTEXT.md` 與 #1256 都改「待派工卡」那一節，後合併的跟著改。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| Requirement 3 第 3 條的「目前」 | 任務頁的「目前」是 `BlockedNow`，已經寫等待中。`Now.tsx` 的那一句只在決定頁出現，決定頁不改。所以這一條在實作上只剩摘要的「所在」要改，「目前」補測試鎖住 |
| `count` 在 pending 時只算 free | pending 時 free 通常是 0，大數字會是 0 但不變淡。照 requirements 第 5、7 條 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案。它改 `TaskLink` 的 `href`，這一筆改 `TaskLink` 的狀態圖示與 `StationList` 多收的 `kinds` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 至 R1.7 | 6.2 第四張卡 |
| R2.1、R2.2 | 6.2 的 `items` |
| R2.3、R2.4 | 6.2 空狀態 |
| R3.1、R3.3 | 6.1 shownState，6.3 |
| R3.2 | 6.1 shownState，6.4 |
| R3.4、R3.5 | 6.1 的條件表 |
| R4.1、R4.2 | 第 3 節 Boundary 三，`CONTEXT.md` |
