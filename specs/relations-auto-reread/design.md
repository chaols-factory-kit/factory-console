# 設計文件 — relations-auto-reread

## 1. Overview

關係（`RelationsState`）讀不到時，現在要廠主按「重試」，而且各頁各畫各的提示。這一筆做兩件事：

1. 讀不到的關係由畫面自己重讀：間隔 10 秒起、連續失敗加倍、最長 5 分鐘、額度用完暫停。已關任務讀到了就不再讀。
2. 提示列抽到全站外框：桌機的 `Shell`、手機的 `MobileBanners`，同一個元件、同一條文字，沒有按鈕。各頁自己的關係提示拿掉。

伺服器不動。`/api/relations` 的兩條路徑（輪詢那一條、`numbers=` 那一條）與硬碟快取照舊。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 重讀節奏：10 秒起、加倍、5 分鐘封頂、讀到回 10 秒 | 改 server 怎麼讀、怎麼存 |
| 額度用完暫停、恢復再讀 | 其他置頂提示列的文字（#1852） |
| 提示列放外框、拿掉「重試」 | 顯示讀取失敗的原因（照建議走，不顯示） |
| 讀取中的占位放外框 | 卡片上的「關聯讀取失敗」與占位塊 |
| 改 `CONTEXT.md` 兩句 | 手機任務頁「完整版讀不到」的重試（那是任務本文，不是關係） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 重讀節奏 | 間隔函式、輪詢跟隨與已關任務兩個 hook 自己重讀、額度暫停。拿掉 `retry` |
| 2 | 全站外框提示列 | 新的提示列元件與 context，放進 `Shell` 與 `MobileBanners`；拿掉 `RetryBar` 與各頁的關係提示 |
| 3 | 名詞表 | `CONTEXT.md` 兩句 |

順序：1 → 2 → 3。2 要用 1 輸出的新 context 形狀，所以 2 等 1。3 的文字描述 2 做完的畫面，所以 3 等 2。

## 4. Architecture

```mermaid
flowchart LR
  A[usePoll 的 lastOk 與額度] --> B[useRelationsFollowPoll]
  A --> C[useClosedRelations]
  B --> D[App 算出 relations 與 notice]
  C --> D
  D --> E[RelationsNoticeContext]
  E --> F[Shell 桌機]
  E --> G[MobileBanners 手機]
  F --> H[RelationsBar]
  G --> H
```

| 步 | 說明 |
|---|---|
| A → B、C | 兩個 hook 都收「暫停」與「基本間隔」。暫停來自額度 `state === "out"`，基本間隔來自 `poll.intervalMs` |
| B、C → D | 兩個 hook 各回報「讀不到」與「讀取中」，App 合成一個 `notice` |
| D → E | `RelationsRetryContext` 換成 `RelationsNoticeContext`，值只有 `"loading" | "failed" | null`，沒有函式 |
| E → H | `RelationsBar` 只讀 context，不認識路由 |

「這一頁用不用關係」由 App 依路由決定，算進 `notice`（不用就是 `null`）。桌機與手機同一個函式。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/relations/backoff.ts` | 新增：`rereadDelayMs(failures, baseMs)` | 1 |
| `src/web/relations/useRelations.ts` | 改：兩個 hook 自己重讀、收 `paused` 與 `baseMs`、拿掉 `retry`；回傳 `failed`、`loading` | 1 |
| `src/web/relations/RelationsRetryContext.ts` | 改名為 `RelationsNoticeContext.ts`，內容換成 notice | 2 |
| `src/web/relations/RelationsBar.tsx` | 新增：提示列 | 2 |
| `src/web/relations/routeUsesRelations.ts` | 新增：路由是否用關係 | 2 |
| `src/web/retry/RetryBar.tsx` | 刪 | 2 |
| `src/web/relations/RelationNotice.tsx` | 刪 | 2 |
| `src/web/App.tsx` | 改：接 hook 的新參數、算 notice、換 provider | 1、2 |
| `src/web/Shell.tsx` | 改：頁面內容之前放 `RelationsBar` | 2 |
| `src/web/mobile/MobileBanners.tsx` | 改：`RetryBar` 換成 `RelationsBar` | 2 |
| `src/web/Home.tsx`、`src/web/history/History.tsx`、`src/web/mobile/MobileSpec.tsx` | 改：拿掉 `RetryBar` 與自己的 provider | 2 |
| `src/web/line/LineView.tsx`、`src/web/task/InfoRail.tsx`、`src/web/task/Relations.tsx` | 改：拿掉 `RelationNotice` | 2 |
| `src/web/relations/*.test.*`、`src/web/retry/*` 的測試 | 改或刪：對應上面的改動 | 1、2 |
| `src/web/relations/requestBudget.test.tsx` | 新增：請求預算 | 1 |
| `CONTEXT.md` | 改兩句 | 3 |

## 6. Components & Interfaces

### 6.1 重讀節奏（Full Block）

碰 GitHub 額度，有多種做法，寫到介面。

```
rereadDelayMs(failures: number, baseMs: number): number
```

| 輸入 | 輸出 |
|---|---|
| `failures <= 0` | `baseMs` |
| `failures = n` | `min(baseMs * 2^n, 300_000)`，單位毫秒 |

`baseMs` 是 10 秒時：第 1 次失敗後 20 秒、第 2 次 40 秒……超過 5 分鐘就是 5 分鐘。第一次失敗之前的 10 秒就是正常輪詢。邊界：`baseMs` 大於 5 分鐘（預覽情境）時回 `baseMs`，不縮短。

兩個 hook 的新介面：

```
useRelationsFollowPoll(base, stamp, opts: { paused: boolean; baseMs: number })
  → { state: RelationsState; failed: boolean }

useClosedRelations(base, numbers, key, opts: { paused: boolean; baseMs: number })
  → { state: RelationsState; failed: boolean; settled: boolean }
```

行為：

| 規則 | 說明 |
|---|---|
| 成功路徑照舊 | `stamp` 換了就讀一次（開著的任務，每 10 秒），成功換掉手上那一份 |
| 失敗進退避 | 讀失敗：`failures += 1`，下一次允許的時間 = 現在 + `rereadDelayMs(failures, baseMs)`。`stamp` 在那之前換了也不讀 |
| 自己的計時器 | 失敗的時候設一個 `setTimeout`，到了就重讀。輪詢沒在跑的頁面（已完成頁、手機非輪詢頁）也靠它重讀 |
| 讀到 | `failures = 0`，清掉計時器 |
| 暫停 | `paused` 為真：不排計時器、`stamp` 換了也不讀、`failures` 不動。回到假：`failures = 0`，馬上排 `baseMs` 後的一次 |
| 頁面不在前景 | `document.visibilityState !== "visible"` 當暫停同一套處理，回到前景照暫停恢復 |
| 已關任務 | `fetched` 只存讀到的。重讀只送「還沒讀到的編號」（`numbers` 減 `fetched` 的鍵）。全部讀到就不排計時器 |
| 卸載、換頁 | 清計時器；`key` 換了，`failures` 歸零 |
| 同時只有一個請求 | 沿用現有的 `busy` 旗標，不並發 |

**拿掉**：`retry`、`retrying` 與 `RelationsRetry` 型別。

### 6.2 提示列（Full Block）

碰全站外框，桌機與手機兩個進入點，寫到介面。

```
type RelationsNotice = "loading" | "failed" | null
RelationsNoticeContext: React context，預設 null
RelationsBar(): 讀 context；null 不畫
```

| 值 | 畫什麼 |
|---|---|
| `"failed"` | 同現在 `RetryBar` 的外觀（`banner banner-medium`、`role="status"`、警告圖示）。主句「關聯讀取失敗。」，副句「卡片上的先後順序可能不完整，會自動重讀」。沒有按鈕 |
| `"loading"` | 同一個位置、同一個外觀的一行「讀取關係中」 |
| `null` | 不畫 |

`notice` 在 App 的算法（`computeRelationsNotice`，純函式，放 `routeUsesRelations.ts` 旁邊）：

| 條件 | 值 |
|---|---|
| 這一頁不用關係 | `null` |
| `relations` 最上層是 `no-credential` | `null`（由既有的「沒有憑證」提示列說明） |
| `relations.phase === "loading"` | `"loading"` |
| `relations.phase === "failed"`，或有 `refreshFailed`，或 hook 回報 `failed` | `"failed"` |
| 其他 | `null` |

額度暫停中：`failed` 條件照舊成立，所以提示列照舊顯示。

「這一頁用不用關係」`routeUsesRelations(route)`：首頁、產線頁（桌機在首頁上、手機 `m-line`）、任務頁、待決定頁（手機 `m-home` 與答覆頁 `m-answer`）、已完成頁、規格頁（手機 `m-spec`）回 true，其他頁回 false。

### 6.3 畫在哪裡（Summary Only）

`Shell` 在 `Breadcrumb` 與 `children` 之間畫 `RelationsBar`。`MobileBanners` 把 `RetryBar` 換成 `RelationsBar`，位置不變。兩邊讀同一個 context，所以文字與外觀一致。頁面自己不再畫。

### 6.4 畫面欄位從哪裡來（4.4）

| 欄位 | 從哪來 |
|---|---|
| 提示列的顯示與否、是哪一種 | 新增 `RelationsNotice`，App 由既有的 `RelationsState`（`phase`、`status`、`refreshFailed`）加 hook 回傳的 `failed` 算出 |
| 提示列文字 | 寫死在 `RelationsBar`，沒有資料來源 |
| 暫停 | 既有的 `quotaFromRate(poll.rate, now)` 的 `state === "out"`；沒有輪詢額度時用 `fetchedQuota`（App 現有兩個變數） |
| 基本間隔 | 既有的 `poll.intervalMs` |

這一筆沒有新增任何 server 欄位或介面。

### 6.5 名詞表（Summary Only）

`CONTEXT.md` 第 689 行與第 810 行各改一句，文字照 requirements 的 Requirement 6。其他句子不動。

## 7. Data Models

沒有新增持久化的資料。畫面端新增的只有兩個記憶體裡的狀態：連續失敗次數、下一次允許重讀的時間。兩個都在 hook 裡，換頁或卸載就沒了。

## 8. System Flows

| 情境 | 流程 |
|---|---|
| 開著的任務關係讀不到 | 輪詢 `stamp` 換 → 讀失敗 → 設定退避 → 10、20、40 秒…各重讀一次 → 讀到：清退避，提示列消失 |
| 已關任務讀不到 | 頁面打開讀一次 → 失敗 → 退避計時器 → 只送還沒讀到的編號 → 全部讀到：不再排 |
| 額度用完 | 暫停 → 提示列照顯示 → 額度恢復 → `failures = 0`，10 秒後讀 |
| 頁面在背景 | 暫停；回到前景當恢復 |

### 8.1 多久一次 × 一次多貴（4.6）

| 路徑 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 開著的任務（正常） | 輪詢每 10 秒一次（沒變） | 一個 `/api/relations`，server 讀快取 |
| 失敗退避 | 第 1 次失敗後 20 秒、之後 40、80、160、300、300…秒一次 | 同上一個請求 |
| 已關任務的重讀 | 同退避 | 每 200 個編號一個請求，只送還沒讀到的；全部讀到就是 0 |
| 暫停或背景 | 0 | 0 |

最壞情況（長期失敗）每 5 分鐘一個請求；比現在輪詢時每 10 秒一個少。已關任務比現在多的是失敗後的重讀，上限同上。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `backoff.test.ts` | 0 次失敗 10 秒；1、2、3 次 20、40、80 秒；封頂 300 秒；`baseMs` 大於封頂時回 `baseMs` |
| `useRelations.test.tsx`（改） | 失敗後用假時鐘推進，依序在 20、40 秒重讀；讀到回 10 秒；暫停不讀、恢復從 10 秒；已關任務只送沒讀到的編號；全部讀到後不再送；卸載清計時器 |
| `RelationsBar.test.tsx`（新） | `failed` 寫完整那一句、沒有 `button`；`loading` 寫「讀取關係中」；`null` 不畫 |
| `routeUsesRelations.test.ts`（新） | 六頁（桌機與手機）回 true；其他回 false；`no-credential` 時 notice 是 `null` |
| 外框測試 | `Shell` 與 `MobileBanners` 各畫一條，同一段文字；各頁的元件裡找不到「讀取關係中」「關係讀不到」「沒有憑證，讀不到關係」「重試」 |
| `requestBudget.test.tsx`（新） | 假時鐘跑 10 分鐘、關係一直失敗：請求數不超過寫死的上限（退避序列加輪詢那一次，約 8 次）；暫停期間 0 次。跑在 `commands.test` 裡，CI 擋得到 |

## 10. Integration & Migration Notes

三塊依序合併，每一塊合併後 CI 都是綠的：

1. 第 1 塊：hook 加新參數，`retry` 先留著當空殼回傳（`failed` 與 `retrying` 照舊算），`RetryBar` 的按鈕繼續能點。合併後行為只多了自動重讀。
2. 第 2 塊：換 context、換提示列、拿掉 `RetryBar` 與各頁提示，同時拿掉第 1 塊留的空殼。
3. 第 3 塊：只改 `CONTEXT.md`。

預覽：沒有新情境。既有的預覽情境（網址的 `seed-fail` 含 `relations`）讓讀取一直失敗，就是這一筆的失敗路徑；不用登記新的 `preview.scenarios`。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 手機非輪詢頁的重讀 | 手機只有部分頁有輪詢，這一筆讓失敗的關係靠自己的計時器重讀。若各頁掛載時機造成重複計時器，測試要抓到（「同時只有一個請求」） |
| 預覽的 `intervalMs` | 預覽可能把間隔縮得很短，退避的基底跟著縮；封頂還是 5 分鐘 |
| 成本 | 見 8.1。長期失敗時每 5 分鐘一個請求 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.3 | 6.1（失敗進退避、自己的計時器） |
| 1.2 | 6.1、6.2（`routeUsesRelations` 六頁） |
| 1.4 | 6.1（讀到清退避）、6.2（notice 變 `null`） |
| 1.5 | 6.1（頁面不在前景當暫停） |
| 2.1、2.2 | 6.1（已關任務只送沒讀到的） |
| 2.3 | 6.1（成功路徑照舊） |
| 3.1、3.2、3.3 | 6.1（`rereadDelayMs`） |
| 4.1、4.2、4.3 | 6.2（`failed` 的畫法） |
| 4.4 | 6.2（`loading`） |
| 4.5 | 6.3、第 5 節（拿掉各頁的提示） |
| 4.6 | 6.2（不用關係回 `null`） |
| 4.7 | 6.2（`no-credential` 回 `null`） |
| 5.1、5.2 | 6.1（暫停與恢復） |
| 5.3 | 6.2（額度暫停時 `failed` 照舊成立） |
| 6.1、6.2、6.3 | 6.5 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1747 task-reading | 不是，只是改同一個檔案 `src/web/task/InfoRail.tsx`。對方在最上面放 `ReadingToc`，這一份只拿掉裡面的 `RelationNotice` | 不用等 |
| #1748 task-run-record | 不是，只是改同一個檔案 `src/web/task/InfoRail.tsx`。對方加「執行紀錄」區，這一份只拿掉裡面的 `RelationNotice` | 不用等 |

#1852 已合併，動的是別條提示列的文字，不是這一份要改的 `RetryBar` 與關係 hook。
