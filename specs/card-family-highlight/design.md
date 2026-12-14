# 技術設計 — card-family-highlight

## 1. Overview

產線圖的任務卡片右上角加一個 icon。點下去，前端用已經有的 `Relations` 算出家族，家族以外的卡片變淡，家族的卡片帶「父」「子」「兄」標記。算法是一個純函式；標出哪一家是 `PipelineMap` 的一份 React state，不存、不送、不寫。不新增 API、請求、`localStorage`。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 有關係的卡片有 icon，點了標出家族 | 手機版、狀態卡、待決定列表、已完成頁（見 requirements 範圍不包含） |
| 不碰底色、框線、色條 | 擋住、被擋住、被提到的關係 |
| 初始資料補各種家族 | 記住標出的是哪一家 |
| `CONTEXT.md` 補「家族」詞條 | 新請求、新路由、讀 `Task.body` |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 獨立完成的證明 |
|---|---|---|---|
| 1 | 家族算法 | `src/shared/family.ts`：給一筆任務編號、任務清單、查 `Relations` 的函式，回傳家族成員與各自的標記。純函式 | 單元測試，不需要畫面 |
| 2 | 初始資料與名詞 | `seed/issues.json` 補家族的各種情況；`CONTEXT.md` 補詞條 | `npm run seed:verify` 過；沒有畫面 |
| 3 | 畫面 | `MapCard` 的 icon 與標記、`PipelineMap` 的選取狀態與取消、`styles.css` 的變淡與標記樣式 | 預覽裡點得到；等第 1、2 塊 |

順序：1、2 互不相等，可並行；3 等 1 與 2。畫面那一塊要錄的初始資料由第 2 塊先放（`fac-spec` 5.3 第三關）。

## 4. Architecture

```mermaid
flowchart LR
  R[Relations 與任務清單] --> F[familyOf 純函式]
  S[PipelineMap 的選取狀態] --> F
  F --> M[每張卡片的標記與變淡]
  M --> C[MapCard]
  C -->|點 icon| S
  D[document 點擊] -->|不是 icon| S
```

| 元件 | 說明 |
|---|---|
| `familyOf` | 輸入點的編號，輸出 `Map<編號, "父"｜"子"｜"兄">`。沒有關係回 `null` |
| `PipelineMap` | 持有 `pickedFamily: number | null`；每次重畫用 `familyOf` 重算 |
| `MapCard` | 收 `familyMark`、`dimmed`、`hasFamily`、`pressed`、`onFamily`，只負責畫 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/family.ts` | 新增 | 1 |
| `src/shared/family.test.ts` | 新增 | 1 |
| `seed/issues.json` | 補任務 | 2 |
| `CONTEXT.md` | 補詞條 | 2 |
| `src/web/map/MapCard.tsx` | 改：icon、標記、變淡 class | 3 |
| `src/web/map/PipelineMap.tsx` | 改：選取狀態、取消、傳 props | 3 |
| `src/web/styles.css` | 改：`.fam-*` 樣式 | 3 |
| `src/web/map/MapCard.test.tsx` | 改：icon 與標記 | 3 |
| `src/web/map/familyHighlight.test.tsx` | 新增 | 3 |

## 6. Components & Interfaces

### 6.1 家族算法（Full Block）

```
type FamilyMark = "parent" | "child" | "sibling";
familyOf(
  picked: number,
  tasks: readonly Task[],
  relationOf: (n: number) => Relations | undefined,
): Map<number, FamilyMark> | null
```

| 規則 | 說明 |
|---|---|
| 只讀 `Relations` 的 `status`、`parent`、`children` | 不讀 `Task.body`（Requirement 5 第 4 條） |
| `picked` 的 `Relations` 不是 `ok`，或沒有 parent 也沒有 children | 回 `null`：不畫 icon、不標出 |
| 父 | `picked` 的 `parent` |
| 子 | `picked` 的 `children`，加上清單裡 `parent === picked` 的任務。只往下一層 |
| 兄 | 清單裡 `parent` 等於 `picked` 的 `parent` 的任務（不含自己），加上父任務的 `children`（父任務的關係讀得到時）。兄弟不靠父任務自己的 `Relations`：父任務已關閉、關係還沒讀到時照樣推得出 |
| 一個編號有兩種身分 | 以「父」「子」「兄」的順序取第一個 |
| 自己 | 不在結果裡（點的那張不帶標記，Requirement 2 第 4 條） |
| 結果包含不在圖上的編號 | 是。畫的時候只有圖上的卡片找得到它，圖上沒有的就沒有畫，不提示（Requirement 2 第 6 條） |

`hasFamily(task)` 用同一個函式判斷：`familyOf(task.number, …) !== null`。icon 的有無與標出的內容因此不會對不上。

### 6.2 卡片 icon 與標記（Full Block：碰畫面與互動）

畫的每一個欄位與來源：

| 欄位 | 來源 |
|---|---|
| icon 有沒有 | `familyOf(task.number, …) !== null`，`PipelineMap` 算好以 `hasFamily` 傳入 |
| icon 名稱「標出 #N 的家族」 | 既有的 `Task.number` |
| `aria-pressed` | `PipelineMap` 的 `pickedFamily === task.number` |
| 標記「父」「子」「兄」 | 被標出的那一家的 `familyOf` 結果，以 `familyMark` 傳入。**新增** prop |
| 標記的完整讀法 | 固定文字：主任務、子任務、同一個主任務的其他子任務，放 `aria-label` |
| 變淡 | `dimmed`：有標出、且這張不在家族裡、也不是點的那張。**新增** prop |
| icon 圖示 | `src/web/icons/` 既有的圖示集；沒有合適的就新增一個，列在第 5 節的 `MapCard.tsx` 同一塊裡由實作站決定 |

| 規則 | 做法 |
|---|---|
| 按鈕不能放在連結裡 | 有 icon 的卡片用「外層 `div.map-card` ＋ 內層 `a.mc-main` ＋ 兄弟位置的 `button.fam-btn`」，與等待中的卡片同一種結構（已有）。沒有 icon 的卡片維持原來的 `<a>` |
| icon 位置 | `.fam-btn` 絕對定位在卡片右上角；`.mc-head` 右側留空間，等待時間不被擠掉（Requirement 1 第 5 條） |
| 點 icon 不連到詳細頁 | 它是兄弟的 `button`，不在 `a` 裡，點它不會導航 |
| 變淡 | `.fam-dim { opacity: … }`。不設 `background`、`border`、`box-shadow`、`border-left`，也不覆寫 `.flash` 的 `--flash-bg` 與 `--flash-ring`（Requirement 2 第 3 條、Requirement 1 第 6 條） |
| 變淡仍是連結 | 不設 `pointer-events: none` |
| 按下狀態 | `aria-pressed`；外框用 `outline`，不用 `border`。`outline` 與閃爍的 `--flash-ring` 外框可能疊在一起，疊的時候閃爍在外、按下的 outline 往內偏移（`outline-offset` 負值） |
| 標記 | `span.fam-mark` 放在 `Code.mc-no` 後面、`OfParent` 前面；窄時 `of #N` 先藏（沿用 `.of-parent` 的既有收合規則） |

### 6.3 選取狀態與取消（Full Block）

| 項目 | 說明 |
|---|---|
| 狀態 | `PipelineMap` 內的 `useState<number | null>`。不放 context、不放 URL、不放 `localStorage` |
| 點 icon | 與目前相同 → 設 `null`；否則設成這一筆 |
| 取消 | 有標出時掛一個 `document` 的 `click` 監聽；`event.target` 不在任何 `.fam-btn` 裡就設 `null`。沒標出時不掛。卸載時拆掉 |
| 離開首頁 | `PipelineMap` 卸載，state 隨之消失（Requirement 3 第 4 條） |
| 重讀 | 每次重畫用最新的 `tasks` 與 `relations` 重算 `familyOf`。結果是 `null`（這一筆不在圖上、已關、或沒關係了）就把 state 設回 `null`（Requirement 4 第 2 條） |
| 搬框 | 卡片的標記與變淡由 `task.number` 查結果決定，不綁框，搬到別的框 `key` 不變、仍查得到（Requirement 4 第 3 條） |

### 6.4 初始資料（Summary Only）

在 `seed/issues.json` 加：一個開著的主任務，底下至少 8 個開著的子任務，分散在至少三個框；一筆子任務，主任務已關閉；一筆沒有關係的開著任務；一筆既是子任務又有自己子任務的任務。用新的任務編號，不改既有任務。`relations` 欄位用 seed 既有的格式（`parent`、`sub_issues`）。

### 6.5 名詞（Summary Only）

`CONTEXT.md`「這個產品」那一節加「家族」：一筆任務、它的主任務、主任務的其他子任務、它自己的子任務；標記「父」「子」「兄」是相對於點的那一張。「工廠運作」那一節不動。

## 7. Data Models

沒有新的資料模型，沒有新的欄位。新增的只有型別 `FamilyMark` 與兩個 `MapCard` 的 prop。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant M as MapCard
  participant P as PipelineMap
  participant F as familyOf
  U->>M: 點 icon
  M->>P: onFamily(編號)
  P->>F: 算家族
  F-->>P: 成員與標記
  P-->>M: 重畫：標記與變淡
  U->>P: 點空白處
  P-->>M: 取消，回到原樣
```

| 量 | 數字 |
|---|---|
| 多久被叫一次 | 只在重畫時，而且只有選取了才算。畫面不為它新增計時器與輪詢 |
| 一次做多少事 | 掃一次任務清單（幾十到幾百筆）並查 `Relations`，沒有網路、沒有檔案讀取 |
| 新增的請求 | 零 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `family.test.ts` | 點父、點子、點兄；子任務有自己的子任務；主任務不在清單裡；關係讀不到；一個編號兩種身分；沒關係回 `null` |
| `MapCard.test.tsx` | 有關係才有 icon；名稱與 `aria-pressed`；點 icon 不導航；標記有文字與完整讀法 |
| `familyHighlight.test.tsx` | 標出後其他卡變淡；點空白取消；再點同一個取消；點另一個換一家；重讀後被點的那筆沒關係就取消；搬框保留標記 |
| 樣式測試 | `.fam-dim`、`.fam-btn`、`.fam-mark` 的規則不含 `background`、`border`、`box-shadow`（沿用 `mapLayoutStyles.test.ts` 的做法） |
| 請求預算 | `home-request-budget` 照舊通過；新增一條：標出與取消前後請求數不變 |
| 驗證站證據 | 驗證站證據：預覽裡點主任務與點子任務各錄一段，並錄閃爍中的卡片仍看得到 icon |

## 10. Integration & Migration Notes

先合併第 1、2 塊，再合併第 3 塊。沒有資料遷移。第 2 塊動 `seed/issues.json`，可能影響數任務數量的既有測試，實作站要跑完整的 `npm test`。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 卡片結構改變 | 有 icon 的卡片從 `<a>` 改成 `div` 加 `a.mc-main`。既有測試與樣式若依賴 `a.map-card` 會紅，由第 3 塊一併改；改不動就停下來回規格站 |
| `contract.json` 的 `allowance` | Requirement 6 第 5 條：不新增。若預覽裡有新的會變動的文字，實作站停下來回報 |
| 展示版快照 | `showcase` 的快照由 seed 產，第 2 塊加了任務，快照會變。不另外處理，除非測試紅 |
| 另一份規格改同一批檔案 | 見下節 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `MapCard.tsx`、`PipelineMap.tsx`、`styles.css`。它把兩處 `href` 改用 `taskHref`、`waitingTasks` 改用 `isWaitingTask`、拿掉 `.waiting-go`；這一筆加 icon、標記、選取狀態與 `.fam-*` | 不用等。第 3 塊動 `MapCard.tsx` 的結構時，以合併當下 code 裡的 `taskHref` 為準，不要把它改回去 |
| #1264 band-sub-count | 不是，只是改同一個檔案 `PipelineMap.tsx` 與 `styles.css`。它加 `bandCount` 與 `.band-sub`；這一筆加選取狀態與 `.fam-*` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2 | 6.1 `familyOf`、6.2 icon 有沒有 |
| R1.3、R1.4 | 6.2 按鈕與結構 |
| R1.5、R1.6 | 6.2 位置與樣式規則 |
| R2.1、R2.2 | 6.1、6.2 變淡 |
| R2.3 | 6.2 樣式規則 |
| R2.4、R2.5 | 6.1 標記、6.2 標記 |
| R2.6、R2.7 | 6.1 結果包含不在圖上的編號、6.2 變淡仍是連結 |
| R2.8 | 6.2 按下狀態 |
| R3.1–R3.4 | 6.3 |
| R4.1–R4.3 | 6.3 重讀與搬框 |
| R5.1–R5.4 | 第 7、8 節（零請求）、6.1 只讀 `Relations` |
| R6.1–R6.5 | 6.4 |
| R7.1–R7.3 | 6.5 |

每一塊都對得到驗收條件，每條驗收條件都對得到塊。
