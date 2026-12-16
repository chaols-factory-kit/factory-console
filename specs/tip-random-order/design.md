# 技術設計 — tip-random-order

## 1. Overview

讀取畫面的關鍵詞說明（`Tip`）現在照詞表順序輪流顯示。這一筆讓它在畫面出現時抽一次隨機順序，之後沿用。預覽要能固定順序：網址帶 `seed-tip-order=fixed`，由 server 判斷是不是預覽，再告訴前端。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 每次載入順序隨機。預覽可固定成 `CONTEXT.md` 順序。固定的辦法登記進合約宣告 |
| Non-Goals | 換詞間隔、暫停行為、詞的來源、提示框外觀、閘門提示（見 requirements 的「不包含」） |

## 3. Boundary Commitments

只有一塊：

| Boundary | 內容 |
|---|---|
| 關鍵詞順序 | server 在預覽模式回報「固定順序」。前端把參數帶給 server，並在 `Tip` 抽一次隨機順序。合約宣告登記預覽情境 |

不拆兩塊：登記預覽情境要跟著辦法一起（腳手架 4.5），而這一塊沒有畫面變動，一筆子任務做得完。

## 4. Architecture

```mermaid
flowchart LR
  URL[網址 seed-tip-order] --> UG[useGlossary]
  UG --> API[/api/glossary]
  API --> SRC{seed 模式?}
  SRC -->|是且值是 fixed| FIX[回應帶 tip_order fixed]
  SRC -->|否| PLAIN[回應不帶]
  FIX --> TIP[Tip]
  PLAIN --> TIP
  TIP --> ORD[抽一次順序，沿用]
```

| 決定 | 理由 |
|---|---|
| 「是不是預覽」由 server 判斷 | 讀取畫面出現時前端還沒有 `info.source`（`ready` 是 null）。server 本來就用 `source === "seed"` 讀 `seed-*` 參數（`read.ts` 既有做法）。非預覽時 server 不回 `tip_order`，Requirement 2 第 3 條就在架構層成立 |
| 隨機放前端 `Tip` | 順序只影響這個元件，不需要 server 知道 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/model.ts` | `GlossaryResponse` 的 ok 那一支多一個選填欄位 `tip_order?: "fixed"` |
| `src/server/routes/read.ts` | `/api/glossary`：`source === "seed"` 且查詢參數 `seed-tip-order` 等於 `fixed` 時，回應加 `tip_order: "fixed"` |
| `src/web/detail/useGlossary.ts` | 網址有 `seed-tip-order` 就原樣帶給 `/api/glossary`；狀態的 ok 那一支多帶 `tipOrder` |
| `src/web/load/Tip.tsx` | 新增排序函式與一次性抽取；`Tip` 多一個選填的 `rng` 屬性供測試 |
| `src/web/load/Tip.test.tsx` | 新增順序測試 |
| `src/server/routes/read.test.ts` | 新增 `/api/glossary` 的測試（檔案已有就加，沒有就新增） |
| `.factory/contract.json` | `preview.scenarios` 加一列 |

## 6. Components & Interfaces

### 6.1 `/api/glossary`（Full Block）

| | |
|---|---|
| 輸入 | 查詢參數 `seed-tip-order`，任意字串 |
| 輸出 | `{ status: "ok", entries, missing, tip_order?: "fixed" }` |
| 規則 | 只有 `source === "seed"` 且值恰好是 `fixed` 才帶 `tip_order`。其他值、非預覽、`unreadable` 一律不帶 |
| 邊界 | 參數不改 `entries` 的內容與順序，其他使用詞表的畫面不受影響 |

### 6.2 `useGlossary`（Summary Only）

fetch 時把目前網址的 `seed-tip-order` 原樣轉給 server，不在前端判斷值。

### 6.3 `Tip` 的順序（Full Block）

畫面上的欄位來源：

| 欄位 | 來源 |
|---|---|
| 詞（`term`）與說明（`definition`） | 既有：`mergePairs` 的輸出 |
| 圓點的筆數與亮的那一點 | 既有：`entries.length` 與 `i % count` |
| 是否固定順序 | 新增：`useGlossary` 的 `tipOrder`，來自 `GlossaryResponse.tip_order` |

| | |
|---|---|
| 新函式 `shuffled(items, rng)` | Fisher–Yates，回傳新陣列，不改輸入。`rng` 預設 `Math.random` |
| 何時抽 | `Tip` 掛載後第一次詞表是 `ok` 時抽一次，存在 ref 或 `useMemo`，鍵是詞的內容（所有詞與說明串起來）。**內容沒變就沿用**（Requirement 1 第 3、4 條）。換詞（`tick`）不碰它 |
| 固定 | `tipOrder === "fixed"` 時不抽，用 `mergePairs` 的原順序 |
| 少於兩個詞 | 不抽，行為同現在（Requirement 1 第 6 條） |
| 每個詞一次 | 取 `i % count` 走排列，所以走完一圈才重複（第 2、5 條） |

內容真的變了（`CONTEXT.md` 在同一次載入內被改，而詞表重讀）時重抽。目前 `useGlossary` 只讀一次，所以實際上不會發生；規則寫在這裡免得以後接上重讀時漏掉。

### 6.4 合約宣告（Summary Only）

`preview.scenarios` 加一列：名稱「關鍵詞說明：順序固定」，how 寫 seed 模式、網址加 `?seed-tip-order=fixed`、讀取畫面的詞照 `CONTEXT.md` 順序，from 寫 `specs/tip-random-order/`。

## 7. Data Models

只多一個選填欄位 `tip_order?: "fixed"`。舊的回應沒有它，讀的一側當成沒有。

## 8. System Flows

1. 瀏覽器開控制台，讀取畫面出現，`Tip` 掛載，`useGlossary` 讀一次 `/api/glossary`（預覽可帶 `seed-tip-order`）。
2. server 回詞表，預覽且值是 `fixed` 才帶 `tip_order`。
3. 前端依 `tip_order` 決定固定或抽一次隨機順序，之後每 6 秒前進一格。

**會被反覆叫的東西：**

| | 多久一次 | 一次多少事 |
|---|---|---|
| `/api/glossary` | 讀取畫面出現時一次（沒有輪詢，這一筆不新增請求） | 讀兩份檔並解析 |
| 抽順序 | 讀取畫面出現時一次 | 對約幾十個詞洗牌 |
| 換詞計時器 | 每 6 秒一次（既有） | 一次 `dispatch` |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 隨機順序 | 注入固定的 `rng`，檢查排列與預期一致；用兩個不同的 `rng` 得到不同的第一個詞 |
| 每個詞一次 | 走滿一圈，詞集合等於輸入，各一次 |
| 不重抽 | 換詞多次、元件重繪，順序不變；詞表內容沒變重讀，目前顯示的詞不變 |
| 少於兩個詞 | 零個不顯示，一個不換 |
| 固定 | `tipOrder` 是 `fixed` 時順序等於 `CONTEXT.md` 的順序，`rng` 不被呼叫 |
| server | seed 模式帶 `fixed` 有 `tip_order`；帶別的值沒有；github 模式帶 `fixed` 也沒有；`unreadable` 沒有 |
| 合約宣告 | 既有的合約測試（`src/web/poll/contract.test.ts` 同類）檢查那一列存在，網址參數寫在 how 裡 |
| 請求預算 | 一次載入內 `/api/glossary` 只被叫一次（換詞幾輪之後數 fetch 次數，上限 1） |

## 10. Integration & Migration Notes

沒有遷移。欄位選填，新舊前後端混搭都能跑：舊 server 不回 `tip_order`，前端就隨機。

## 11. Open Questions / Risks

| | |
|---|---|
| 驗證站要記得用 `?seed-tip-order=fixed` | 登記在合約宣告，驗證站讀得到。沒帶就會兩次截圖不同，那是預期的 |
| 兩份順序（固定與隨機）的圓點與亮點 | 圓點只看位置，不受影響 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| 1.1、1.2、1.5 | 6.3 |
| 1.3、1.4 | 6.3（內容鍵與不重抽） |
| 1.6 | 6.3（少於兩個詞） |
| 2.1、2.2、2.3 | 6.1、6.2、6.3 |
| 2.4 | 6.4 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json` 的 `preview.scenarios`）。各加各的一列 | 不用等 |
