# 設計文件 — task-link-drawer

來源任務：#2323。需求見 `requirements.md`（已核准）。畫面見 `ui/drawer.html`。

## 1. Overview

任務內文與各站留言裡的任務連結，現在是 `#/task/<編號>` 的一般連結，一點整頁換掉。改成：點了開一個固定在右側的抽屜，抽屜裡畫那一筆的任務頁（電腦版用單欄，手機蓋滿），原本那一頁不動。

純前端改動，不動 server、不動 `src/shared/` 的型別、不新增 API 路由。資料都用 App 已經讀到的 `tasks`、`relations`；已關任務的完整版與規格，沿用任務頁現成的 `useFullTask`、`useSpec`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `#123` 與同 repo 的 `…/issues/123` 開抽屜 | 規格文件、證據文章、風險說明裡的連結（Requirement 1 第 6 條） |
| 抽屜裡再點連結換內容，一個歷史堆疊，不疊抽屜 | 其他 repo 的連結：照舊新分頁開 GitHub |
| 抽屜裡的步驟切換、規格分頁都留在抽屜裡，不動底下那一頁的網址 | 改整頁任務頁的三欄版面 |
| 手機：蓋滿、返回鍵關抽屜 | 抽屜開著時往左推開底下的頁面 |
| 抽屜裡動作按鈕照整頁能按 | 另開唯讀規則 |

## 3. Boundary Commitments

| Boundary | 內容 | 能獨立合併 |
|---|---|---|
| 1. 連結與抽屜骨架 | `taskLink.ts`、`TaskDrawerContext`、`TaskLinkDrawer`（標頭、上一筆、關閉、Esc）、`DrawerTask`（先直接放 `TaskPage`）、`Text` 的 `a` 接線、各站留言加 `taskLinks`、`App` 掛載 | 是。點連結開得了抽屜，內容是整頁版面，`npm test`、`npm run build` 綠 |
| 2. 抽屜裡的任務頁 | 單欄樣式、導覽隔離（`TaskNavContext`）、抽屜裡的任務連結攔截、讀取失敗／找不到／已關掉三種狀態 | 是，排在 1 之後。沒有它，抽屜點步驟會換掉底下那一頁 |
| 3. 手機版 | 蓋滿、返回鍵關抽屜（接 `useBackCloses`） | 是，排在 1 之後，與 2 互不依賴 |

2 與 3 都只改 1 新增的檔案與接線，所以都 `--blocked-by` 1。

## 4. Architecture

```mermaid
flowchart LR
  Link[Text 的連結] -- 編號 --> Ctx[TaskDrawerContext]
  Ctx -- stack --> Drawer[TaskLinkDrawer]
  Drawer --> Task[DrawerTask]
  Task --> Page[TaskPage]
  Page -- 換站 換任務 --> Nav[TaskNavContext]
  Nav -- 抽屜內 --> Ctx
  Drawer -- 手機 --> Back[useBackCloses]
```

| 節點 | 說明 |
|---|---|
| Text 的連結 | `taskLinks` 開著時，認得出任務連結就攔截點擊，呼叫 `open(編號)` |
| TaskDrawerContext | 持有 `stack`（顯示過的編號，最後一個是現在的）。`open`、`back`、`close`。沒有 Provider 時 `useTaskDrawer()` 回 `null`，連結照舊 |
| TaskLinkDrawer | 外殼：標頭一列、內容區。`stack` 空就不渲染 |
| DrawerTask | 讀 App 傳來的 `tasks` 等資料，畫 `TaskPage`。有自己的 `ReadyRegistry`，不影響底下那一頁的就緒判斷 |
| TaskNavContext | 任務頁要「換站、換回跟隨」時原本直接寫網址；改成問這個 context。預設還是寫網址，抽屜裡改成寫抽屜自己的狀態 |

**狀態只在記憶體裡，不寫網址、不寫 `localStorage`。** 重新整理就關掉抽屜，這是刻意的（Requirement 3 第 4 條）。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/taskDrawer/taskLink.ts` | 新增。判斷一個連結是不是這座工廠的任務連結 |
| `src/web/taskDrawer/TaskDrawerContext.tsx` | 新增。Provider、`useTaskDrawer`、`stack` 的規則 |
| `src/web/taskDrawer/TaskLinkDrawer.tsx` | 新增。外殼與標頭 |
| `src/web/taskDrawer/TaskLinkDrawer.module.css` | 新增。位置、寬度、動畫、單欄、手機蓋滿 |
| `src/web/taskDrawer/DrawerTask.tsx` | 新增。把 App 的資料接進 `TaskPage`，三種讀取狀態 |
| `src/web/taskDrawer/TaskNavContext.ts` | 新增（塊 2）。換站的出口 |
| `src/web/Text.tsx` | 改。`a` 元件在 `taskLinks` 開著時認得任務連結 |
| `src/web/task/stations/Ship.tsx` | 改。部署留言加 `taskLinks` |
| `src/web/line/StationPanel.tsx` | 改。兩處留言（第 90、193 行附近）加 `taskLinks` |
| `src/web/mobile/MobileAnswer.tsx` | 改。任務內文（第 178 行附近）加 `taskLinks` |
| `src/web/App.tsx` | 改。外層包 Provider、掛抽屜 |
| `src/web/task/TaskPage.tsx` | 改（塊 2）。接 `TaskNavContext`；抽屜裡加 `data-in-drawer` |
| `src/web/task/useFollow.ts` | 改（塊 2）。三處 `window.location.replace` 改成問 `TaskNavContext` |
| `src/web/task/stations/Spec.tsx` | 改（塊 2）。第 179 行寫網址那一處改成問 `TaskNavContext` |
| `src/web/overlayHistory.ts` | 不改。手機直接用 `useBackCloses` |
| `src/web/useIsMobile.ts` | 不改 |

`src/web/task/stations/Body.tsx` 與 `Triage.tsx` 的 `Text` 已經有 `taskLinks`，不用動。

沒有 `contract.json` 的改動：沒有新的預覽情境。預覽的初始資料（`seed/`）已有多筆互相提到的任務，不另加。

## 6. Components & Interfaces

### taskLink.ts — Full Block

碰到「哪些連結要攔截」，判錯就是把外部連結吃掉或把任務連結放走，所以寫完整。

| 項 | 內容 |
|---|---|
| 介面 | `taskNumberOfHref(href: string, repo: string): number \| null` |
| 認得 | `#/task/<N>`、`#/task/<N>/…`、`#/m/task/<N>`；`https://github.com/<repo>/issues/<N>`（repo 比對不分大小寫，可以帶 `/`、`?`、`#` 結尾） |
| 不認得 | 其他 repo；`/pull/<N>`（那是 PR，不是任務頁）；`<N>` 不是 1 到 9 位的正整數（同 `route.ts` 的 `taskNumber`）；`repo` 是空字串時的完整網址 |
| 回傳 | 編號，或 `null` |
| 邊界 | `repo` 還沒讀到（空字串）：只認 `#/…` 兩種，完整網址不認，照舊開 GitHub |

`remarkTaskLinks.ts` 不改：它已把純文字 `#123` 變成 `#/task/123`，GFM 的自動連結會把完整網址變成連結，兩者都在 `a` 元件由 `taskNumberOfHref` 判斷。

### TaskDrawerContext — Full Block

碰到歷史堆疊與關閉時機，規則多，所以寫完整。

| 項 | 內容 |
|---|---|
| Provider props | `repo: string`、`children` |
| 值 | `{ repo, current: number \| null, canBack: boolean, open(n), back(), close() }`；沒有 Provider 時 `useTaskDrawer()` 是 `null` |
| `stack` | `number[]`，只在記憶體 |
| `open(n)` | 抽屜沒開：`stack = [n]`。抽屜開著而 `n` 就是現在這一筆：什麼都不做。否則 `stack = [...stack, n]`（Requirement 3 第 1 條） |
| `back()` | `stack.length > 1` 時拿掉最後一個，一次一步；否則不動（第 2、3 條） |
| `close()` | `stack = []`，歷史全忘（第 4 條） |
| `canBack` | `stack.length > 1` |
| 邊界 | 連續按同一個連結不重複進堆疊；堆疊沒有上限，但每一筆只是一個數字 |

### TaskLinkDrawer — Full Block

碰到焦點與鍵盤、與底下那一頁共存，所以寫完整。

| 項 | 內容 |
|---|---|
| props | `tasks`、`relations`、`now`、`repo`、`pollAt`、`seedQuery`、`settled`、`onReread`，都是 `DrawerTask` 要的，由 App 傳入 |
| 外殼 | `<aside role="dialog" aria-label="任務 #N">`，沒有遮罩，不鎖住底下那一頁的捲動 |
| 位置與寬度 | `position: fixed; top: 0; right: 0; bottom: 0`；`width: min(480px, 100vw)`（Requirement 2 第 3 條畫面方案的 480，請廠主看過）。z-index 高於頂端那一條（100）、低於說明視窗（200）。手機版 `100vw`（Requirement 4 第 1 條） |
| 標頭一列 | 左到右：上一筆（`canBack` 為假時 `disabled`）、編號（等寬字，設計規範的 Code & Metadata）、標題（單行截斷，`title` 放全文）、開整頁、關閉。標題 `min-width: 0; flex: 1`，其餘 `flex: none`，關閉鈕才擠不出畫面（Requirement 2 第 1、2 條） |
| 標題來源 | `tasks.find(編號)?.title`；清單裡找不到就寫「#N」，不寫空字串 |
| 開整頁 | 先把網址換成 `#/task/N`（手機 `#/m/task/N`），再 `close()`（第 4 條）。順序不能反：手機 `useBackCloses` 看到網址已換成別的紀錄就不退歷史 |
| 關閉 | 關閉鈕與 Esc 都呼叫 `close()`。Esc 的 `keydown` 只在抽屜開著時掛，收起就卸。焦點回到剛才點的那個連結（Requirement 2 第 6 條） |
| 底下那一頁 | 不重掛、不重讀。抽屜是 App 外層的兄弟節點，不在任務頁或首頁的樹裡，所以那一頁的捲動位置與草稿不會被動到 |
| 動畫 | 同 `StationDrawer`：沒開不渲染，掛上後下一個影格加 `.open`；`prefers-reduced-motion: reduce` 時 `transition: none` |

### DrawerTask — Full Block

碰到讀取失敗、已關任務、動作按鈕，所以寫完整。

| 項 | 內容 |
|---|---|
| 做什麼 | 比 `App.tsx` 的 `TaskRoute` 少路由：同樣呼叫 `useSpec`、`useFullTask`、`useGlossary`，畫 `TaskPage`。`TaskRoute` 的共用部分抽成同一個函式，兩處用，不複製 |
| 外包 | 自己的 `ReadyRegistry`（`routeKey` 是 `drawer:<編號>`），任務頁裡的 `useReadyWhen` 登記在這裡，不影響底下那一頁 |
| key | 編號。換筆整個重掛，草稿與規格分頁都從頭 |
| 版面 | `TaskPage` 外包 `.drawerBody`；`.drawerBody :global(.three-col-body)` 改單欄，順序是 步驟列、摘要與描述（中欄）、目前與相關（右欄）。不顯示 `InfoToggle` 的收合按鈕，右欄直接接在後面（Requirement 2 第 3 條）。不改 `styles.css` 裡整頁的規則 |
| 動作按鈕 | 就是 `ActionDock` 等現成元件，不加任何判斷，行為與整頁相同（第 5 條）。送出後的重讀由 App 的輪詢帶進來 |
| 讀取失敗 | `full.state === "failed"`：寫 `full.reason` 與「重試」鈕（`full.retry`）。不畫成空的（第 7 條） |
| 找不到 | 清單裡沒有這一筆：寫「找不到 #N」與原因「清單裡沒有這一筆」，加「重試」鈕，呼叫 `onReread`（App 已有的重讀任務清單的那一個函式） |
| 已關掉 | `task.state === "closed"`：標頭下面寫「已關掉」，內容區不放 `ActionDock`、`SpecBar`（沒有要你做的事）。其餘唯讀內容照畫（第 8 條） |
| 讀取中 | 沿用 `TaskPage` 自己的骨架，不另做 |

欄位來源（畫面方案裡每一個欄位）：

| 畫面上的 | 從哪來 |
|---|---|
| 編號、標題 | `Task.number`、`Task.title`（已有，`src/shared/model.ts`） |
| 已關掉 | `Task.state`（已有，`"closed"`） |
| 摘要、描述、目前、相關 | 現成的 `TaskPage` 各區塊，不新增欄位 |
| 讀不到的原因 | `useFullTask` 的 `reason`（已有） |
| 上一筆可不可按 | `TaskDrawerContext.canBack`（新增，塊 1） |

### TaskNavContext — Full Block（塊 2）

碰到網址，漏一處就會換掉底下那一頁，所以寫完整。

| 項 | 內容 |
|---|---|
| 介面 | `TaskNav = { go(hash: string): void }`；預設值是 `{ go: (h) => window.location.replace(h) }` |
| 抽屜裡 | `DrawerTask` 提供另一個值：把 `hash`（`#/task/N`、`#/task/N/<站>`、`#/task/N/run/k`）用 `parseRoute` 解析。編號是現在這一筆：更新抽屜裡的 `{ station, run }` 狀態，傳給 `TaskPage` 的 `station`、`run`；編號是別筆：呼叫 `open(那一筆)` |
| 要改的呼叫點 | `useFollow` 三處（第 54、65、71 行）、`Spec.tsx` 第 179 行 |
| 抽屜裡的 `<a href="#/task/…">` | 抽屜內容區加一個點擊委派：點到 `a[href^="#/task/"]` 且沒按修飾鍵，就 `preventDefault` 後走 `TaskNav.go`。連結本身仍是 `<a href>`，按修飾鍵還是新分頁開（Requirement 1 第 5 條） |
| 不攔截 | 抽屜外的任何東西；`href` 是外部網址的連結 |
| 邊界 | `TaskPage` 在抽屜外時沒有 Provider，行為與現在完全一樣 |

### 手機版 — Summary Only（塊 3）

`TaskLinkDrawer` 在 `useIsMobile()` 為真時，呼叫 `useBackCloses(open, close, true)`，並讓外殼 `100vw`。`useBackCloses` 已有的規則剛好合 Requirement 4：開的時候多記一筆歷史；抽屜裡換內容不再記，所以連續點幾筆、按一次返回都是整個關掉（第 3 條）；用關閉鈕關掉時它自己退回那一筆，回上一頁的筆數與開之前一樣（第 4 條）。

手機版底下那一頁是只讀的 `MobileTask`，它把內文當純文字，沒有連結可點；入口是 `MobileAnswer` 的任務內文與電腦寬度下的各站留言。抽屜內容在手機寬度用單欄的 `TaskPage`，動作按鈕能按。

### Text 的連結 — Summary Only

`taskLinks` 開著、而 `useTaskDrawer()` 不是 `null` 時，`a` 元件問 `taskNumberOfHref(href, repo)`。得到編號就畫 `<a href=原 href onClick=…>`：沒有修飾鍵（Ctrl、Cmd、Shift、Alt）、滑鼠左鍵，才 `preventDefault` 並 `open(編號)`；否則放行。沒有編號就照舊。`taskLinks` 沒開的 `Text`（規格文件、證據、風險說明）完全不動，這就是 Requirement 1 第 6 條。

## 7. Data Models

沒有新的型別，也沒有新的資料來源。`stack` 是 `number[]`，只在記憶體。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant T as Text 的連結
  participant C as TaskDrawerContext
  participant D as TaskLinkDrawer
  U->>T: 點 #123
  T->>C: open(123)
  C->>D: stack 變成 [..., 123]
  D->>D: DrawerTask 畫 TaskPage
  U->>D: 點上一筆
  D->>C: back()
```

底下那一頁在這段時間沒有任何狀態變動。

### 被反覆叫的東西

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 點連結的處理 | 廠主每點一次 | 一個 `setState`，不讀檔、不請求 |
| 抽屜開著時的資料 | 沒有新的輪詢。跟著 App 既有的任務清單輪詢（每輪一次，不因抽屜多一次） | 抽屜讀同一份記憶體裡的 `tasks` |
| 開一筆 | 開或換筆時一次 | 最多：已關任務完整版 1 次（`useFullTask`，只有精簡版才讀）、規格 1 次（`useSpec`），加上任務頁各站自己現在就會讀的 |
| 計時器 | 沒有新增 | 抽屜不自己跑計時器；`now` 由 App 的時鐘傳入 |

乘起來：抽屜開著、什麼都不點的時候，比沒開多 0 個請求。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `taskLink.test.ts` | 認得與不認得的每一種（見 `taskNumberOfHref` 表）：同 repo 完整網址、別的 repo、`/pull/`、編號 `0`、`007`、十位數、`repo` 空字串 |
| `TaskDrawerContext.test.tsx` | `open` 同一筆不重複、`back` 一次一步、只剩一筆時 `canBack` 為假、`close` 後再 `open` 從新的一筆開始 |
| `Text` 測試 | 開著 `taskLinks` 的 `#123` 與同 repo 網址點了呼叫 `open`；Ctrl／Cmd／Shift／中鍵不呼叫；別的 repo 連結照舊 `target="_blank"`；沒開 `taskLinks`（規格、證據）不攔截；沒有 Provider 時照舊 |
| 各站接線 | Ship、StationPanel、MobileAnswer 的留言或內文裡的 `#123` 變成會開抽屜的連結 |
| `TaskLinkDrawer` 測試 | 標頭五樣都在；極長標題截斷、關閉鈕仍在、`title` 是全文；Esc 與關閉鈕關掉；開整頁換網址並關掉；底下那一頁的輸入框有字，開關抽屜後字還在 |
| `DrawerTask` 測試 | 讀取失敗寫原因與重試；找不到寫「找不到」與重試；已關掉寫「已關掉」且沒有動作按鈕；有動作按鈕的任務，按鈕能按 |
| 導覽隔離（塊 2） | 抽屜裡點步驟、規格分頁，`window.location.hash` 不變；抽屜裡點別筆任務連結，換內容不疊第二個抽屜、`canBack` 變真 |
| 手機版（塊 3） | 蓋滿；按返回只關抽屜；連點三筆再返回整個關掉；用關閉鈕關掉後 `history.length` 與開之前一樣 |
| **請求預算** | 開一筆抽屜後，用假計時器走 10 秒，新增的請求數是 0；開一筆的請求數不超過「直接開那一筆整頁」的請求數；關掉後再走 10 秒，是 0。寫死上限，超過就紅，跑在 `commands.test` |

沒有真瀏覽器才看得到的完成狀態以外的部分都有測試。畫面的樣子是驗證站的證據項目，見 `tasks.md`。

## 10. Integration & Migration Notes

先塊 1，再塊 2 與塊 3（互不依賴）。塊 1 合併後抽屜已經能用，只是裡面是整頁的三欄，而且點步驟會換掉底下那一頁的網址；塊 2 補上。為了不讓這段空窗上線太久，塊 2 緊接塊 1。

預覽用現有的 `seed/` 初始資料就看得到：內文互相提到的任務已經有，已關任務與讀不到的情境用 `seed/` 裡既有的任務編號與不存在的編號。

## 11. Open Questions / Risks

| 項 | 說明 |
|---|---|
| 抽屜寬度 480 | 方案的估計。請廠主看畫面時確認 |
| `onReread` 是哪一個函式 | 「找不到」的重試要接 App 已有的重讀清單函式。實作站在 `App.tsx` 找輪詢那一組提供的；找不到現成的，就寫「偏離原計畫」回報，不新增請求路由 |
| `ReadyRegistry` 巢狀 | 假設巢狀 Provider 會隔離登記。實作站先驗證；不能隔離，就在 `DrawerTask` 裡不登記 `useReadyWhen`（傳一個旗標）。這件事不改驗收條件 |
| `StationPanel` 現在還在不在畫面上 | `Now.tsx`、`StationTabs.tsx`、`LineView.tsx` 還在用它，所以照加。哪一天它們被拿掉，這一處自然消失 |
| 開整頁與手機歷史 | `useBackCloses` 的清理判斷「網址已換成別的紀錄就不退歷史」。測試要涵蓋這一條，否則手機按「開整頁」可能多退一步 |
| 抽屜裡再點抽屜外的元素 | 抽屜沒有遮罩，點底下那一頁的另一個連結會直接換堆疊，這是預期的 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2329 left-column-by-kind | 不是，只是改同一個檔案 `src/web/task/TaskPage.tsx`。對方改 `taskSteps` 的呼叫與「子任務」那一站；這一份加 `TaskNavContext` 的接線與 `data-in-drawer` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 點連結開右側抽屜，底下不換 | TaskDrawerContext、TaskLinkDrawer、Text 的連結 |
| R1.2 內文與各站留言的 `#123` 是連結 | Text 的連結（`Ship`、`StationPanel`、`MobileAnswer` 接線，`Body`、`Triage` 原有） |
| R1.3 同 repo 完整網址 | taskLink.ts、Text 的連結 |
| R1.4 別的 repo 照舊 | taskLink.ts、Text 的連結 |
| R1.5 修飾鍵開新分頁 | Text 的連結、TaskNavContext（抽屜裡的委派） |
| R1.6 規格與證據裡不開抽屜 | Text 的連結（沒開 `taskLinks` 不攔截） |
| R2.1 標頭五樣 | TaskLinkDrawer |
| R2.2 長標題截斷 | TaskLinkDrawer |
| R2.3 單欄、沒有導覽列 | DrawerTask |
| R2.4 開整頁 | TaskLinkDrawer |
| R2.5 動作按鈕能按 | DrawerTask、TaskNavContext |
| R2.6 關閉與 Esc，底下不變 | TaskLinkDrawer、TaskDrawerContext |
| R2.7 讀取失敗、找不到 | DrawerTask |
| R2.8 已關掉 | DrawerTask |
| R3.1 抽屜裡點連結換內容 | TaskDrawerContext、TaskNavContext |
| R3.2 上一筆 | TaskDrawerContext、TaskLinkDrawer |
| R3.3 只剩一筆停用 | TaskDrawerContext、TaskLinkDrawer |
| R3.4 關掉就忘 | TaskDrawerContext |
| R4.1 手機蓋滿 | TaskLinkDrawer |
| R4.2 返回只關抽屜 | 手機版 |
| R4.3 連點幾筆再返回整個關 | 手機版 |
| R4.4 關閉鈕關掉歷史筆數不變 | 手機版 |

每一塊也都對得到驗收條件：`taskLink.ts`（R1.3、R1.4）、`TaskDrawerContext`（R1.1、R2.6、R3）、`TaskLinkDrawer`（R2.1、R2.2、R2.4、R4.1）、`DrawerTask`（R2.3、R2.5、R2.7、R2.8）、`TaskNavContext`（R1.5、R2.5、R3.1）、手機版（R4）。沒有在做沒人要的東西。
