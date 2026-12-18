# 設計文件 — mobile-task-page-subtract

## 1. Overview

改 `specs/mobile-task-page/` 做的手機任務頁 `#/m/task/<編號>`。頂端多幾行，中間改成直的步驟列（內文加七站），點一站在它正下方展開，下面是子任務與擋住別人、決定。拿掉現有的「留言」與「關聯」區塊。畫面方案：`ui/mobile-task-stepper.html`。

**不新增 server 路由、不新增任何會改 GitHub 狀態的按鈕、不新增輪詢與計時器。** 路由 `m-task`、返回連結、讀取中、失敗、找不到、已關任務讀完整版（`useFullTask`）都照舊，不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 頂端、步驟列、一站展開、子任務、決定五塊 | 電腦版任務頁、`StepRail` 的畫法與行為 |
| 展開的一站用電腦版同一站的元件，內容一樣 | 動作紀錄、執行紀錄、標籤經過、這一站的目錄 |
| 各站留言放進各站 | 做決定的按鈕（`Ask`、`ActionDock`、`SpecBar`） |
| 等你決定的那一站有連到關卡頁的按鈕 | 展開哪一站寫進網址 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 頂端 | 頂端多等級、類型、誰處理、PR、被擋住、主任務連結、快取提醒、剛移走提醒、可按的狀態那一行；把規格清單與 `now` 接進 `MobileTask` | R1.1–R1.8、R6.1–R6.5 |
| B. 步驟列與展開的一站 | 直的步驟列、一次展開一站、各站內容、各站留言、規格連結、關卡頁按鈕；拿掉舊的「內文」與「留言」區塊 | R2.1–R2.10、R4.1–R4.3、R4.5、R5.1–R5.3、R7.3 |
| C. 子任務、擋住別人、決定 | 子任務區、擋住別人、決定區；拿掉舊的「關聯」區塊，關聯失敗的寫法 | R3.1–R3.7、R4.4 |

依賴順序：A 先。B、C 各自 `--blocked-by` A。B 與 C 改不同的新檔案，彼此不等。

每一塊合併後 CI 仍是綠的、使用者看到的沒有退步：A 只加頂端，舊的三個收合區塊還在；B 加步驟列並拿掉舊的「內文」與「留言」；C 加子任務與決定並拿掉舊的「關聯」。**誰加新的，誰拿掉它取代的舊的。**

## 4. Architecture

```mermaid
flowchart TB
  App[App 手機分支] --> MT[MobileTask]
  MT --> Head[MobileTaskHead]
  MT --> Stepper[MobileStepper]
  MT --> Lists[MobileTaskLists]
  Stepper --> Steps[taskSteps]
  Stepper --> Panel[各站內容 沿用電腦版元件]
  Stepper --> Gate[resolve 關卡頁連結]
  Lists --> Rel[relationOf]
```

| 元素 | 說明 |
|---|---|
| MobileTask | 排順序：返回、頂端、步驟列、子任務與擋住別人、決定。讀取中、失敗、找不到照舊 |
| MobileTaskHead（新） | 頂端。A |
| MobileStepper（新） | 步驟列加展開的一站。B |
| MobileTaskLists（新） | 子任務、擋住別人、決定。C |
| 步驟 | 用既有 `taskSteps`，濾掉 `spec-` 開頭的四步（內文加七站）。不另算狀態 |
| 憑證 | 前端沒有新增任何憑證。沒有新路由 |

步驟列的圓點、連接線、符號沿用 #1927：`.step-dot`、`.step-tab` 的樣式與 `StepRail` 的 `MARK`（要 export）。手機版自己是一個 `role="list"` 的清單，每一步一個 `button`，展開的內容放在那一步的 `li` 裡、按鈕之下，用 `aria-expanded` 與 `aria-controls`。不用 `tablist`，因為內容在步驟正下方，不是另一個面板。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/mobile/MobileTask.tsx` | 改。排順序；`TaskBody` 換成新的區塊；舊的三個 `details` 由 A、B、C 各拿掉自己取代的 | A、B、C |
| `src/web/mobile/MobileTaskHead.tsx` | 新 | A |
| `src/web/mobile/MobileTaskHead.test.tsx` | 新 | A |
| `src/web/mobile/MobileStepper.tsx` | 新 | B |
| `src/web/mobile/MobileStepper.test.tsx` | 新 | B |
| `src/web/mobile/MobileTaskLists.tsx` | 新 | C |
| `src/web/mobile/MobileTaskLists.test.tsx` | 新 | C |
| `src/web/mobile/MobileTask.test.tsx` | 改。舊區塊的斷言換成新的 | A、B、C |
| `src/web/mobile/MobileHome.tsx` | 改。`resolve` 加 `export`，不改行為 | B |
| `src/web/task/StepRail.tsx` | 改。`MARK` 加 `export`，不改行為 | B |
| `src/web/App.tsx` | 改。`MobileTask` 多傳 `specs`、`now`、`relation` | A |
| `src/web/mobile/mobile.css` | 改。頂端清單、步驟列、展開的一站、子任務區的樣式 | A、B、C |

`.factory/contract.json` 不改：沒有新的預覽情境。

## 6. Components & Interfaces

### A. 頂端 — Summary Only

`MobileTaskHead` 畫：編號與標題、狀態那一行（按了展開現在的站）、「在 GitHub 開啟」、主任務連結、快取提醒、剛移走提醒，再加一組小字清單：等級、類型、誰處理、PR、被擋住，各一行。電腦版的 `InfoRail`「這筆任務」那一區已經有同一組欄位，手機照它的字與取法。

| 欄位 | 從哪來 |
|---|---|
| 編號、標題 | `task.number`、`task.title`。編號用 `<code>`，標題折行不截斷 |
| 狀態那一行 | 既有 `statusLine(task, steps, current)`（`ThreeColHead.tsx`）。按了呼叫 `onStatus`，B 的步驟列展開 `current` |
| 在 GitHub 開啟 | 既有 `repo`。`repo` 空字串不畫 |
| 主任務連結 | 既有 `relationOf(relations, n).parent`，連 `#/m/task/<n>` |
| 快取提醒 | 既有 `CacheNote`（`task`、`now`、`onReloaded`） |
| 剛移走提醒 | 既有 `Moved`（`number`、`to`），條件照 `TaskPageBody` 的 `moved` |
| 等級 | `task.severity`，同現有 `SeverityRow`；空的寫「還沒有人標等級」 |
| 類型 | 既有 `kindName(task.kind_labels)`；空的寫「還沒分類」 |
| 誰處理 | 既有 `taskHandling(task, ctx)` 與 `HANDLING_NAME`，`ctx` 用 `useHandlingCtx(tasks, relations)` |
| PR | `task.pulls` 最後一筆開著的，沒有取最後一筆；寫「PR #n　CI …」，沒有寫「還沒有 PR」。**不放「卡住了，看合併佇列的經過」按鈕**（那會發請求，且是按鈕） |
| 被擋住 | `relationOf(...).blocked_by` 加 `blocked_by_unlisted`，每筆一個連結；沒有寫「沒有」；讀不到寫「讀不到：<原因>」（R3.6，這一行由 A 先畫、C 對它的測試補） |

`MobileTask` 現在收的 props 多三個：`specs: SpecRef[]`、`now: string`、`relation`（`RelationView | undefined`，供 `taskSteps` 找子任務）。`App.tsx` 手機分支已經有 `specs` 與 `now`，只是沒傳進來。

### B. 步驟列與展開的一站 — Full Block（碰多種做法、碰關卡的連結、要重用電腦版元件）

`MobileStepper({ task, tasks, steps, relation, relations, repo, specs, expanded, onToggle })`。`steps = taskSteps(task, parent, kids, null, now).filter(s => !s.key.startsWith("spec-"))`。第四個參數給 `null`：規格四步濾掉了，不用讀規格。

**一進頁面展開哪一站：** 等你決定的那一站（`stationStates(...).stations.find(s => s.status === "waiting")`），沒有就是 `states.current`；已關閉的任務是 `ship`。這個算法跟 `TaskPageBody` 的 `current` 一樣，抽成一個純函式 `initialStep(task, steps, states)` 放在 `MobileStepper.tsx`，不改 `TaskPage.tsx`。

**展開的 state：** 一個 `useState<StepKey | null>`。按另一步就換，按已展開的就設 `null`。不寫網址（廠主沒提）。`selectable` 為 `false` 的步驟 `aria-disabled`，按了不動，格子裡寫 `why`（`s.note` 或 `STATUS_NAME`），跟電腦版一樣。

**每一站展開什麼（沿用電腦版同一個元件）：**

| 步驟 | 內容 | 從哪來 |
|---|---|---|
| 內文 | `task.body` 當文字節點，保留換行；空的寫「沒有內文」 | `task.body`。不用 `Text`（它會解析 Markdown） |
| 分辨 | 判斷 | `Triage({ task, tasks, relation, relations })` |
| 規格 | 一個連結到 `#/m/spec/<名稱>`；沒有規格寫「這筆任務沒有規格」 | `specs.find(s => s.issue === task.number)`；連結的組法與 `MobileHome` 的 `resolve` 同一個（`encodeURIComponent(hit.name)`） |
| 實作 | PR | `Implement({ task, repo, detailCache })` |
| 審查 | 風險說明 | `Review({ task, waiting: false, login, repo })` |
| 驗證 | 證據 | `Verify({ task, waiting: false, login })` |
| 上線 | 合併與上線 | `Ship({ task, queueCache })` |

`waiting` 一律傳 `false`：那個旗標在電腦版是用來放核准按鈕與決定的版面。**不 import `Ask`、`ActionDock`、`SpecBar`、`StationFoot`、`FailedRunLink`、`RunView`、`RunRail`**（R4.1、R4.5）。`login` 取 `repo.split("/")[0]`，同 `TaskPageBody`。

**留言放各站：** 展開的內容之下，畫 `task.line.stations.find(s => keyOfStation(s.station) === 這一站)?.comments`，由舊到新（沿用 `sortedComments` 的排法，改成接一個站）；沒有就不畫。每一則：時間、全文純文字。**一則留言只出現一次：** `Triage` 與 `Ship` 面板自己已經畫了留言（`stations/Triage.tsx`、`stations/Ship.tsx`），這兩站下面不重畫；實作站要讀那兩個檔案，照它們實際畫的決定。測試守「每一則留言的字在整頁只出現一次」。

**關卡頁按鈕：** 展開的是等你決定的那一站，且 `resolve(task, specs)` 回的 `kind` 不是 `other`，就畫一個 `<a>`（外觀是按鈕）連到它的 `href`，字用 `kindText` 的那一句。`resolve` 與 `kindText` 從 `MobileHome.tsx` export。是 `other`（找不到關卡頁）就寫 `task.line.waiting` 的字（等什麼），不畫連結（R5.3）。不是等你決定的站不畫（R5.2）。這是 `<a>`，不是 `button`、不送出任何東西。

**正在跑：** 圓點用電腦版同一個 `MARK[running]` 加外框，與展開哪一步無關（R2.10）。

**可按的東西不低於 44px：** 每一步的 `button`、關卡頁按鈕、規格連結的 `min-height: 44px`。

邊界：

| 情況 | 行為 |
|---|---|
| 只有「內文」一步（任務沒有 `line`） | 不畫連接線，展開內文 |
| 已關閉任務，完整版還沒讀到 | 步驟列照 `useFullTask` 現有的做法：讀取中整塊換成讀取畫面，不畫步驟 |
| 展開的站內容讀取失敗（`Implement` 的 PR 細節、`Ship` 的合併佇列） | 各元件自己畫它的失敗，不改 |
| `repo` 空字串 | 審查與 GitHub 連結照元件現有的行為 |

### C. 子任務、擋住別人、決定 — Summary Only

`MobileTaskLists`：「子任務」區（每個一行，連 `#/m/task/<n>`；沒有寫「沒有子任務」），旁邊的「擋住別人」（`relationOf(...).blocks`，每筆一行），最後「決定（N）」用原生 `<details>`，預設收起，列 `task.decisions` 的「時間　做了什麼：結果」（同 `InfoRail`），沒有寫「沒有決定」。

| 欄位 | 從哪來 |
|---|---|
| 子任務 | `relationOf(relations, n).children`；標題從 `tasks` 找，找不到只寫 `#<n>` |
| 擋住別人 | `relationOf(...).blocks` |
| 決定 | `task.decisions`（`at`、`what`、`result`）。已關任務用完整版（`useFullTask` 的 `shown`） |
| 關聯讀不到 | `relationOf` 的 `status` 不是 `ok`：子任務區寫「讀不到：<原因>」（沒有原因寫「沒有原因文字」）；讀取中用 `SectionSkel` |

父任務、被擋住在頂端，這裡不再畫（R3.7）。`summary` 高度不低於 44px。

## 7. Data Models

沒有新資料與新型別。`MobileTaskProps` 多三個欄位（見 A）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant T as MobileTask
  participant P as 一站的元件
  participant S as 既有 API
  U->>T: 打開 #/m/task/n
  T-->>U: 頂端、步驟列、等你決定的那一站展開
  U->>T: 按另一站
  T->>P: 掛載那一站
  opt 實作或上線
    P->>S: 讀 PR 細節或合併佇列 既有路由
  end
  P-->>U: 內容
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 頂端、步驟列、子任務、決定 | 不自己打請求，不輪詢，不開計時器。`task` 或 `relations` 變才重畫 | 對記憶體裡的 `tasks` 找幾筆、排一次留言（`useMemo`） |
| 實作站展開 | 展開時一次，結果存在 ref，收起再展開不重讀 | 一個請求（PR 細節，`usePullDetail`，電腦版已有的路由） |
| 上線站展開 | 展開時一次，結果存在 ref | 一個請求（合併佇列，`useQueueTrail`，電腦版已有的路由） |
| 已關任務進頁 | 一次 | 一個請求（`GET /api/tasks/:n`，照舊） |

「畫面上的現在」（`now`）由 App 已有的時鐘傳進來，只給快取提醒與「跑了幾分鐘」用，這一塊不新開時鐘。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 頂端欄位 | 元件測試：編號、標題、狀態那一行、GitHub 連結、主任務連結（有才有）、五行小字清單；四個沒有值的各寫「還沒有人標等級」「還沒分類」「還沒有 PR」「沒有」；很長的標題完整出現 |
| 快取與剛移走提醒 | 元件測試：快取的任務有那一句；剛移走有那一句 |
| 步驟列 | 元件測試：「內文」加七站、沒有 `spec-` 開頭的步驟；每一步有 `.step-dot`；最後一步 `data-last`；不可選的 `aria-disabled`，按了不展開 |
| 預設展開 | 單元測試 `initialStep`：等你決定的站優先；沒有就現在的站；已關閉是 `ship` |
| 展開與收起 | 元件測試：按一步，它下面出現內容、原本展開的收起；再按收起；一次最多一個 `aria-expanded="true"` |
| 各站內容 | 元件測試：每一站展開後有電腦版同一元件的標記（`data-` 屬性）；內文空的寫「沒有內文」 |
| 留言 | 單元測試：兩站各幾則、時間交錯，各站只看到自己的、由舊到新；沒有留言的站不畫；每一則的字在整頁只出現一次（含 `Triage`、`Ship`） |
| 規格那一站 | 元件測試：有規格是一個連結，`href` 是 `#/m/spec/<名稱>`；沒有規格寫「這筆任務沒有規格」且沒有連結；頁內沒有規格文件的內文 |
| 關卡頁按鈕 | 元件測試：等你決定且能對到關卡頁，按鈕的 `href` 與同一筆在 `MobileHome` 卡片上的 `href` 相同；不是等你決定的站沒有；對不到寫等什麼、沒有連結 |
| 子任務與決定 | 元件測試：有子任務各一行可點；沒有寫「沒有子任務」；擋住別人各一行；決定預設不帶 `open`，標題有筆數，空的寫「沒有決定」 |
| 關聯失敗 | 元件測試：`unreadable` 與 `no-credential` 時，子任務區與被擋住那一行寫「讀不到」，不寫「沒有子任務」「沒有」 |
| 四種關聯各一處 | 元件測試：同一筆任務，父任務、子任務、被擋住、擋住別人的每個編號連結在整頁各只出現一次 |
| 拿掉的 | 元件測試：頁內沒有「動作紀錄」「執行紀錄」「標籤經過」「目錄」，沒有舊的「留言」「關聯」區塊；原始碼沒有 import `Ask`、`ActionDock`、`SpecBar`、`StationFoot`、`RunView`、`RunRail`、`FailedRunLink` |
| 唯讀 | 元件測試：頁內沒有 `form`、`textarea`、`button` 的文字含核准或退回；整頁的 `button` 只有步驟、重試與展開用的（不送出任何東西），沒有 POST |
| 純文字 | 元件測試：內文、留言、標題含 `<script>`、`<img onerror>` 字樣，畫出來是文字，DOM 裡沒有那些元素 |
| 返回與讀取 | 既有測試照舊綠：返回連結的兩種字、讀取中、失敗與重試、找不到 |
| 請求預算 | 測試：開著的任務進頁，一段時間內 `fetch` 為 0 次；展開實作與上線各 1 次，收起再展開不增加；已關任務進頁 1 次；偽造計時器推進 60 秒不增加。上限寫死，超過就紅。跑在 `checks.json` 的 `commands.test` |
| 桌面不動 | 現有桌面測試全數照舊通過；寬度大於等於 640 時網址 `#/m/task/<n>` 不畫手機任務頁 |
| 看得到的畫面 | 驗證站證據：視窗 390×844，一般進行中、等你決定（按鈕連到關卡頁）、很長的標題與很多子任務、快取提醒與剛移走、工人失敗的圓點、已關任務。量可按的東西高度 |

## 10. Integration & Migration Notes

1. A 先合併：頂端變多，舊的三個區塊還在。
2. B、C 任意順序合併：各自換掉它取代的那一個舊區塊。
3. 三塊都合併之後，手機任務頁才是廠主要的樣子。中間任何一個合併點使用者看到的都沒有少東西。
4. 預覽的初始資料已有等你決定的任務、已關任務、長標題與關係讀不到的任務，這一筆不新增初始資料。

沒有資料遷移。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | Requirement 2 第 5 條要跟電腦版同一站相同的內容，Requirement 6 第 5 條又說不新增請求。實作站與上線站在電腦版展開時各讀一次既有路由 | 當成「不新增路由、不輪詢、不在載入時讀」。展開那一站才讀一次，與電腦版同一個路由、同一個快取做法；請求預算測試守住上限 | 廠主若要嚴格零請求，這兩站要改寫成只畫已經載入的欄位，內容會比電腦版少 |
| 2 | 留言 `Triage`、`Ship` 面板自己已經畫了 | 這兩站不重畫，測試守每一則只出現一次 | 實作站要讀兩個檔案才知道畫到哪；沒讀會重複或漏 |
| 3 | 規格那一站只對 `issue === task.number` 找規格。子任務在電腦版會看到母任務的規格 | 沒找到就寫「這筆任務沒有規格」 | 子任務在手機上少看到母任務的規格連結。要的話另開一筆任務 |
| 4 | 「等你決定」那一站的判斷，電腦版有 `decisionQueue` 與關卡設定；手機沒有拿設定 | 只用 `stationStates` 的 `waiting`；審查或驗證關卡另靠 `gateKindOf`（`resolve` 已經用） | 待補充、待裁決這類沒有來源的，可能展開在現在的站而不是等的那一站，按鈕對不到時寫等什麼 |
| 5 | 沒有輪詢，停在任務頁不會自己更新 | 沿用現在的做法，不改 | 久停看到舊的 |
| 6 | 內文、留言、標題是別人寫的字 | 一律純文字，測試守著 | 長文折行靠樣式，量測在驗證站 |

## 跟別的規格重疊

`push-spec.sh` 會比對第 5 節的檔案清單與其他還沒做完的規格。它印出重疊的編號時，每一個編號在這裡補一列：

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| （尚無） | — | — |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1–R1.8 頂端 | A |
| R2.1 直的步驟列 | B |
| R2.2 預設展開 | B |
| R2.3、R2.4 展開與收起 | B |
| R2.5 同一站同樣內容 | B |
| R2.6 各站留言 | B |
| R2.7 不能展開的步驟 | B |
| R2.8 內文那一步 | B |
| R2.9 長字換行 | B |
| R2.10 正在跑的圓點 | B |
| R3.1–R3.3 子任務、擋住別人 | C |
| R3.4、R3.5 決定 | C |
| R3.6 關聯讀不到 | C（子任務區）、A（被擋住那一行） |
| R3.7 四種關聯各一處 | A（父任務、被擋住）、C（子任務、擋住別人） |
| R4.1 拿掉的欄 | B |
| R4.2、R4.3 規格只放連結 | B |
| R4.4 拿掉舊的留言與關聯 | B（留言）、C（關聯） |
| R4.5 沒有做決定的按鈕 | B |
| R5.1–R5.3 關卡頁按鈕 | B |
| R6.1–R6.3 返回、讀取、44px | A（沿用）、B、C |
| R6.4 寬度大於等於 640 | A（沿用，不動） |
| R6.5 不新增請求 | A、B（見 11 第 1 條） |
| R7.1、R7.2 不變量 | A、B、C（不新增按鈕、不持有憑證） |
| R7.3 純文字 | B |

驗收條件都對得到塊，塊也都對得到驗收條件。
