# 設計文件 — task-middle-column

## 1. Overview

任務頁中欄改成每一站只放那一站的結果。左欄依任務種類只列有的步驟。目錄從右欄搬到中欄左上角，變成浮動按鈕。每一站放什麼，以 `docs/design/task-middle-column/README.md` 為準，這一份只寫怎麼改程式。

做法是改現有的站元件，不新增頁面。手機版已經共用同一批站元件（`src/web/mobile/MobileStepper.tsx` 的 `StepContent`），所以站內容改一次，兩邊一起變。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 站元件拿掉重複的字、固定句子、標籤紀錄、決定過的 | 右欄的「決定」「標籤經過」（右欄只拿掉目錄） |
| 左欄依任務種類決定列哪些步驟 | 手機版的步驟列（Requirement 12 第 2 條） |
| 浮動目錄取代右欄目錄 | 待決定頁與其他用到同批元件的地方（Requirement 13） |
| 驗證縮圖列與燈箱共用更新日誌那一套 | 驗證找截圖與錄影的檔案清單修正（#2127） |
| 退回與跟隨的舊網址照舊能用 | 右欄寫錯誰決定的（#2120） |

## 3. Boundary Commitments

| # | Boundary | 管什麼 | 對到 |
|---|---|---|---|
| 1 | 步驟骨架與共用零件 | 任務種類判斷、左欄步驟、`ResultFold`（最新打開、以前收合）、`PrLine`（一行標頭）、`Text` 的 `#123` 連結 | Req 1、2、4 第 2 條 |
| 2 | 浮動目錄 | 中欄左上角按鈕、選單、右欄拿掉目錄 | Req 3、13 第 2 條 |
| 3 | 內文與分辨 | 內文那一步、分辨「結果」 | Req 4、5 |
| 4 | 規格 | 左欄規格四份、中欄單份、畫面方案、底部一列、舊網址與跟隨 | Req 6、11 |
| 5 | 實作與子任務清單 | 實作一行加說明、主任務子任務清單 | Req 7、8 第 1、2 條 |
| 6 | 審查 | 一行、看 diff、風險說明、底部按鈕 | Req 8 第 3 至 7 條 |
| 7 | 驗證 | 一行、縮圖列、證據全文、底部按鈕 | Req 9 |
| 8 | 上線 | 部署結果、合併佇列收合 | Req 10 |
| 9 | 手機版 | 手機各站內容、手機浮動目錄 | Req 12 |

順序：1 先做。2 到 8 都等 1。7 另外等 #2127。9 最後，等 2 到 8。

## 4. Architecture

```mermaid
flowchart LR
  TP[TaskPage] --> SR[左欄 StepRail]
  TP --> MID[中欄 ReadingScope]
  TP --> IR[右欄 InfoRail]
  MID --> ST[各站元件]
  MID --> FT[浮動目錄]
  ST --> RF[ResultFold]
  ST --> PL[PrLine]
  MOB[手機 StepContent] --> ST
```

| 部分 | 說明 |
|---|---|
| `TaskPage` | 不變：算出選中的步驟，交給站元件 |
| 站元件 | 每站一個，電腦與手機共用 |
| `FloatingToc` | 掛在 `ReadingScope` 裡，吃 `useReadingToc` 已經算好的標題 |
| `InfoRail` | 拿掉目錄那一段 |

不新增 API。資料全部來自任務、規格、PR 細節（`usePullDetail`）、證據清單（既有的 `/api/pulls/:n/evidence-index`）。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/taskKind.ts` | 新增：判斷主任務、子任務、簡單、還不知道 | 1 |
| `src/web/task/steps.ts` | 改：`taskSteps` 依種類列步驟 | 1 |
| `src/web/task/ResultFold.tsx` | 新增：一串結果，最新打開、以前收合 | 1 |
| `src/web/task/PrLine.tsx` | 新增：一行標頭（編號、版本、時間、看 diff） | 1 |
| `src/web/Text.tsx` | 改：加選填的 `taskLinks`，打開才把 `#123` 變連結 | 1 |
| `src/web/task/ReadingToc.tsx` | 改：變成浮動按鈕與選單 | 2 |
| `src/web/task/TaskPage.tsx` | 改：目錄掛在中欄；步驟與種類；規格網址 | 1、2、4 |
| `src/web/task/InfoRail.tsx` | 改：拿掉目錄 | 2 |
| `src/web/task/stations/Body.tsx` | 新增：內文那一步 | 3 |
| `src/web/task/stations/Triage.tsx` | 改：只放結果 | 3 |
| `src/web/task/stations/Spec.tsx` | 改：單份內容、拿掉分頁與決定過的 | 4 |
| `src/web/task/stations/SpecBar.tsx` | 改：底部一列寫「需求與畫面：待核准」 | 4 |
| `src/web/docs/SpecDocs.tsx` | 改：任務頁用單份模式，不畫分頁（其他呼叫端維持） | 4 |
| `src/web/task/stepHref.ts` | 改：舊網址 `spec` 的解析 | 4 |
| `src/web/task/useFollow.ts` | 改：跟隨到規格時選那一份 | 4 |
| `src/web/task/stations/Implement.tsx` | 改：一行、說明全文、檔案收合 | 5 |
| `src/web/task/SubtaskList.tsx` | 改：序號、名稱、編號、現在在哪一站，不寫「塊」 | 5 |
| `src/web/task/subtaskRows.ts` | 改：名稱去掉 A、B 前綴 | 5 |
| `src/web/task/stations/Review.tsx` | 改 | 6 |
| `src/web/task/ActionDock.tsx` | 改：電腦版審查補「看過了」與「退回」 | 6 |
| `src/web/task/stations/Verify.tsx` | 改 | 7 |
| `src/web/task/stations/VerifyThumbs.tsx` | 新增：把證據清單接到縮圖列與燈箱 | 7 |
| `src/web/task/stations/Ship.tsx` | 改 | 8 |
| `src/web/mobile/MobileStepper.tsx` | 改：`StepContent` 用新的站內容 | 9 |
| `src/web/mobile/MobileTask.tsx` | 改：放手機浮動目錄 | 9 |
| `src/web/styles.css` | 改：浮動目錄、一行標頭、子任務列的樣式 | 2、5、6 |

## 6. Components & Interfaces

### 6.1 步驟骨架與共用零件（Full Block）

`taskKind(task, parent, kids)` 回 `"parent" | "child" | "simple" | "unknown"`。

| 結果 | 判法 | 資料來源 |
|---|---|---|
| `child` | `parent !== null`。關係還沒讀到時不知道，回 `unknown` | `RelationView.parent`（既有） |
| `parent` | 有子任務，或貼著 `fac-needs-spec`，或規格站走過 | `RelationView.children`、`Task.status_labels`、`StationView.visited` |
| `simple` | 實作走過而規格沒走過，或貼著 `fac-ready` 且不是子任務 | `Task.status_labels`、`StationView.visited` |
| `unknown` | 以上都不是，分辨還沒結束 | |

`taskSteps` 依種類列：`parent` 是內文、分辨、規格、子任務、上線；`child` 是內文、實作、審查、驗證、上線；`simple` 是全部，規格寫「跳過」；`unknown` 照現在全部。**走過的步驟一律列**，就算這種任務本來沒有。主任務的「子任務」取代實作、審查、驗證三步；它是新的 `StepKey`（`"subtasks"`），能點，不屬於任何站。

介面細節：

| 項目 | 規則 |
|---|---|
| `ResultFold` | 收一串結果（新到舊），第一個打開，其餘用 `<details>` 收合。只有一個時直接打開，不畫收合框 |
| `PrLine` | 收 `pull`、`version`、`at`、`repo`，畫一行；`showDiff` 為真時右邊畫「看 diff」，連 `https://github.com/<repo>/pull/<n>/files`，新分頁開 |
| `Text` 的 `taskLinks` | 預設不開。開了，內文裡 `#123` 變成 `#/task/123` 的連結。待決定頁等其他呼叫端不傳，維持現狀（Req 13 第 1 條） |

`Text` 把字當 Markdown 處理，`#123` 的轉換只在純文字節點上做，不碰程式碼區塊與既有連結。

### 6.2 浮動目錄（Full Block）

| 項目 | 規則 |
|---|---|
| 位置 | 掛在 `ReadingScope` 裡，`position: sticky; top: 0`，在中欄左上角。電腦與手機同一個元件 |
| 外觀 | 前面帶點的三條線圖示。`aria-label="目錄"`、`title="目錄"`，畫面不寫字 |
| 透明度 | 平常 `opacity: 0.7`；`:hover`、`:active`、選單開著為 1 |
| 出現條件 | 目前選中的步驟是內文、需求、設計、實作、審查，而且 `items.length >= MIN_TOC_ITEMS`（3） |
| 選單 | 點才開。標出 `activeId`。點一項呼叫 `toc.jump` 後關閉。點外面或 `Esc` 關閉。比畫面長就 `overflow: auto` 加 `max-height` |
| 手機 | 選單從底部滑上來（CSS transform，沒有動畫庫） |
| 讓位 | 中欄窄到按鈕會壓到字時，文章加左邊距。用 CSS 容器查詢，不用 JS 量 |
| 標題範圍 | 只列文章自己的標題：站元件的區塊名不用 `h1` 到 `h4`，改用有樣式的 `div`；收合的 `<details>` 裡的標題排除 |

`useReadingToc` 不改：它已經只讀 `ReadingScope` 裡的標題，且一個畫面最多重算一次。要新增的只有「排除收合內容」，在 `readItems` 裡略過 `details:not([open])` 底下的標題。

### 6.3 內文與分辨（Summary Only）

內文那一步：`Body` 顯示 `task.body`，開 `taskLinks`。子任務在上面多一行「看主任務的規格」，連 `#/task/<主任務>/spec/requirements`；主任務編號來自 `RelationView.parent`。

分辨：標題「結果」（Req 5 第 1 條）。路線說明是分辨站最新一則非冒充的留言（`StationView.comments`，既有的過濾照舊）；類型用 `kindName(task.kind_labels)`（既有）。更早的留言當「問過的問題」收合。沒有留言寫「還沒有結果」。等你回答時，`Ask` 的問題、選項、回答框放在最上面，「送回分辨」與「判定不做」縮小放下面。拿掉描述、相關、類型與等級。

### 6.4 規格（Full Block）

| 項目 | 規則 |
|---|---|
| 左欄 | 「規格」是標題，只寫狀態，不能點。底下四份各自能點，寫已核准、等你核准或還沒寫。狀態來自 `gateStates(feature)`（既有） |
| 中欄 | 只放被點的那一份。`SpecDocs` 加 `tabs={false}`，任務頁傳 false，其他呼叫端不傳 |
| 需求與設計 | `file.content` 全文，`Text spec` 照舊 |
| 畫面 | 用方案伺服器：`GET /api/specs/:feature/plans`（既有）回方案清單與來源，畫面把每個方案放進 `<iframe>`，來源是它給的 `origin`。方案有好幾個時用按鈕切換。核准之後也要看得到，所以不能沿用只在等需求核准時才出現的 `AnnotateEntry` 條件 |
| 拆單 | 一塊一列，展開的細節用 `Text spec` 排版，不用 `<pre>` |
| 底部 | 需求與畫面等核准時，`SpecBar` 寫一行「需求與畫面：待核准」。畫面方案跟需求一起核准 |
| 拿掉 | 「問你什麼」、決定過的、分頁 |

舊網址與跟隨：

| 情況 | 開哪一份 |
|---|---|
| `#/task/<n>/spec` | `approvableGate(feature)`（既有）；沒有就需求 |
| 跟隨走到規格 | 正在寫（`generated` 為假的第一份）或等你核准的那一份 |
| 一份都還沒寫 | 需求，內文寫「還沒寫」 |
| 工人失敗、規格站有執行紀錄 | `FailedRunLink` 放在正在寫的那一份上面 |

### 6.5 實作與子任務清單（Full Block）

實作：最上面是退回原因（有才畫，`PullDetail.change_request`，既有）。接著 `PrLine` 風格的一行：`PR #n`、`PR_STATE[p.state]`、`CI_STATE[p.ci]`（兩個都既有）。接著 `PullDetail.body` 全文（`Text pull`）。最下面 `PullDetail.files` 收合。好幾個 PR 用 `ResultFold`，只開最新。

子任務清單：每塊一列，`<序號>　<名稱>　#<編號>`，右邊現在在哪一站。序號是列的順序。名稱去掉前面的「A、」「B、」之類，只在顯示時去，GitHub 標題不動。畫面不寫「塊」，所以 `subtask-block` 的「第 N 塊」改成序號。

### 6.6 審查（Full Block）

| 項目 | 規則與來源 |
|---|---|
| 一行 | `PrLine`：`PullRequest.number`、`Round.commit`（審查的版本）、`PullNote.at`，`showDiff` 永遠為真 |
| 逐行讀提示 | `task.severity.level === "major"`（既有判法）才多一條「這一筆要逐行讀 diff」 |
| 風險說明 | `Round.risk_note.body` 全文，用 `ResultFold` 排：最新打開、以前收合。多個 PR 時每個 PR 一組 |
| 底部 | 等你決定時畫「看過了」與「退回」。電腦版現在沒有，`ActionDock` 補上，按下去送的事件與手機版同一個 |
| 拿掉 | 送出評論、整段 diff 的文字、重複的風險說明、`Ask`、`Decided` |

「看過了」與「退回」送的是既有的審查決定事件，這一塊只接按鈕，不新增事件種類。

### 6.7 驗證（Full Block）

| 項目 | 規則與來源 |
|---|---|
| 一行 | `PrLine`：`PullRequest.number`、`Round.commit`、「看 diff」 |
| 縮圖列 | `VerifyThumbs` 讀 `EvidenceIndexResponse.files`（既有的 `/api/pulls/:n/evidence-index`），轉成 `EvidenceRef[]`（`pull` 是 PR 編號、`path` 是 `name`），交給 `Thumbs` 與 `Lightbox`（更新日誌那一套，不複製）。當初的方案圖也在清單裡就一起列 |
| 證據全文 | `Round.evidence.body`，`ResultFold`，以前的收合。舊輪不請求檔案，照舊寫「檔案沒有留下來」 |
| 底部 | 等你決定時「合併」與「退回」 |
| 拿掉 | `Ask`、`Decided`、重複的檔案清單 |

這一塊等 #2127：它改證據清單怎麼找檔案，這一塊只吃清單，不改找法。

### 6.8 上線（Summary Only）

部署結果放最上面，是上線站最新的非冒充留言全文。合併佇列用既有 `useQueueTrail` 與 `QueueTrail`，放進 `<details>`；`prStuck(task, pull)`（既有，在 `InfoRail.tsx`）為真時 `open`。還沒上線只寫「還沒上線」，不畫佇列。

### 6.9 手機版（Summary Only）

`StepContent` 改叫新的站內容，留言區 `StepComments` 拿掉（站元件自己放全文）。手機的規格步驟照舊是連結，不搬單份內容。步驟列不動。手機也掛 `FloatingToc`。

### 6.10 畫面上每個欄位從哪裡來（4.4）

| 畫面欄位 | 來源 |
|---|---|
| 左欄各步驟、狀態字 | `taskSteps` 輸出的 `Step`（既有型別，加 `subtasks`） |
| 規格四份的狀態 | `gateStates(feature)` |
| 分辨的路線說明、問過的問題 | `StationView.comments`（既有） |
| 類型（中文） | `kindName(task.kind_labels)` |
| 實作的 PR 編號、狀態、CI | `PullRequest.number`、`state`、`ci` |
| 實作的說明、檔案、退回原因 | `PullDetail.body`、`files`、`change_request` |
| 子任務序號、名稱、編號、站 | `subtaskRows` 的 `SubtaskRow`（`block`、`name`、`number`、`where`） |
| 審查與驗證的版本、時間、全文 | `Round.commit`、`PullNote.at`、`risk_note.body`、`evidence.body` |
| 驗證縮圖 | `EvidenceIndexResponse.files` |
| 上線的部署結果 | 上線站 `StationView.comments` |
| 難撤銷 × 大範圍 | `task.severity.level` |

沒有需要新增的欄位或介面。

## 7. Data Models

不新增資料模型。只新增前端型別：`StepKey` 多一個 `"subtasks"`，`taskKind` 的回傳型別。

## 8. System Flows

一般一次畫面：`TaskPage` 算 `taskSteps`，選中一步，掛對應站元件；站元件讀既有資料畫出來；`ReadingScope` 裡的標題交給 `useReadingToc`，`FloatingToc` 依標題數決定出不出現。

**會反覆跑的東西（4.6）：**

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 目錄重算 | 中欄 DOM 有變動時，一個畫面最多一次 | 讀一個容器裡的標題，不發請求 |
| 目前讀到哪 | 標題進出視窗上段時 | 比對標題位置，不發請求 |
| 驗證縮圖 | 進驗證那一步時，每個 PR 一次，不跟輪詢 | 一個請求 `/api/pulls/:n/evidence-index` |
| 子任務清單 | 跟既有輪詢，不新增 | 讀已經有的資料 |
| `taskKind` | 每次畫面算 | 純函式，看幾個欄位 |

這一筆不新增輪詢與計時器。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `taskKind` 四種結果與 `taskSteps` 的步驟 | 單元測試，涵蓋：主任務、子任務（關係還沒讀到）、簡單任務跳過規格、走過的步驟一律列、`unknown` 全部顯示 |
| 子任務清單名稱 | 「A、」「B、」去掉、不寫「塊」、GitHub 標題不變 |
| 浮動目錄 | 三個標題以下不出現、點一項捲過去並關閉、Esc 與點外面關閉、不列收合內容與區塊名、70% 與 hover |
| 各站拿掉了什麼 | 站元件測試：沒有「問你什麼」、標籤紀錄、決定過的；全文照原樣 |
| 舊網址 | `#/task/<n>/spec` 開等你核准的那份，沒有就需求；跟隨走到規格；一份都沒寫 |
| 審查與驗證底部按鈕 | 電腦版等你決定時有「看過了」「退回」「合併」 |
| 手機版 | `StepContent` 與電腦版放同樣的內容；步驟列不變 |
| 請求預算 | 進驗證一步，`evidence-index` 在一段時間內最多一次每個 PR；進實作一步，PR 細節最多一次。上限寫死在測試裡，跑在 `commands.test` |
| 別處不變 | 待決定頁用 `Text` 時 `#123` 不變成連結 |

## 10. Integration & Migration Notes

上線順序就是第 3 節的順序。1 合併之後，2 到 6、8 可以並行。7 等 #2127。9 最後。每一塊合併後現有測試仍綠：新零件先加、舊零件到各塊才換。

資料不遷移。舊網址不變。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 畫面方案的顯示 | 方案是帶互動的 HTML，控制台的內容安全政策不准內嵌腳本。這一份設計用既有的方案伺服器（另一個埠），已經有 `frame-src`。核准之後它是否還讀得到方案、`AnnotateEntry` 現在只在等需求核准時出現，實作時要確認；不行就在第 4 塊補一個只讀的出口 |
| 「問過的問題」怎麼認 | 資料裡沒有「問題」的標記。這一份照「分辨站最新一則以前的留言」處理。認錯的話只是收合裡多放一則，好撤銷 |
| 「當初的方案圖」在哪 | 假設它在證據清單裡。不在的話驗證縮圖列少了它，第 7 塊要回報 |
| 手機規格 | 手機的規格步驟仍是連結。Req 12 第 1 條對規格的解讀是「連到的那一頁內容一樣」 |
| 簡單任務判斷 | `taskKind` 靠標籤與走過的站推。分辨站改標籤寫法時要一起看 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2103 closed-task-fresh-read | 不是，只是改同一個檔案 `src/web/task/TaskPage.tsx`。對方拿掉 `fresh` 狀態與 `onReloaded`，這一份改步驟與目錄的掛法，沒有加同一個東西 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1 第 1 至 5 條 | 6.1 `ResultFold`、各站元件（6.3 至 6.8） |
| Req 2 第 1 至 7 條 | 6.1 `taskKind`、`taskSteps` |
| Req 3 第 1 至 12 條 | 6.2 |
| Req 4 第 1 至 3 條 | 6.1 `Text` 的 `taskLinks`、6.3 |
| Req 5 第 1 至 5 條 | 6.3 |
| Req 6 第 1 至 7 條 | 6.4 |
| Req 7 第 1 至 5 條 | 6.5 |
| Req 8 第 1、2 條 | 6.5 |
| Req 8 第 3 至 7 條 | 6.6 |
| Req 9 第 1 至 4 條 | 6.7 |
| Req 10 第 1 至 3 條 | 6.8 |
| Req 11 第 1 至 4 條 | 6.4 舊網址與跟隨 |
| Req 12 第 1 至 3 條 | 6.9 |
| Req 13 第 1 條 | 6.1 `Text` 預設不開、6.4 `SpecDocs` 預設不變 |
| Req 13 第 2 條 | 6.2 `InfoRail` 只拿掉目錄 |

塊對得到驗收條件：第 3 節九塊各自對到上表，沒有多出來的塊。
