# 技術設計 — wont-do-box

來源任務：#1072。需求見 `requirements.md`（已核准）。

## 1. Overview

三件事：

1. 「不處理」框畫卡片（`rows` 由 0 改 2）。
2. 任務帶上 `fac-wont-do` 時，鈴鐺多一種通知。
3. 抽屜每一筆卡與任務頁，多「關掉」與「送回分辨」兩個動作，一次只作用在一筆。

動作是兩個新的 server 路由，各只改一筆任務。關掉要新增一個 GitHub 事件，因為 `writer.ts` 現在沒有關任務的事件。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 畫卡、通知、兩個動作、理由顯示 | 多筆動作。不變量第 5 條不動 |
| 抽屜與任務頁共用一個動作元件 | 其他框的抽屜動作 |
| 改 `Home.test.tsx`「不處理不畫卡」 | 改 `SPEC.md`；改判斷的理由 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 事件與路由 | `writer.closeTask` 與兩個 POST 路由 |
| 2 | 通知 | `gateOf` 認得 `fac-wont-do` |
| 3 | 動作元件 | 「關掉」「送回分辨」「理由」的共用元件 |
| 4 | 畫卡與接上 | 框畫卡、抽屜每筆接元件、任務頁接元件、改測試 |

順序：1 → 3 → 4。2 與它們無關，可以並行。

## 4. Architecture

```mermaid
flowchart LR
  A[抽屜每一筆卡] --> C[動作元件]
  B[任務頁] --> C
  C -->|POST| D[路由 close／retriage]
  D --> E[writer]
  E --> F[GitHub]
  G[GitHub 標籤事件] --> H[notify derive]
  H --> I[鈴鐺]
```

| 節點 | 說明 |
|---|---|
| 動作元件 | 前端，只呼叫自己的 server 路由，不碰憑證 |
| 路由 | 重讀任務，確認現在只帶 `fac-wont-do` 才送 |
| writer | 唯一寫 GitHub 的地方。簽名只收單一任務編號 |

前端不持有可以直接存取資料的憑證，這一筆沒有改變這一點。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/events/writer.ts` | 加 `closeTask`，開頭的事件數改十一 | 1 |
| `src/server/events/writer.test.ts` | 「十個事件函式」改十一，加 `closeTask` 測試 | 1 |
| `src/server/routes/actions.ts` | 加兩個路由，進 `ACTION_ROUTES` | 1 |
| `src/server/routes.actions.test.ts` | 加兩個路由的測試 | 1 |
| `src/server/notify/derive.ts` | `gateOf` 加 `fac-wont-do` | 2 |
| `src/server/notify/derive.test.ts` | 加測試 | 2 |
| `src/web/actions/WontDo.tsx` | 新增 | 3 |
| `src/web/actions/actions.test.tsx` | 加元件測試 | 3 |
| `src/web/map/layout.ts` | 「不處理」`rows` 改 2 | 4 |
| `src/web/map/layout.test.ts` | 跟著改 | 4 |
| `src/web/map/PipelineMap.tsx` | 拿掉 `rows === 0` 的分支與註解 | 4 |
| `src/web/map/StationDrawer.tsx` | 「不處理」站的卡下面接元件 | 4 |
| `src/web/detail/Now.tsx` | `box === "不處理"` 接元件 | 4 |
| `src/web/Home.test.tsx` | 第 320 行改成畫卡 | 4 |

沒有新增資料欄位：理由讀 `Task.line.stations[].comments`，已經在 `Task` 上。

## 6. Components & Interfaces

### 6.1 事件與路由（Full Block）

`writer.closeTask(ctx, { issue })`：

| 項目 | 內容 |
|---|---|
| GitHub 呼叫 | `PATCH /repos/{owner}/{repo}/issues/{issue_number}`，`state: "closed"`、`state_reason: "not_planned"` |
| 前置 | 先 `issueNow`：已經關掉就回 `{ ok: false, error }`，不重送 |
| 簽名 | 只收一個編號，沒有陣列，沒有 repo |
| 標籤 | 不動。`fac-wont-do` 留在關掉的任務上，當作為什麼關的紀錄 |

路由（都走 `route()`，先檢查憑證，再讀請求）：

| 路由 | 請求 | server 做 |
|---|---|---|
| `POST /api/tasks/:number/close` | `{ seen: string[] }` | `freshTask(c, seen)`；現在的狀態標籤不是剛好 `["fac-wont-do"]` 就拒絕；`writer.closeTask` |
| `POST /api/tasks/:number/retriage` | `{ seen: string[], reason?: string }` | 同上檢查；`reason` 有字就先 `postComment`，失敗就不換標籤；`swapStatusLabel` 把 `fac-wont-do` 換成 `fac-triage` |

邊界條件：

| 情況 | 結果 |
|---|---|
| 畫面的 `seen` 跟現在不同 | `STALE`，不送 |
| 任務不是 `fac-wont-do` | 拒絕，說明現在的標籤 |
| `reason` 只有空白 | 當作沒附，不留言 |
| 留言成功、換標籤失敗 | 回失敗。留言已經在任務上，訊息照 `swapLabel` 的原文 |
| 沒有憑證 | `NO_CREDENTIAL`，不碰 GitHub |

不走 `/api/tasks/:number/status`：它的允許表不含 `fac-wont-do` → `fac-triage`，而且不能帶留言。

### 6.2 通知（Summary Only）

`gateOf` 加一列：`fac-wont-do` → `{ key: "wontdo", kind: "info", to: "不處理", gated: false }`。`Key` 加 `"wontdo"`。不新增 `NotifyKind`，沿用 `info`，鈴鐺畫面不用改。`gated: false` 因為判斷不做不是可以被自動通過的關卡，跟待補充、待裁決一樣一律通知。`handled` 由既有迴圈算：標籤被撕掉就標已處理，去向是關掉或回分辨。

### 6.3 動作元件（Full Block）

`WontDoActions({ task, onDone })`，在 `src/web/actions/WontDo.tsx`。

| 畫面上的欄位 | 從哪來 |
|---|---|
| 理由（最後一則留言） | 既有：`Task.line.stations` 裡 `station` 為「分辨」的 `comments` 最後一則；沒有就取所有 station 的 `comments` 依 `at` 的最後一則；都沒有寫「沒有留言」。寫法照 `triageQuestion`（`src/web/actions/Triage.tsx`） |
| 理由的文字 | 既有 `Text`（`src/web/Text.tsx`），超過兩行截斷加 Tooltip |
| 送回的理由輸入 | 元件自己的 state，不進任何資料 |
| 動作按鈕的 `seen` | 既有：`Task.status_labels` |
| 送出狀態與錯誤 | 既有：`useSend`、`SendStatus`（`src/web/actions/common.tsx`） |

行為：

| 項目 | 內容 |
|---|---|
| 顯示條件 | `task.state === "open"` 且 `status_labels` 剛好是 `["fac-wont-do"]`；否則回 `null` |
| 兩個按鈕 | 「關掉」送 `/close`；「送回分辨」送 `/retriage` 並帶輸入欄的字 |
| 一次一筆 | 每個元件實例只認一個 `task`；沒有勾選，沒有作用在多筆的按鈕 |
| 送出中 | 這一筆的兩個按鈕都停用，別筆不受影響 |
| 失敗 | `SendStatus` 在這一筆底下顯示原因，不顯示成功 |
| 成功 | 呼叫 `onDone`。預設整頁重讀（`reloadPage`），控制台不存狀態 |

### 6.4 畫卡與接上（Summary Only）

框改 `rows: 2`，其餘跟別的框一樣：`BoxCards` 的 `rows === 0` 分支已經沒有框用到，拿掉。`more` 的「＋N 筆」照舊。`moves.ts` 的 `cap` 用 `rows`，改了之後「不處理」框的搬移動畫跟其他框一致，不另改。

抽屜：`StationDrawer` 的 `name === "不處理"` 時，每張 `StationCard` 下面接 `WontDoActions` 與理由。`StationCard` 是整張連到任務頁的 `<a>`，動作放在 `<a>` 外面，避免按鈕在連結裡。Home 的 `onClick` 對 `.station-drawer` 裡的點擊只 flush，不會收起抽屜。

任務頁：`Now.tsx` 的 `box === "不處理"` 加一支，接 `WontDoActions`，理由顯示在上面。

## 7. Data Models

沒有新資料。請求只有 `seen`（狀態標籤清單）與選填的 `reason`（字串）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant W as 動作元件
  participant S as 控制台 server
  participant G as GitHub
  U->>W: 按送回分辨（附理由）
  W->>S: POST retriage
  S->>G: 讀這一筆
  S->>G: 留言
  S->>G: 貼 fac-triage、撕 fac-wont-do
  S-->>W: ok
  W->>U: 重讀畫面
```

| 路徑 | 多久一次 | 一次多貴 |
|---|---|---|
| 兩個路由 | 廠主按一次才一次，沒有輪詢 | 讀一筆 issue，加一到三個寫入 |
| 鈴鐺通知 | 跟既有輪詢同頻，沒有新增請求 | 迴圈多一個 `if` |
| 畫卡 | 跟其他框同一個渲染 | 最多多渲染 `perRow × 2` 張卡 |

沒有新增輪詢、計時器或每個請求都跑的路由，第 9 節不排請求預算測試。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `writer.test.ts` | `closeTask` 送出的 PATCH 內容；已關掉不重送；匯出數是十一個 |
| `routes.actions.test.ts` | 兩個路由：`seen` 舊了拒絕；不是 `fac-wont-do` 拒絕；沒憑證不碰 GitHub；`reason` 空白不留言；留言失敗不換標籤 |
| `derive.test.ts` | 貼 `fac-wont-do` 產生通知，`to` 是「不處理」；撕掉之後 `handled` 有值；舊於窗口的不產生 |
| `actions.test.tsx` | 元件：只對傳進來那一筆送；成功呼叫 `onDone`；失敗顯示原因；狀態不是 `fac-wont-do` 不畫 |
| `Home.test.tsx` | 「不處理」畫卡；抽屜每一筆有兩個按鈕；沒有 checkbox；按一筆不影響別筆 |
| `layout.test.ts` | 「不處理」`rows` 是 2 |
| 驗證站證據 | 抽屜與任務頁的畫面，用 seed 裡既有的 `fac-wont-do` 任務（`scripts/seed-verify.mjs`） |

## 10. Integration & Migration Notes

順序 1 → 3 → 4。2 隨時。每一塊合併後 CI 都綠：1 只加路由，沒人呼叫；3 只加元件，沒人接；4 才接上並改測試。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 關掉後 `fac-wont-do` 不撕 | 關著的任務帶狀態標籤，控制台的篩選可能以為它還在。建議沿用，保留判斷紀錄。猜錯了改 `closeTask` 多撕一次 |
| 理由來源 | 裁決的留言不一定歸「分辨」站。取法見 6.3，取不到寫「沒有留言」，不阻擋動作 |
| seed 的 `fac-wont-do` 任務有沒有留言 | 驗證站要錄到理由，沒有的話實作站補 seed，列在第 4 塊 |
| 鈴鐺的 toast | `matchToast.ts` 只認待補充與其他，「不處理」會被當 decision。畫面是否合適由驗證站看 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 產線圖畫卡 | 6.4 |
| 1.2 帶上 `fac-wont-do` 產生通知 | 6.2 |
| 1.3 點框開抽屜 | 6.4（既有 `onPick`，不改） |
| 2.1 關掉只關這一筆 | 6.1、6.3 |
| 2.2 送回只對這一筆 | 6.1、6.3 |
| 2.3 附理由就留言 | 6.1 |
| 2.4 沒有勾選與多筆按鈕 | 6.3、6.4 |
| 2.5 抽屜每一筆顯示理由 | 6.3、6.4 |
| 2.6 失敗標出那一筆 | 6.3 |
| 2.7 只在「不處理」框 | 6.4 |
| 3.1 任務頁兩個動作 | 6.4、6.3 |
| 3.2 任務頁顯示理由 | 6.3、6.4 |
| 3.3 失敗不顯示成功 | 6.3 |

每一塊都對得到驗收條件：1 ← 2.1、2.2、2.3；2 ← 1.2；3 ← 2.4、2.5、2.6、3.2、3.3；4 ← 1.1、1.3、2.7、3.1。
