# 設計文件 — mobile-usage

## 1. Overview

手機「更多」頁在「電腦版」與「版本」之間多一個「即時用量」區。資料、模型、讀取介面全部沿用電腦版選單：`useUsage`、`usageMenuModel`、`GET /api/usage`、`UsageMenuContext`。只新增手機的畫法，以及「手機停在更多頁就讀」的開關。不動伺服器，不動電腦版。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機「更多」頁的即時用量區（六行、狀態、重置時間小字） | 手機完整用量頁（廠主答「可以。」拿掉） |
| 停在「更多」頁才讀，每 10 秒 | 新的伺服器介面 |
| 讓模型多帶重置時間與資料截至時間，給小字用 | 改電腦版選單的內容與節奏 |
| | 底部分頁列加格 |

## 3. Boundary Commitments

| # | Boundary | 做完的單位 |
|---|---|---|
| 1 | 手機用量區 | `usageMenuModel` 多帶 `reset`、`asOf`；新增 `MobileUsageSection`；`MobileMore` 放進去；樣式；`App.tsx` 在手機停在 `m-more` 時開讀取 |

只有一塊。理由：改動小，模型欄位、畫法、開關三者缺一個畫面就錄不到東西，拆開的話前兩塊合併後驗證站沒有畫面可錄（5.3 第三關）。

## 4. Architecture

```mermaid
flowchart LR
  S[伺服器 /api/usage] --> H[useUsage]
  A[App.tsx 開關] --> H
  H --> C[UsageMenuContext]
  C --> M[TopBar 選單]
  C --> MM[MobileMore 用量區]
  MD[usageMenuModel] --> M
  MD --> MM
```

| 箭頭 | 說明 |
|---|---|
| `App.tsx` 持有唯一一份 `useUsage` | 電腦選單與手機「更多」共用，不會各打一次。手機沒有 TopBar 選單，所以兩邊不會同時開 |
| 開關 = `menuOpen \|\| (isMobile && rawRoute.page === "m-more")` | 對到 R4 第 1、2、3、4 條：`useUsage` 的 `open` 變 `true` 立刻讀，變 `false` 就 abort 並停計時器 |
| `MobileMore` 從 `useUsageMenuContext()` 拿 `state` | 對到 R4 第 5 條：同一個 context、同一個間隔、同一個介面 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/nav/usageMenuModel.ts` | 改：`MeterRow` 加選填 `reset`、`asOf`（只在 REST、GraphQL 帶） | 1 |
| `src/web/mobile/MobileUsageSection.tsx` | 新增 | 1 |
| `src/web/mobile/MobileMore.tsx` | 改：在電腦版與版本之間放用量區 | 1 |
| `src/web/mobile/mobile.css` | 改：用量區樣式，每行高度不低於 44px | 1 |
| `src/web/App.tsx` | 改：`useUsage` 的 `open` 加上手機停在 `m-more` | 1 |
| `src/web/nav/usageMenuModel.test.ts`、`src/web/mobile/MobileUsageSection.test.tsx`、`src/web/mobile/MobileShell.test.tsx` | 新增或改 | 1 |

## 6. Components & Interfaces

### 6.1 `usageMenuModel` 多帶兩個欄位 — Full Block

`MeterRow` 加：

| 欄位 | 型別 | 意思 |
|---|---|---|
| `reset` | `string` 選填 | `hhmm(line.reset_at)`，只有 REST、GraphQL 讀得到時帶 |
| `asOf` | `string` 選填 | `hhmm(line.as_of)`，只有 GraphQL 且 `line.stale` 時帶 |

| 邊界 | 行為 |
|---|---|
| `failed`、`沒有資料` | 兩個欄位都不帶 |
| 電腦版 `Meter` | 不讀這兩個欄位，畫面不變（R5 第 1 條）。既有 `tip` 不動 |

沒有改名、沒有改型別，既有測試不用動。

### 6.2 `MobileUsageSection` — Full Block

props：`{ state: UsageState }`。內部呼叫 `usageMenuModel(state.usage, state.stale)`。

| 畫面欄位 | 從哪來 |
|---|---|
| 區標題「即時用量」 | 寫死的字 |
| 標題旁狀態 | `model.status.text`；`model.kind === "none"` 時用 `model.text`（R3 第 2、3 條）。狀態 class 沿用 `usage-status-<kind>` |
| 前五行名稱、右邊字 | `MeterRow.name`、`MeterRow.text`；`failed` 時就是 `讀取失敗`（R3 第 1 條） |
| 進度條 | `MeterRow.pct`；`null` 不畫（R2 第 9 條與 R3 第 3 條）。沿用 Mantine `Progress`，顏色對照沿用電腦版的 `Tone` 到顏色表（R2 第 6、7、8 條） |
| 「過舊」文字 | `MeterRow.note`（既有） |
| REST、GraphQL 的重置時間小字 | `MeterRow.reset`（6.1，新增）。文字寫 `重置 <時間>` |
| GraphQL 過舊的截至時間小字 | `MeterRow.asOf`（6.1，新增）。文字寫 `資料截至 <時間>` |
| Claude 今日一行 | `model.claude.text`；沒有進度條 |
| Claude 兩句說明小字 | 固定 `依 API 定價換算，非帳單`、`token 含重讀`（R2 第 5 條）。與 `claudeRow` 的 `tip` 同一句，寫死在這個元件 |
| 數字等寬、時間絕對 | 用 `font-variant-numeric: tabular-nums`；時間用 `hhmm`（R2 第 10 條） |

| 邊界 | 行為 |
|---|---|
| `state.usage === null` 且 `stale` 為 `false` | 標題旁 `讀取中`，不畫任何行 |
| `state.usage === null` 且 `stale` 為 `true` | 標題旁 `讀取失敗`，不畫任何行 |
| `stale` 為 `true` 而 `usage` 有值 | 標題旁 `讀取失敗`，數字保留上一次的 |
| 不顯示更新時間 | 元件不讀任何更新時間（R1 第 5 條） |
| 按鈕 | 不放任何按鈕（R5 第 3 條） |
| 提示（`title`、Tooltip） | 手機不放，完整數字也不放（「資訊不要太多」） |

### 6.3 `MobileMore` — Summary Only

在「電腦版」那一列之後、「版本」那一列之前放 `<MobileUsageSection state={useUsageMenuContext().state} />`。其餘各列的內容與順序不動（R5 第 2 條）。

### 6.4 `App.tsx` 開關 — Full Block

現在：`const menuUsage = useUsage(menuOpen);`。

改成：`useUsage(menuOpen || (isMobile && rawRoute.page === "m-more"))`。`isMobile`、`rawRoute` 在同一個函式裡已經有，不新增 hook。

| 情況 | 結果 |
|---|---|
| 手機進入 `m-more` | `open` 變 `true`，立刻讀一次，之後每 10 秒（R4 第 1、3 條） |
| 手機離開 `m-more` | `open` 變 `false`，effect cleanup 取消還沒回來的讀取並停計時器（R4 第 2、4 條） |
| 寬度 ≥ 640 | `isMobile` 為 `false`，結果等於原本的 `menuOpen`（R5 第 1 條） |
| 手機停在別頁，`menuOpen` 一直是 `false` | 不讀 |

### 6.5 設計規範

依 `.factory/contract.json` 的 `design.system`：變動數字等寬、時間絕對時間、顏色之外一律有字、長字不撐破版面（單行省略）。畫面對照 `ui/mobile-usage.html`。

## 7. Data Models

不新增資料。`MeterRow` 加兩個選填字串（6.1）。控制台不存狀態。

## 8. System Flows

| 流程 | 說明 |
|---|---|
| 進入手機「更多」 | `App.tsx` 算出 `open = true`，`useUsage` 立刻讀 `/api/usage`，之後每 10 秒 |
| 離開 | cleanup：abort、清計時器 |
| 讀失敗 | `useUsage` 保留上一次的 `usage`，`stale = true`，標題旁換 `讀取失敗` |

**成本（4.6）：**

| 被叫的東西 | 多久一次 | 一次做多少 |
|---|---|---|
| `/api/usage` | 手機停在「更多」每 10 秒一次，其他頁 0 | 與電腦版選單開著時同一次呼叫，沒有新增 |
| `usageMenuModel` | 每次 `state` 變，約每 10 秒 | 純函式，十來個欄位的運算 |

沒有新增計時器，沒有新增伺服器介面。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `usageMenuModel`：REST、GraphQL 帶 `reset`；GraphQL 過舊帶 `asOf`；`failed`、`沒有資料` 不帶；既有案例不變 |
| 元件 | `MobileUsageSection`：六行依序；進度條只在前五行且 `pct` 非 `null` 時畫；Claude 沒有條；用超過 4500 黃、用完紅、過舊警告色且寫 `過舊`；單行 `讀取失敗` 其他行照常；整份失敗標題旁 `讀取失敗` 且數字保留；從沒讀到 `讀取中`／`讀取失敗` 且沒有條；`parallel` 非正整數工人行沒有條；沒有任何 `button`；沒有更新時間 |
| 元件 | `MobileMore`：用量區在電腦版與版本之間；其餘各列內容與順序不變 |
| 請求預算 | 手機停在 `m-more` 60 秒內讀 `/api/usage` 不超過 7 次；切到別的手機頁後 60 秒內 0 次；離開時還沒回來的讀取被 abort；進入時立刻讀一次。放在 `src/web/mobile/` 底下，跑在 `commands.test`（4.6） |
| 電腦版不動 | 既有的 `UsageMenuSection.test.tsx`、`useUsage.test.tsx` 全部照舊通過；寬度 ≥ 640 時不因為路由是 `m-more` 讀用量 |

## 10. Integration & Migration Notes

單塊，沒有順序。合併後直接上線，沒有 migration。預覽是 seed 模式，`/api/usage` 的 seed 回應已有各種情境（`MobileShell.test.tsx` 既有），不需要新的預覽情境，所以不改 `contract.json`。

## 11. Open Questions / Risks

| # | 事 | 怎麼處理 |
|---|---|---|
| 1 | 任務寫「剩多少」，廠主 2026-12-11 定的是「已使用」 | requirements 已兩邊都照，並請廠主看。要改寫剩餘就退回 requirements |
| 2 | 入口放「更多」是照建議走 | 猜錯了只改位置 |
| 3 | 手機 `m-more` 的開關靠路由名 | 路由改名時這一條要跟著改；測試 9 節請求預算會紅，抓得到 |

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，這一節補上：這一塊改的是 `usageMenuModel.ts`、`MobileMore.tsx`、`mobile.css`、`App.tsx`。加的都是新欄位或新元件，不是同一個東西，寫「不用等」。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1 第 1、2 條 | 6.2、6.3 |
| R1 第 3 條 | 6.2（狀態） |
| R1 第 4 條 | 6.3（不加分頁列、不加頁） |
| R1 第 5 條 | 6.2（不讀更新時間） |
| R2 第 1、2、3 條 | 6.2、既有 `usageMenuModel` |
| R2 第 4 條 | 6.1 `reset`、6.2 |
| R2 第 5 條 | 6.2 |
| R2 第 6、7、8 條 | 6.2（`tone`）、6.1 `asOf` |
| R2 第 9 條 | 6.2（`pct` 為 `null`） |
| R2 第 10 條 | 6.2、6.5 |
| R3 全 | 6.2 邊界表 |
| R4 第 1–4 條 | 6.4 |
| R4 第 5 條 | 4 節、6.3 |
| R5 第 1 條 | 6.1、6.4 |
| R5 第 2 條 | 6.3 |
| R5 第 3 條 | 6.2 |

塊對條：只有一塊，6.1–6.4 都對得到條。
