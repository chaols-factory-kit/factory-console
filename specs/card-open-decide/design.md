# 設計文件 — card-open-decide

## 1. Overview

任務卡片的去向由一個函式決定：待決定的到 `#/decide/<編號>`，其他的到 `#/task/<編號>`。產線圖、各站的框（抽屜）、手機清單三處用這個函式。待決定那一區與手機待決定本來就都是待決定的任務，整張卡改成連結，拿掉「決定」連結。`CONTEXT.md` 與測試跟著改。

沒有新畫面，卡片外觀不變。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一個判準函式，三處共用 | 新的按鈕 |
| 待決定那一區、手機待決定整張卡是連結 | 動 `#N` 引用連結、任務頁的「決定 →」、決定頁的「任務詳情」 |
| 卡片裡不出現巢狀連結 | 動「回電腦做」那一種卡（不能點） |
| `CONTEXT.md` 三節與測試改寫 | 動 `src/shared/` 的資料模型、server、API |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 卡片去向判準與地圖三處 | 新增判準函式；`MapCard`、`StationCard`、`TaskLink` 用它。對應測試 |
| 2 | 待決定區與手機待決定 | `WaitingList`、`MobileHome` 整張卡連結，拿掉「決定」連結與它的樣式。對應測試 |
| 3 | 名詞表 | `CONTEXT.md` 的「待決定」「各站的框」「手機待決定」 |

三塊互不引用對方新增的東西。第 3 塊描述第 1、2 塊的行為，所以排在它們之後。

## 4. Architecture

純前端變更，不碰資料、憑證、server。

判準與決定頁的佇列是同一批：`waitingTasks`（開著，而且 `place.state === "waiting"`）。決定頁的佇列（`src/web/decide/queue.ts`）、導覽數字、待決定區都用它，含異常框與審查停下來而被加進待決定的。新函式把這個條件抽成單一任務的判斷，`waitingTasks` 改用它，兩邊不會分叉。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/map/taskHref.ts` | 新增：`isWaitingTask`、`taskHref` | 1 |
| `src/web/map/PipelineMap.tsx` | `waitingTasks` 改用 `isWaitingTask` | 1 |
| `src/web/map/MapCard.tsx` | 兩處 `href` 改用 `taskHref` | 1 |
| `src/web/map/StationDrawer.tsx` | `StationCard` 的 `href` 改用 `taskHref` | 1 |
| `src/web/map/StationList.tsx` | `TaskLink` 的 `href` 改用 `taskHref` | 1 |
| `src/web/map/taskHref.test.ts` | 新增：判準與去向 | 1 |
| `src/web/standing/WaitingList.tsx` | `<article>` 改成整張卡的 `<a>`，拿掉 `.waiting-go` | 2 |
| `src/web/mobile/MobileHome.tsx` | 規格關卡、分辨站提問的卡改成整張卡的 `<a>`，拿掉 `.m-card-go` | 2 |
| `src/web/styles.css` | 拿掉 `.waiting-go` 與 `.waiting-foot .waiting-go`，補整張卡當連結的樣式（去底線、繼承色） | 2 |
| `src/web/mobile/mobile.css` | 拿掉 `.m-card-go`，補同上 | 2 |
| `src/web/standing/standing.test.tsx` | 改寫斷言「每張卡都有決定」的幾處 | 2 |
| `CONTEXT.md` | 改三節 | 3 |

地圖三處與待決定區、手機卡的既有測試若斷言了去向，跟著所屬那一塊改。

## 6. Components & Interfaces

### 6.1 `taskHref`（Full Block）

碰導覽，而且是三處共用的判準，所以寫清楚。

| | |
|---|---|
| `isWaitingTask(task: Task): boolean` | `task.state === "open" && task.place?.state === "waiting"`。跟現在 `waitingTasks` 的篩選條件一字不差 |
| `taskHref(task: Task): string` | `isWaitingTask(task)` 為真回 `#/decide/${task.number}`，否則回 `#/task/${task.number}` |

邊界條件：

| 情況 | 結果 |
|---|---|
| 關掉的任務（`place` 為 `null`） | `#/task/<n>` |
| 在「不處理」框 | 不是 `waiting`，`#/task/<n>` |
| 在異常框而待決定 | `#/decide/<n>`，跟決定頁佇列一致 |
| 排隊中、等別的任務（等待中） | 不是 `waiting`，`#/task/<n>` |

### 6.2 地圖三處（Summary Only）

`MapCard`、`StationCard`、`TaskLink` 只換 `href`，其他不動。等待中的卡片維持現在的結構：主體 `mc-main` 是連結，擋住者編號放在主體之外的兄弟元素，沒有巢狀連結（Requirement 4）。等待中不是待決定，主體連任務頁，擋住者各自連任務頁，與 Requirement 4 第 2 條相符。

畫面欄位：沒有新增欄位。卡上畫的編號、等級、等多久、標題都照舊，來源是既有的 `Task`。

### 6.3 `WaitingList` 的卡（Full Block）

碰整張卡的互動結構，寫清楚。

| | |
|---|---|
| 外層 | 現在的 `<article data-card …>` 改成 `<a data-card … href={taskHref(t)}>`，`className`、`data-handling-of`、`title` 照舊。這一區的卡全是待決定，結果一定是 `#/decide/<n>` |
| 內層 | 標頭、標題、在等什麼、關係那一行都是 `span` 與 `p`，沒有 `<a>`。`OfParent` 傳 `link={false}`，已經不輸出連結 |
| 拿掉 | `waiting-foot` 裡的「決定」連結。`waiting-rel` 留著 |
| 樣式 | `<a>` 當區塊顯示，文字色繼承，沒有底線；`:focus-visible` 照整張卡畫框 |

邊界條件：`<a>` 裡放 `<p>` 與 `<div>` 在 HTML 5 合法；不放互動元素（按鈕、輸入、連結）。標題是別人寫的文字，仍當文字節點放。

### 6.4 `MobileHome` 的卡（Full Block）

| | |
|---|---|
| `kind` 為 `spec-gate` 或 `triage-question` | 外層 `<a className="m-card" href={r.href} data-kind=…>`，`href` 沿用 `resolve` 回的手機規格頁、手機答覆頁。拿掉 `.m-card-go` |
| `kind` 為 `other` | 照舊 `<article className="m-card">`，寫「回電腦做」，不能點 |
| 內層 | `CardTitle`、`TaskHandlingNote` 沒有連結，不會巢狀 |

### 6.5 `CONTEXT.md`（Summary Only）

改「待決定」的「你該怎麼做」第 2 點、「各站的框」的點卡片去向一句、「手機待決定」的種類與「你該怎麼做」。名詞照現有的詞，不新增名詞。

### 6.6 測試（Summary Only）

見第 9 節。

## 7. Data Models

沒有新的資料。判準只讀 `Task.state` 與 `Task.place.state`。

## 8. System Flows

```mermaid
flowchart TD
  A[廠主點任務卡片] --> B{待決定?}
  B -->|是| C[決定頁]
  B -->|否| D[任務頁]
  C -->|任務詳情| D
  D -->|決定 →| C
```

| 節點 | 說明 |
|---|---|
| 待決定? | `isWaitingTask`，與決定頁佇列同一批 |
| 決定頁 → 任務頁 | 決定頁頭的「任務詳情」，不動 |
| 任務頁 → 決定頁 | 任務頁頂端的「決定 →」，不動 |

成本：判準是讀兩個欄位的純函式，每張卡每次畫面更新呼叫一次，沒有讀檔、沒有請求，沒有新的輪詢或計時器。不新增請求預算測試，因為沒有新的請求路徑。

## 9. Testing Strategy

| 層 | 驗什麼 |
|---|---|
| `taskHref.test.ts` | 第 6.1 節邊界表的每一列：待決定、異常框待決定、關掉、不處理、等待中；`waitingTasks` 與 `isWaitingTask` 同一批 |
| 地圖三處元件測試 | 待決定的卡 `href` 是 `#/decide/<n>`，其他是 `#/task/<n>`；等待中的卡沒有巢狀 `<a>`，擋住者編號仍連任務頁 |
| `standing.test.tsx` | 不再斷言每張卡有「決定」與 `.waiting-go`；改斷言每張卡本身是 `<a>`、`href` 是決定頁、沒有「決定」連結、卡裡沒有第二層 `<a>` |
| 手機待決定測試 | 規格關卡連手機規格頁，分辨站提問連手機答覆頁；「回電腦做」不是 `<a>`；沒有「決定」連結 |
| 名詞表 | 若有檢查 `CONTEXT.md` 的測試，跑過 |

## 10. Integration & Migration Notes

三塊互相獨立，第 1、2 塊可並行。第 3 塊等它們合併，名詞表才不會先寫了還沒發生的行為。沒有資料 migration，沒有合約變更，不動 `.factory/contract.json`。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 待決定區的 `<article>` 改成 `<a>` | 語意角色從文章變連結。既有測試若用 `article` 選取，要改成 `[data-card]`。已知 `standing.test.tsx` 用 `.waiting-go` 與 `[data-card]`，第 2 塊逐一查 |
| 輪播與 `HandlingTabs` | 卡由 `render` 回傳，只換元素種類，不影響 key 與順序 |

沒有未決定的事。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 產線圖待決定去決定頁 | 6.1、6.2（`MapCard`） |
| R1.2 抽屜待決定去決定頁 | 6.1、6.2（`StationCard`） |
| R1.3 手機清單待決定去決定頁 | 6.1、6.2（`TaskLink`） |
| R1.4 待決定區整張卡去決定頁 | 6.3 |
| R1.5 判準與決定頁佇列同一批 | 6.1、第 4 節 |
| R2.1 其他去任務頁 | 6.1、6.2 |
| R2.2 「決定 →」「任務詳情」維持原狀 | 第 2 節 Non-Goals，不動 |
| R2.3 `#N` 連結維持去任務頁 | 第 2 節 Non-Goals，不動 |
| R3.1 待決定區沒有「決定」連結 | 6.3 |
| R3.2 手機待決定沒有「決定」連結 | 6.4 |
| R3.3 不新增按鈕 | 6.3、6.4（只改元素種類） |
| R4.1 沒有巢狀連結 | 6.2、6.3、6.4 |
| R4.2 等待中主體連任務頁、擋住者各自連 | 6.2 |
| R5.1 規格關卡去手機規格頁 | 6.4 |
| R5.2 分辨站提問去手機答覆頁 | 6.4 |
| R5.3 回電腦做不能點 | 6.4 |
| R6.1 `CONTEXT.md` 三節 | 6.5 |
| R6.2 測試 | 6.6、第 9 節 |

6.1 到 6.6 每一塊都對到至少一條驗收條件。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1189 poll-countdown-bar | 不是，只是改同一個檔案 `src/web/styles.css`。它加 `.poll-bar`，這一筆拿掉 `.waiting-go` 並補整張卡當連結的樣式 | 不用等 |
| #1200 station-name-icon | 不是，只是改同一個檔案 `src/web/styles.css` 與 `src/web/mobile/MobileHome.tsx`。它加 `.station-name`，並把「分辨站的提問」換成站名元件；這一筆只改卡片外層元素與拿掉「決定」連結 | 不用等。同一段（`kindText` 與卡片）可能有文字衝突，由合併時解 |
