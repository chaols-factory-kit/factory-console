# 設計文件 — mobile-task-go-decide

## 1. Overview

手機任務頁頂端（`MobileTaskHead`）在狀態那一行之下多一個「去決定」連結。連結的目的地用手機待決定頁卡片已經在用的 `resolve(task, specs)`，兩處同一個挑法、同一個網址。畫面方案：`ui/go-decide.html`。

**不新增路由、不新增請求、不新增輪詢與計時器、不新增會改 GitHub 狀態的按鈕。** 它是 `<a>`。

#2167 已關閉（派工查過），待裁決的回答畫面 `#/m/answer/<編號>` 已經在，`resolve` 對待裁決已經回那個網址。所以這一筆不用等任何東西。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 第一屏有「去決定」，不論選著哪一站 | 決定畫面本身 |
| 回答提問、規格核准、審查、驗證、待裁決五種連到對的畫面 | 電腦版任務頁 |
| 沒有決定可做、已關閉的任務不顯示 | 拿掉站內原有的連結 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 去決定按鈕 | `MobileTaskHead` 多一個連結；`MobileTask` 把 `specs` 傳進去；樣式 | R1.1–R1.7、R2.1–R2.4 |

只有一塊，一筆子任務。

## 4. Architecture

```mermaid
flowchart TB
  MT[MobileTask] --> Head[MobileTaskHead]
  Head --> Go[去決定連結]
  Go --> Res[resolve 既有]
  Home[MobileHome 卡片] --> Res
```

| 元素 | 說明 |
|---|---|
| MobileTaskHead（改） | 狀態那一行之下畫連結 |
| resolve、kindText（既有，`MobileHome.tsx`） | 挑哪一條、連到哪、小字寫什麼。待決定頁卡片也用它，所以挑法一致（R1.4） |
| 憑證 | 沒有新增。沒有新路由 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/mobile/MobileTaskHead.tsx` | 改。多一個 `specs` prop，畫連結 | A |
| `src/web/mobile/MobileTask.tsx` | 改。`MobileTaskHead` 多傳 `specs` | A |
| `src/web/mobile/mobile.css` | 改。連結樣式 | A |
| `src/web/mobile/MobileTaskHead.test.tsx` | 改。加測試 | A |
| `src/web/mobile/MobileTask.test.tsx` | 改。加測試 | A |

`.factory/contract.json` 不改：沒有新的預覽情境。

## 6. Components & Interfaces

### A. 去決定按鈕 — Full Block（碰多種決定畫面、碰條件判斷）

`MobileTaskHead` 的 props 多一個 `specs: SpecRef[]`。

**顯示條件：** `task.state !== "closed"` 且 `task.line.waiting.length > 0`，兩個都成立才畫（R1.5、R2.4）。`waitingCards`（`MobileHome.tsx`）用的就是 `line.waiting.length > 0`，同一個條件，所以待決定頁有卡片的任務這裡一定有按鈕。

**連到哪：** `const r = resolve(task, specs)`。

| `r.kind` | 按鈕 |
|---|---|
| `spec-gate`、`triage-question`、`review-gate`、`verify-gate` | `<a href={r.href}>`，主字「去決定」，小字 `kindText(r)` |
| `other`（例如規格關卡找不到規格） | **不畫連結**，沒有地方可去。狀態那一行照舊顯示等什麼 |

待裁決走 `triage-question`（`decide: true`），href 是 `#/m/answer/<編號>`（R1.3）。

| 欄位 | 從哪來 |
|---|---|
| 連結網址 | `resolve(task, specs).href`（既有） |
| 小字 | `kindText(r)`（既有） |
| 顯示與否 | `task.state`、`task.line.waiting`（既有 `Task` 欄位） |
| `specs` | `MobileTask` 已經收到，只是沒往下傳 |

**位置：** `m-task-head-line` 之下、快取提醒之上，所以在第一屏，而且不論 `selected` 是哪一站都在，因為它在頂端，不在步驟內容裡（R1.6）。

**外觀：** 整條寬度，`min-height: 44px`，既有紫色主按鈕的樣式（R1.7），小字用既有的次要字色。是 `<a>`，不是 `button`，不送出任何東西（R2.2）。

**原有連結不動：** 步驟內容底下的連結（`MobileStepper.tsx` 的 `StepContent`）一個字都不改（R2.1）。

邊界：

| 情況 | 行為 |
|---|---|
| 同時有好幾條在等 | `resolve` 挑一條，只一個按鈕（R1.4） |
| 審查關卡的任務沒有等待項目 | `resolve` 已用既有說明字，不另處理 |
| 很長的標題 | 按鈕不含標題，不受影響；小字折行 |
| 寬度大於等於 640 | 手機任務頁本來就不畫，不動（R2.3） |

## 7. Data Models

沒有新資料與新型別。`MobileTaskHead` 多一個 prop。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant H as MobileTaskHead
  participant R as resolve
  U->>H: 打開 #/m/task/n
  H->>R: resolve(task, specs)
  R-->>H: kind 與 href
  H-->>U: 去決定
  U->>H: 按
  H-->>U: 瀏覽器換成 href 的決定畫面
```

被反覆叫的東西（4.6）：

| 多久一次 | 一次多少 |
|---|---|
| 只在 `task` 或 `specs` 變時重畫，不自己打請求，不輪詢，不開計時器 | 對一筆任務的記憶體資料做一次 `resolve`（掃 `waiting_items`、找一次規格） |

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 五種決定各連到對的畫面 | 元件測試：審查、驗證、規格、分辨站提問、待裁決各一筆，`href` 是 `#/m/review/<n>`、`#/m/verify/<n>`、`#/m/spec/<名稱>`、`#/m/answer/<n>`、`#/m/answer/<n>`，字是「去決定」 |
| 跟待決定頁同一個挑法 | 元件測試：同一筆任務，頂端按鈕的 `href` 等於 `MobileHome` 該張卡片的 `href`；同時有好幾條在等也只有一個按鈕 |
| 沒有決定 | 元件測試：`line.waiting` 為空、已關閉、`resolve` 回 `other` 各一筆，頁內沒有「去決定」 |
| 不論選著哪一站 | 元件測試：按步驟列換到另一站，按鈕還在、`href` 不變 |
| 原有連結 | 元件測試：等你決定那一站展開時，站內原有連結還在 |
| 唯讀 | 元件測試：按鈕是 `<a>`，不是 `button`；點它之後 `fetch` 0 次 |
| 請求預算 | 測試：進頁與推進偽造計時器 60 秒，這一塊造成的 `fetch` 為 0 次。上限寫死，超過就紅，跑在 `commands.test` |
| 看得到的畫面 | 驗證站證據：視窗 390×844，審查、規格、提問、待裁決各一張；沒有在等；很長的標題；選著別的站。量按鈕高度不低於 44 像素 |
| 桌面不動 | 現有桌面測試全數照舊通過 |

## 10. Integration & Migration Notes

一塊，一個 PR。合併後立即生效，沒有資料遷移。預覽的初始資料已有等你決定的任務，不新增初始資料。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | `resolve` 回 `other` 時（例如規格關卡找不到規格）沒有地方可連 | 不畫按鈕，狀態那一行照舊寫等什麼 | 廠主看到在等卻沒有按鈕。要的話另開一筆決定連到哪 |
| 2 | 待決定頁有卡片與頂端有按鈕的條件靠同一個 `line.waiting.length > 0` | 測試守兩邊 `href` 相同 | 兩邊條件日後分家會對不上 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2175 | 不是，只是改同一個檔案 `mobile.css`。它加決定模式與確認的樣式，這一筆加去決定連結的樣式 | 不用等 |
| #2176 | 不是，只是改同一個檔案 `mobile.css`。它加讀 diff 的樣式 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 第一屏顯示 | A |
| R1.2 進入五種決定畫面 | A |
| R1.3 待裁決 | A |
| R1.4 同一個挑法 | A |
| R1.5 沒有決定不顯示 | A |
| R1.6 不論選著哪一站 | A |
| R1.7 高度 44 像素 | A |
| R2.1 保留原有連結 | A（不動） |
| R2.2 只是連結 | A |
| R2.3 寬度大於等於 640 | A（不動） |
| R2.4 已關閉不顯示 | A |

驗收條件都對得到塊，塊也都對得到驗收條件。
