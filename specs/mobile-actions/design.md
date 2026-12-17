# 技術設計 — mobile-actions

## 1. Overview

手機「更多」頁最上面多兩列入口：新任務、跑派工。各開一個手機頁，有自己的 hash 網址。兩頁都只用電腦版已有的兩條 API（`POST /api/tasks`、`POST /api/dispatch/run`）與一條讀取（`GET /api/dispatch`），server 不改。桌面版不動。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 手機能開任務、能起派工；跑派工先確認一次；頁面只有表單或結果 |
| Non-Goals | 頂端與分頁列加入口、關卡模式、說明文字、桌面版改動、新增任何 server 路由（理由見 requirements 的「不包含」） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 路由與入口 | 兩條新路由、更多頁兩列入口、兩個頁的外殼（返回連結、「更多」那一格亮起）。頁的內容先放空殼 |
| 2 | 手機新任務頁 | 標題、內文、開任務、送出狀態 |
| 3 | 手機跑派工頁 | 跑派工按鈕、確認、進行中、結果 |

順序：1 → 2、3。2 與 3 互相獨立，可並行。

## 4. Architecture

```mermaid
flowchart LR
  More[更多頁] --> NT[新任務頁]
  More --> DP[跑派工頁]
  NT --> A1[POST /api/tasks]
  DP --> A2[POST /api/dispatch/run]
  DP --> A3[GET /api/dispatch]
```

| 節點 | 說明 |
|---|---|
| 更多頁、新任務頁、跑派工頁 | 手機頁，掛在 `MobileShell` 裡 |
| 三條 API | 電腦版已在用，不改。前端只走 `sendAction`，同源、不持有憑證 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/route.ts` | 加 `m-new-task`、`m-dispatch` 兩個 `Route` 與 `#/m/new-task`、`#/m/dispatch` 的解析 | 1 |
| `src/web/load/pageNeeds.ts` | 兩條新路由回 `[]` | 1 |
| `src/web/nav/navModel.ts` | 兩條新路由回 `current: null` | 1 |
| `src/web/mobile/MobileShell.tsx` | `tabOf` 兩條新路由回 `more` | 1 |
| `src/web/mobile/MobileMore.tsx` | 最上面加兩列 | 1 |
| `src/web/mobile/MobileActionPage.tsx` | 新增：兩個頁共用的外殼，最上面一行返回連結「更多」 | 1 |
| `src/web/App.tsx` | 手機的 `switch` 加兩個 case | 1、2、3 |
| `src/web/mobile/MobileNewTask.tsx` | 新增 | 2 |
| `src/web/mobile/MobileDispatch.tsx` | 新增 | 3 |
| `src/web/mobile/mobile.css` | 加兩頁的樣式 | 1、2、3 |

`App.tsx` 與 `mobile.css` 三塊都會碰。塊 1 先放空殼與 case，塊 2、3 只換掉各自那一個元件與各自的樣式區段。

## 6. Components & Interfaces

### 6.1 路由與入口（Full Block）

| 項目 | 說明 |
|---|---|
| 路由 | `{ page: "m-new-task" }`、`{ page: "m-dispatch" }`，結尾斜線可有可無，沿用 `parseMobile` 的寫法 |
| 入口列 | `MobileMore` 最上面依序「新任務」「跑派工」，各是 `.m-more-item` 裡的連結，指向上面兩個網址。沿用 `.m-more-item` 的 44 像素高度 |
| 外殼 | `MobileActionPage`：內容區最上面一行 `<a className="m-back" href="#/m/more">更多</a>`，沿用 `MobileSpec` 的 `.m-back` 樣式 |
| 分頁列 | `tabOf` 兩條新路由回 `more`，所以「更多」那一格亮起 |
| 讀取 | `neededKeys` 回 `[]`，頁面不等任務讀完。不接重讀（`onMobileLive` 只含 `m-home`、`m-line`），輸入框不會被洗掉 |
| 桌面 | 路由在電腦外殼上落在首頁（`rawRoute.page.startsWith("m-")`），頂端「動作」選單不動 |

### 6.2 手機新任務頁（Full Block）

畫面的每個欄位與來源：

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 標題欄 | 本頁的 state，不來自任何資料 |
| 內文欄 | 本頁的 state |
| 開任務按鈕 | 本頁 state：標題去空白後為空，或送出中，就停用 |
| 送出中 | `sendAction` 的 `onPending`（`SendOptions`） |
| 已開出與連結 | `EventResult` 成功時的 `url`（選填）；有才畫連結，沒有只寫已開出 |
| 送出失敗與原因 | `EventResult` 失敗時的 `error`，經 `SendStatus` 的同一種寫法 |

行為：

| 情況 | 結果 |
|---|---|
| 送出 | `sendAction("/api/tasks", { title, body })`，**只有這兩個欄位**，不帶 `labels`，所以不帶模式標籤、也不帶狀態標籤 |
| 成功 | 清空標題與內文，顯示「已開出」，有 `url` 附連結。**不整頁重讀**：不用電腦版 `NewTask` 預設的 `reloadPage` |
| 失敗 | 顯示「送出失敗：原因」，標題與內文維持，不顯示已開出 |
| 再送一筆 | 開始送出時把上一次的「已開出」與錯誤清掉 |
| 版面 | 標題欄、內文欄、按鈕 `min-height: 44px`；長字用 `overflow-wrap: anywhere`，不撐出橫向捲軸 |

不重用 `NewTask.tsx`：它帶關卡模式、說明文字與 `LoosenDialog`，而這一頁一律不要。重用共用的是 `sendAction` 與 `SendStatus`。

### 6.3 手機跑派工頁（Full Block）

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 跑派工按鈕 | `useDispatch()` 的 `run.running`：進行中就停用 |
| 確認（兩顆按鈕與一行字） | 本頁 state `asking` |
| 「派工進行中」 | `useDispatch()` 的 `run?.running` |
| 這一輪派了的清單 | `DispatchResult`（`DispatchButton.tsx`）原樣重用：`DispatchRun.jobs`、`others`、`stderr` |
| 「沒有派任何任務」 | `DispatchResult` 在 `jobs` 為空時已寫 |
| 送出失敗與原因 | `useDispatch()` 的 `error` |

行為：

| 情況 | 結果 |
|---|---|
| 按跑派工 | `asking = true`，顯示確認「會起工人、花額度」與「跑」「取消」。**這時不呼叫 `dispatch.onRun`** |
| 按「跑」 | `asking = false`，呼叫一次 `dispatch.onRun()`。`onRun` 只打 `POST /api/dispatch/run` |
| 按「取消」 | `asking = false`，不送出 |
| 進行中 | 顯示「派工進行中」，跑派工按鈕停用；確認若還開著也一併收起，所以沒有第二次送出的路 |
| 離開再回來 | 頁面掛載時 `useDispatch` 自己 `GET /api/dispatch`，讀到 `running: true` 就顯示進行中 |
| 版面 | 每個按鈕 `min-height: 44px`，兩顆確認按鈕並排；結果清單折行 |

跑派工頁**自己持有一份 `useDispatch()`**。電腦頂端的那份在 `TopBar`，手機外殼沒有它，兩份各自讀同一個後端狀態，不共用 React state。

## 7. Data Models

不新增。用到的型別都已存在：`EventResult`、`DispatchRun`、`DispatchState`。

## 8. System Flows

新任務：廠主填標題與內文 → 按開任務 → `POST /api/tasks` → server 開 GitHub 任務 → 回 `EventResult` → 畫面顯示已開出或失敗。

跑派工：廠主按跑派工 → 確認 → 按「跑」→ `POST /api/dispatch/run` → 進行中，每 3 秒 `GET /api/dispatch`（`useDispatch` 既有行為，只有 `running` 時才起）→ 跑完顯示結果。

頻率與成本（4.6）：

| 路徑 | 多久一次 | 一次做多少事 |
|---|---|---|
| 新任務頁 | 沒有輪詢。只有按開任務時送一次 | 一次 POST |
| 跑派工頁，閒置 | 掛載時一次 `GET /api/dispatch` | 讀派工紀錄一個檔 |
| 跑派工頁，進行中 | 每 3 秒一次 `GET /api/dispatch` | 同上。跑完就停 |

這一塊沒有新增任何計時器；3 秒輪詢是 `useDispatch` 既有的。

## 9. Testing Strategy

| 範圍 | 測試 |
|---|---|
| 路由 | `route.test.ts`：兩個網址解析成對的 `Route`，結尾斜線與大小寫行為同其他 `m-` 路由 |
| 入口 | `MobileShell.test.tsx` 既有「更多頁列數」那兩條要改：多兩列，順序在最上面；兩頁的 `tabOf` 是 `more` |
| 新任務頁 | 空標題停用；送出只帶 `title`、`body`；成功清空並顯示已開出（有 `url` 附連結）；失敗保留欄位並顯示原因；送出中不能再按；不呼叫 `reloadPage` |
| 跑派工頁 | 按跑派工先出確認、**這時不送出**（送出函式零次呼叫）；「跑」送出恰一次；「取消」不送出；進行中按鈕停用；`jobs` 為空寫「沒有派任何任務」；失敗顯示原因；掛載時讀到 `running: true` 顯示進行中 |
| 樣式 | 讀 `mobile.css`，斷言兩頁的按鈕與欄位 `min-height: 44px`（沿用 `MobileShell.test.tsx` 讀 CSS 的寫法） |
| 請求預算 | 跑派工頁閒置的時候，測試用假計時器推進 60 秒，`GET /api/dispatch` 不超過 1 次；`running` 時 60 秒不超過 21 次。新任務頁推進 60 秒零次請求。這條跑在 `npm test` 裡 |
| 桌面不變 | 既有 `ActionMenu` 的測試不改且仍綠 |

驗證站證據：手機寬度下從更多頁進兩頁、確認出現、開任務成功與失敗。實作站只寫上面測試看得到的那一半。

## 10. Integration & Migration Notes

先塊 1，再塊 2、3。塊 1 合併後兩頁是空殼（只有返回連結），CI 仍綠。沒有資料搬移，沒有新環境變數。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 預覽的 seed 模式 | `POST /api/tasks` 與 `POST /api/dispatch/run` 在 seed 模式下的行為沿用電腦版，不在這一筆改。驗證站在預覽裡看到什麼就錄什麼 |
| `GET /api/dispatch` 與電腦版是兩份 state | 手機與電腦同時開著時，兩邊各自輪詢，互不影響，成本是兩倍的 3 秒輪詢，只在進行中 |
| 跑派工誤觸 | 靠確認擋。確認兩顆按鈕並排、各 44 像素，「跑」與「取消」不放在同一個容易連點的位置，由實作站照 `ui/mobile-actions.html` 的擺法 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 更多頁最上面兩列 | 6.1 入口列 |
| R1.2 按了開對應頁、網址不同 | 6.1 路由 |
| R1.3 頂端與分頁列不新增入口 | 6.1（不碰 `TABS` 與頂端）|
| R1.4 返回連結 | 6.1 外殼 |
| R1.5 返回回更多頁 | 6.1 外殼（`#/m/more`）|
| R1.6 分頁列「更多」亮起 | 6.1 分頁列 |
| R1.7 桌面不變 | 6.1 桌面 |
| R2.1 只有標題、內文、按鈕、狀態 | 6.2 欄位表與「不重用 `NewTask.tsx`」 |
| R2.2 空標題不能按 | 6.2 開任務按鈕 |
| R2.3 開任務、不帶標籤 | 6.2 送出 |
| R2.4 送出中 | 6.2 送出中 |
| R2.5 成功 | 6.2 成功 |
| R2.6 失敗 | 6.2 失敗 |
| R2.7 44 像素 | 6.2 版面 |
| R2.8 不撐出橫向捲軸 | 6.2 版面 |
| R3.1 只有按鈕、確認、結果 | 6.3 欄位表 |
| R3.2 先確認、不送出 | 6.3 按跑派工 |
| R3.3 按「跑」送出一次 | 6.3 按「跑」 |
| R3.4 取消 | 6.3 按「取消」 |
| R3.5 進行中 | 6.3 進行中 |
| R3.6 結果格式與電腦版一致 | 6.3 重用 `DispatchResult` |
| R3.7 沒派任何任務 | 6.3 欄位表 |
| R3.8 失敗 | 6.3 欄位表 |
| R3.9 離開再回來 | 6.3 離開再回來 |
| R3.10 44 像素、折行 | 6.3 版面 |
| R3.11 只送出跑派工 | 6.3 按「跑」（`onRun` 只打一條路由） |

每一塊（6.1、6.2、6.3）都對得到至少一條驗收條件。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1615 | 不是，只是改同一個檔案（`MobileMore.tsx`、`App.tsx`、`mobile.css`）。這一筆在更多頁最上面加兩列入口、在 `App.tsx` 加兩個 case、在 `mobile.css` 加兩頁的樣式；#1615 在電腦版與版本之間加用量區 | 不用等 |
