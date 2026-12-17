# 設計文件 — mobile-task-page

## 1. Overview

新增手機任務頁 `#/m/task/<編號>`：第一屏五樣（編號、標題、等級、現在在哪一站、在等什麼），內文、關聯、留言三塊預設收起，一個連到 GitHub 的連結。手機產線頁與已完成頁按一筆任務，改進這一頁，不再開 GitHub。

**不新增 server 路由，不新增任何會送 GitHub 事件的動作，不新增輪詢與計時器。** 用電腦版已經在讀的資料。

推翻 `specs/mobile-nav/` 已定的第 9 條。那一份不改。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 手機任務頁只看，第一屏資訊少 | 任何改 GitHub 狀態的按鈕、派工、送出 |
| 進來與回去：產線頁、已完成頁 ↔ 任務頁 | 產線圖分頁、動作紀錄、container 的 log |
| 讀取中、失敗、找不到都有樣子 | 審查與驗證關卡的決定（另一筆任務） |
| 桌面（寬度大於等於 640）不動 | 待決定頁卡片、鈴鐺的去向（不改） |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 路由與外殼 | 新路由 `m-task`、屬於哪一格、已關任務的關係讀取、App 分派到一個「建置中」空殼 | R4.3、R4.4、R5.4（網址解析） |
| B. 任務頁與入口 | 任務頁本體、樣式、產線頁與已完成頁的入口改成進這一頁 | R1、R2、R3、R4.1、R4.2、R5.1–R5.4 |

依賴順序：A 先，B `--blocked-by` A。

A 合併後 CI 仍是綠的：路由存在、空殼寫「建置中」，**入口還沒改**，產線頁與已完成頁照舊開 GitHub。所以 A 合併之後使用者看到的產品沒有退步。入口在 B 才換。

## 4. Architecture

```mermaid
flowchart LR
  Line[產線頁] --> Links[GithubLinks]
  Done[已完成頁] --> Links
  Links -->|改成 #/m/task/n| App[App 手機分支]
  App --> Shell[MobileShell]
  Shell --> Task[MobileTask]
  Task --> Full[useFullTask]
  Task --> Rel[relationOf]
  Full --> Api[GET /api/tasks/n 既有]
```

| 元素 | 說明 |
|---|---|
| App 手機分支 | `rawRoute.page === "m-task"` 時找出那一筆任務，交給 `MobileTask` |
| MobileTask | 只讀。第一屏、三個收合區塊、GitHub 連結 |
| useFullTask | 已關任務在清單裡是精簡版（`slim`，沒有內文與各站留言）。進頁時讀一次完整版；開著的任務不讀 |
| 憑證 | 前端沒有新增任何憑證。沒有新路由 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/route.ts` | 加 `{ page: "m-task"; number; raw }` 與 `#/m/task/<編號>` 解析 | A |
| `src/web/mobile/MobileShell.tsx` | `tabOf` 認 `m-task`：進行中屬產線，已關閉屬已完成 | A |
| `src/web/nav/navModel.ts` | 新路由的 case | A |
| `src/web/load/pageNeeds.ts` | 新路由的 case | A |
| `src/web/App.tsx` | 手機分派 `m-task`、`closedToRead` 加 `m-task`、算屬哪一格傳給外殼 | A |
| `src/web/mobile/MobileTask.tsx`（新） | 任務頁。A 先放空殼，B 填內容 | A、B |
| `src/web/mobile/MobileTask.test.tsx`（新） | 任務頁測試 | B |
| `src/web/mobile/mobile.css` | 任務頁樣式 | B |
| `src/web/mobile/GithubLinks.tsx` | `#/task/<n>` 改成導到 `#/m/task/<n>` | B |
| `src/web/mobile/mobile.test.tsx` | 裡面原本斷言「開 GitHub」的測試改斷言（其他手機測試檔有同類斷言的一併改） | B |

`.factory/contract.json` 不改：沒有新的預覽情境。「找不到」用 `#/m/task/<不存在的編號>`，「關聯讀不到」用既有的「一筆任務的關係讀不到」與「關聯讀取失敗而有憑證」。

## 6. Components & Interfaces

### A. 路由與外殼 — Full Block（碰路由、外殼、資料讀取範圍）

| 網址 | Route | 所屬的那一格 |
|---|---|---|
| `#/m/task/<編號>` | `m-task`（`number`、`raw`） | 任務進行中：產線。已關閉：已完成 |

- 解析同 `m-answer`：整段比對，壞的百分比編碼取原字，編號不是正整數時 `number` 是 `null`、`raw` 是網址原字（R5.4）。`#/m/task` 與 `#/m/tasks` 不互相誤判。
- `tabOf(route, closedTask)`：多一個參數。`m-task` 時 `closedTask` 為真回 `done`，否則 `line`。找不到、讀取中、失敗時任務狀態未知，當作進行中（屬產線）。
- 寬度大於等於 640：現有做法已把 `m-` 開頭的路由當首頁畫在電腦外殼上（`App.tsx` 的 `route`），`m-task` 沿用，電腦版不動（R4.4）。
- 已關任務的關係：`closedToRead` 加一支：`m-task` 且那一筆是已關的，讀那一筆，key 是 `task:<n>`，與電腦任務頁同一個機制。開著的任務用 App 已有的 `polledRelations`。

邊界：

| 情況 | 行為 |
|---|---|
| 編號不在已載入的任務裡、讀取已完成 | 交給 B 畫「找不到」 |
| tasks 還沒讀完 | 交給 B 畫「讀取中」 |
| tasks 讀失敗 | 交給 B 畫失敗與原因 |

### B. 任務頁與入口 — Full Block（碰資料呈現，且有多種做法）

`MobileTask` 收：`task`（`Task | null`）、`number`、`raw`、`loading`、`failure`（`string | null`）、`relations`（`RelationsState`）、`repo`、`onRetry`。自己不 fetch，只有已關任務的完整版透過 `useFullTask` 讀。

**第一屏的欄位（4.4）：**

| 欄位 | 從哪來 |
|---|---|
| 返回連結 | `task.state`：開著「‹ 產線」連 `#/m/line`，已關「‹ 已完成」連 `#/m/done`（`m-back` 樣式現有） |
| 編號 | `task.number`。Code 樣式、等寬數字（`docs/design-system.md`） |
| 標題 | `task.title`。折行，不截斷 |
| 等級 | `task.severity`（`SeverityView`）。`level` 有值用 `SEVERITY[level]` 的名稱與 `SeverityBadge`；`level` 是 `null` 寫「還沒有人標等級」，`conflict` 寫「等級標籤互相矛盾」，同 `Header.tsx` |
| 現在在哪一站 | 開著：`task.place.box` 加 `stateText(shownState(task, view))`，沿用 `Header.tsx` 的 `sub`。已關：寫「已關閉」 |
| 在等什麼 | 優先 `task.line.waiting`（廠主要做什麼），多條用頓號接；沒有，且 `place.state` 是 `queued`，用 `waitingOn(task, relations, tasks)` 的結果寫「在等 #N」；都沒有寫「沒有在等人」（R1.2）。已關任務一律「沒有在等人」 |
| GitHub 連結 | `https://github.com/<Console.repo>/issues/<n>`，`target="_blank"`、`rel="noopener noreferrer"`。`repo` 是空字串時不畫連結 |

第一屏**不放**別的欄位：不放 `label_events` 標籤、`AgeBadge`、處理方式、`CacheNote`（R1.1）。這是故意少於 `Header.tsx`。

**三個收合區塊**用原生 `<details>`／`<summary>`，各自獨立，預設不帶 `open`（R2.1、R2.2）。`summary` 高度不低於 44px（R1.4）。

| 區塊 | 欄位 | 從哪來 | 空的 |
|---|---|---|---|
| 內文 | 全文 | `task.body`，純文字、保留換行、折行，**不當 Markdown 或 HTML 畫** | 「沒有內文」 |
| 關聯 | 父任務、子任務、被擋住、擋住別人 | `relationOf(relations, n)`（`Relations.parent`、`children`、`blocked_by`、`blocks`）。列在清單裡的用 `#<n> 標題` 連 `#/m/task/<n>`；不在清單裡只寫 `#<n>` | 「沒有關聯」 |
| 留言 | 每則的時間、站、全文 | `task.line.stations[].comments`（`Comment.at`、`station`、`body`）攤平後依 `at` 由舊到新排（R2.3）。全文純文字，不當 Markdown 或 HTML 畫 | 「沒有留言」 |

關聯的狀態：`relationOf` 回 `loading` 寫讀取中；`status` 是 `unreadable` 或 `no-credential` 寫「讀不到」加 `reason`（沒有 `reason` 寫「沒有原因文字」），不畫成「沒有關聯」（R2.7）。

已關任務（`slim`）的內文與留言要等完整版：`useFullTask` 回 `loading` 時，這兩區展開寫「讀取中」；回 `failed` 時寫「讀不到：<原因>」並給重試。第一屏不等它，因為第一屏的欄位精簡版都有。

不放動作紀錄與 container 的 log：元件不 import `StationTabs`、`Ask`、`ActionDock`、`ContainerLog`、任何動作紀錄元件（R2.4）。不畫任何 `button` 以外會送出的東西；整頁唯一的 `button` 是「重試」，它只重讀（R3.1）。

**讀取中、失敗、找不到：**

| 情況 | 畫什麼 |
|---|---|
| `tasks === null` | 「讀取中」（R5.1） |
| `failure !== null` | 「讀取失敗：<原因>」加「重試」。`onRetry` 是 `useLoad` 現有的重試；不畫成找不到（R5.2） |
| `number === null` | 「找不到 #<raw>」（R5.4） |
| 編號不在 `tasks` | 「找不到 #<編號>」（R5.3） |

找不到、失敗、讀取中時內容區最上面仍有返回連結，連 `#/m/line`。

**入口（R4.1）：** `GithubLinks` 現在攔下 `#/task/<n>` 開 GitHub。改成：`e.preventDefault()` 後 `window.location.hash = "#/m/task/<n>"`。`repo` 為空時也照樣導，因為不再需要它。`#/done` 照舊導 `#/m/done`。只在手機頁攔，桌面元件不改。

**只讀（R3.2）：** 不呼叫任何 POST、不寫 `localStorage`。唯一的網路讀取是已關任務進頁時 `GET /api/tasks/:n`（電腦版任務頁已經用同一個路由讀同一個東西）。

## 7. Data Models

沒有新資料與新型別。新增的只有 `Route` 的一個成員與 `MobileTask` 的 props。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant L as 產線頁
  participant A as App
  participant T as MobileTask
  participant S as 既有 API
  U->>L: 按一筆任務
  L->>A: 網址換成 #/m/task/n
  A->>T: 該筆任務、關係
  alt 已關任務
    T->>S: GET /api/tasks/n
    S-->>T: 完整版
  end
  T-->>U: 第一屏，三塊收起
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 任務頁（開著的任務） | 不自己打請求，不輪詢，不開計時器 | 對記憶體裡的 `tasks` 找一筆 |
| 任務頁（已關任務） | 進頁一次，離開頁中止 | 一個請求（`GET /api/tasks/:n`）；關係一次讀一筆（`closedToRead`，key 不變不重讀） |
| 留言排序 | `task` 變時算一次（`useMemo`） | 對一筆任務的留言排一次 |

畫面上的現在（`now`）這一頁用不到，不開時鐘。手機分支現在不為 `m-task` 開輪詢（`onMobileLive` 只含 `m-home`、`m-line`），這一筆不改它。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 路由 | 單元測試：`#/m/task/5` 解成 `{number: 5}`；`#/m/task/abc`、`#/m/task/0`、`#/m/task/` 的 `number` 是 `null` 且 `raw` 是原字；壞的百分比編碼不丟例外；`#/m/task/5` 與 `#/m/tasks` 不互相誤判 |
| 屬哪一格 | 單元測試：`tabOf` 對開著的任務回 `line`、已關的回 `done`；找不到時回 `line` |
| 第一屏 | 元件測試：只有編號、標題、等級、現在在哪一站、在等什麼；沒有在等人寫「沒有在等人」；等級為 `null` 與 `conflict` 各一條；很長的標題完整出現在文件裡 |
| 收合 | 元件測試：三個 `details` 預設都沒有 `open`；展開一個不影響另兩個；三塊空的各寫「沒有內文」「沒有關聯」「沒有留言」 |
| 留言順序 | 單元測試：兩站各幾則、時間交錯，輸出由舊到新 |
| 關聯失敗 | 元件測試：`unreadable` 與 `no-credential` 寫「讀不到」，不寫「沒有關聯」 |
| 純文字 | 元件測試：內文與留言含 `<script>`、`<img onerror>` 字樣，畫出來是文字，DOM 裡沒有那些元素 |
| 唯讀 | 元件測試：頁內只有一個 `button`（重試，且只在失敗時出現）；沒有 `form`、`textarea`；不 import 動作紀錄與 container log 元件 |
| 連結 | 元件測試：GitHub 連結 `https://github.com/<repo>/issues/<n>`、`target="_blank"`、`rel` 含 `noopener`；`repo` 空時不畫 |
| 入口 | 元件測試：產線頁與已完成頁各按一筆，`location.hash` 變成 `#/m/task/<n>`，沒有呼叫 `window.open`；展開框不受影響 |
| 返回 | 元件測試：開著的寫「‹ 產線」連 `#/m/line`，已關的寫「‹ 已完成」連 `#/m/done`；在內容區第一個元素 |
| 讀取中、失敗、找不到 | 元件測試：四種情況各自的文字；失敗有重試且不寫「找不到」 |
| 桌面不動 | 現有桌面測試全數照舊通過；另加一條：寬度大於等於 640、網址 `#/m/task/<n>` 時不畫分頁列 |
| 請求預算 | 測試：開著的任務進頁，一段時間內 `fetch` 為 0 次；已關任務為 1 次（`/api/tasks/:n`），不隨時間增加；偽造計時器推進 60 秒仍不變。上限寫死，超過就紅 |
| 看得到的畫面 | 驗證站證據：視窗 390×844，從產線頁按一筆進來、展開三塊、很長的標題、已關任務從已完成頁進來、`#/m/task/99999` 找不到、關聯讀不到、返回連結。量可按的東西高度 |

## 10. Integration & Migration Notes

1. A 先合併。合併後路由在、頁是「建置中」，入口照舊開 GitHub，CI 綠，使用者看不到退步。
2. B 合併後入口才換。
3. 預覽的初始資料已有長標題、已關任務、關係讀不到的任務，這一筆不新增初始資料。

沒有資料遷移。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | R3.2 寫「只讀已經載入的任務與關聯」，但已關任務的內文與留言在精簡版裡是空的，要讀一次完整版 | 讀既有的 `GET /api/tasks/:n`，與電腦任務頁同一個路由；它是讀，不寫。第一屏不等它 | 讀這一次不算「已經載入」。廠主若要嚴格，已關任務的內文與留言就只能寫「到 GitHub 看」 |
| 2 | `task.line.stations[].comments` 只含歸到某一站的留言，不屬於任何一站的不在裡面 | 照 R2.3「各站上的留言」做 | 少看幾則。要全部就得新增 server 欄位，那是另一筆任務 |
| 3 | 留言是終端使用者寫的字 | 一律純文字畫，不解析 Markdown 或 HTML；測試守著 | 長文折行靠樣式，量測在驗證站 |
| 4 | `GithubLinks` 這個名字改了行為之後不再開 GitHub | 只改行為，不改檔名，避免擴大改動；留言寫在檔頭 | 名字誤導。要改名另開一筆 |
| 5 | 沒有輪詢：停在任務頁不會自己更新 | 沿用 `m-answer` 的做法，與 `mobile-nav` 第 8 節一致；手機頁內提示與自動更新是 #1607 的事 | 久停看到舊的 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1614 mobile-actions | 不是，只是改同一個檔案。它加 `m-new-task`、`m-dispatch` 兩個路由與各檔的 case；這一筆加 `m-task`，值不同、名字不同 | 不用等。檔案同處改動由合併時解衝突 |
| #1613 mobile-cards-refresh | 不是，只是改同一個檔案（`App.tsx` 的 `onMobileLive` 與兩頁的傳參、`mobile.css` 的卡片與橫幅樣式）。這一筆不動 `onMobileLive` | 不用等 |
| #1615 mobile-usage | 不是，只是改同一個檔案（`App.tsx` 的 `useUsage` 條件、`mobile.css` 的用量樣式），跟任務頁無關 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 第一屏五樣 | B |
| R1.2 沒有在等人 | B |
| R1.3 長標題折行 | B |
| R1.4 可按的東西不低於 44px | B |
| R2.1 三塊預設收起 | B |
| R2.2 各自展開 | B |
| R2.3 留言由舊到新 | B |
| R2.4 不顯示動作紀錄與 log | B |
| R2.5 GitHub 連結，新分頁 | B |
| R2.6 空的寫法 | B |
| R2.7 關聯讀不到 | B |
| R3.1 沒有改狀態的按鈕 | B |
| R3.2 不寫入 | B |
| R4.1 產線頁與已完成頁進任務頁 | B |
| R4.2 返回連結 | B |
| R4.3 頂端與分頁列、屬哪一格 | A |
| R4.4 寬度大於等於 640 不顯示 | A |
| R5.1 讀取中 | B |
| R5.2 失敗與重試 | B |
| R5.3 找不到 #編號 | B |
| R5.4 網址原字 | A（解析）、B（畫） |

驗收條件都對得到塊，塊也都對得到驗收條件。
