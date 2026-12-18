# 技術設計 — task-head-stepper

## 1. Overview

三處顯示改動，只動前端，不動 server、GitHub、API：

1. 標題列改成「主任務 / 子任務」同一行，編號是小標籤，GitHub 圖示在標題右邊。電腦版任務頁、決定頁、手機版任務頁共用同一個新元件。
2. 左欄 stepper 每一格的 padding 改成上下 8、左右 10，主線跟著右移。
3. 規格底下的子站線改成圓角 L，整排往右推。

畫面稿 `docs/design/task-head-stepper/mock.html` 是原稿，名分照做；下面的數值從它抄。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 新元件 `CrumbTitle`，三個頁面共用 | 改 `subtaskView` 的規則、`TitleIndex`、關係讀取 |
| 刪掉 `ParentLine`；`TitleLine` 與 `OfParent` 的 `of #N` 寫法其他地方還用，不動 | 首頁、鈴鐺、已完成頁的 `of #N`（requirements 範圍不包含） |
| `StepRail` 的 CSS 改 padding 與 L | 改圓點顏色、圖示、文字、狀態規則 |
| 手機版 GitHub 連結改成圖示 | 新增按鈕、路由、API、初始資料欄位 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 1. 標題列元件與電腦版任務頁 | 新元件 `CrumbTitle` 與樣式，`ThreeColHead` 改用它並把 GitHub 圖示放進標題行，刪 `ParentLine` 與它的樣式、測試改寫 |
| 2. 決定頁與手機版任務頁採用 | `decide/Header.tsx` 的標題換成 `CrumbTitle`，`MobileTaskHead` 換標題、GitHub 改圖示、拿掉「主任務：#M」 |
| 3. 左欄 stepper 的 padding 與子站 L | 只改 `styles.css` 裡 `.step-tab`、`.line-tab.step-tab`、`.step-tab-doc` 那幾條規則與對應測試 |

順序：2 等 1（要用它的元件）。3 跟 1、2 沒有引用關係，可並行。

每一塊合併後 CI 都綠：1 同時改測試；2 只換呼叫端；3 是樣式。

## 4. Architecture

`SubtaskProvider` 已經包住電腦版與手機版全部路由（`App.tsx`），所以三個頁面都能用 `useSubtask`。`CrumbTitle` 自己呼叫它，呼叫端只給 `number`、`title`。

不是子任務、關係還沒讀到或讀不到、主任務不在清單，`subtaskView` 都回 `of: null` 與原標題，所以 Requirement 1 第 11、12 條由它保證，不另寫判斷。

標題行的版面：一個 flex 容器，裡面是「標題段」與 GitHub 圖示。標題段內是「主任務段 / 斜線 / 這一筆段」。主任務段 `flex-shrink` 很大、有最小寬，所以窄欄先截它；編號標籤 `flex: none` 不截。

兩處既有樣式要注意：`.heading-title:has(> .title-line)` 是決定頁給舊標題行用的，換掉之後那條規則不再有對象，一起拿掉。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/CrumbTitle.tsx` | 新增：標題列元件（Boundary 1） |
| `src/web/task/ThreeColHead.tsx` | 改：用 `CrumbTitle`，GitHub 圖示放進標題行，「前往目前位置」留下一行（Boundary 1） |
| `src/web/task/ParentLine.tsx` | 刪（Boundary 1） |
| `src/web/styles.css` | 改：加 `.crumb*`，刪 `.parent-line*` 與 `.heading-title:has(> .title-line)`（Boundary 1）；改 `.step-tab` 一族（Boundary 3）。同一個檔案，兩塊改的是不同規則 |
| `src/web/task/TaskPage.test.tsx` | 改：`.parent-line` 的測試改查 `.crumb`；stepper 的測試跟著 padding 改（Boundary 1、3） |
| `src/web/task/CrumbTitle.test.tsx` | 新增：元件單元測試（Boundary 1） |
| `src/web/decide/Header.tsx` | 改：標題換 `CrumbTitle`（Boundary 2） |
| `src/web/relations/TitleLine.tsx`、`TitleLine.test.tsx` | 刪，沒有呼叫端了（Boundary 2） |
| `src/web/mobile/MobileTaskHead.tsx` | 改（Boundary 2） |
| `src/web/mobile/mobile.css` | 改：標題行與 GitHub 圖示的點擊範圍（Boundary 2） |
| `src/web/mobile/MobileSubtask.test.tsx`、`MobileTask.test.tsx` | 改：「主任務：#M」的斷言換成新寫法（Boundary 2） |
| `.factory/contract.json` | 改：`allowance` 裡的 `.parent-line` 換成 `.crumb-parent`，理由不變（關係分批讀回來，截圖時間點不同）。Boundary 1 做，任務內文要寫明 |
| `src/web/map/mapLayoutStyles.test.ts`、`clickableHover.test.ts` | 若查 `.parent-line` 或 `.title-line` 的選擇器，跟著改（Boundary 1、2） |

## 6. Components & Interfaces

### 6.1 CrumbTitle（Full Block：碰判斷、連結、使用者寫的字）

```
CrumbTitle({ number, title, github? }): ReactNode
// github?: { href: string }  只有電腦版任務頁與手機版傳；決定頁不傳
```

內部 `useSubtask({ number, title })` 拿 `SubtaskView`。

| 畫面欄位 | 從哪來 |
|---|---|
| 這一筆的編號標籤 | `number`（props），不帶 `#`，紫色 |
| 這一筆的標題 | `view.shown`（`SubtaskView`，已有；開頭的「`<英文代號> 第 N 塊：`」已拿掉） |
| 這一筆的 `title` 屬性 | `view.full`（已有） |
| 主任務編號標籤 | `view.of.number`（已有），灰色 |
| 主任務標題 | `view.of.title`（已有，`null` 表示讀不到全名） |
| 主任務連結目標 | 電腦版與決定頁 `#/task/${n}`；手機版 `#/m/task/${n}`（`CrumbTitle` 收一個 `hrefOf(n)`，預設電腦版） |
| 主任務 `title` 屬性 | `#${n} ${view.of.title}`；讀不到全名就只放 `#${n}` |
| GitHub 圖示 | `github.href`（呼叫端算，電腦版已有 `https://github.com/${repo}/issues/${number}`）。`repo === ""` 呼叫端不傳 |

規則：

| 情況 | 畫出什麼 |
|---|---|
| `view.of === null` | `[編號] 標題` 加 GitHub 圖示。沒有斜線，沒有主任務段 |
| `view.of !== null`、標題讀得到 | `[主任務編號] 主任務標題 / [編號] 標題` |
| `view.of !== null`、`of.title === null` | `[主任務編號] / [編號] 標題`，主任務段仍是連結 |

邊界條件：

- 所有標題一律當文字節點（React 預設）；不用 `dangerouslySetInnerHTML`。
- 斜線是 `aria-hidden` 的裝飾字；整個標題段用 `aria-label` 不覆蓋內容，讀屏器照順序讀得出「主任務編號、主任務標題、編號、標題」。
- GitHub 圖示是 `<a target="_blank" rel="noreferrer">`，`title` 與 `aria-label` 都是「在 GitHub 開啟」，用既有的 `Icon of={GitHub}`。
- 樣式：標題段 `font-size: 18px; font-weight: 500; line-height: 1.4`；編號標籤 `font: 500 12px/1 ui-monospace…; padding: 3px 6px; border-radius: 4px; flex: none`，這一筆 `violet-light` 底 `violet-filled` 字，主任務灰（`gray-light` 底、`dimmed` 字）。顏色一律用 Mantine 變數，亮暗自動跟（Requirement 6 第 7 條）。主任務段 `color: var(--mantine-color-dimmed)`，hover 字變 `inherit`、加底線。
- 手機：連結與 GitHub 圖示的可點範圍 `min-height: 44px`（Requirement 5 第 4 條），hover 規則不套（`@media (hover: hover)` 包住）。

### 6.2 ThreeColHead（Summary Only）

標題 `<h2>` 內放 `CrumbTitle`，GitHub 圖示由它放在標題右邊；下一行只剩「前往目前位置」按鈕。`data-part="github"` 與 `title`／`aria-label` 沿用，測試與驗證站的選擇器不變。

### 6.3 decide/Header 與 MobileTaskHead（Summary Only）

決定頁：`Heading` 的 `title` 換成 `<CrumbTitle>`，不傳 `github`。其他（狀態圖示、說明按鈕、副標題、標籤、等級）不動。

手機：`<h2 class="m-task-title">` 換成 `CrumbTitle`，傳 `github` 與手機的 `hrefOf`；`m-task-head-line` 只剩狀態那一行，拿掉「在 GitHub 開啟」文字連結與「主任務：#M」。`MobileTaskHead` 的 `relation` 屬性其他地方還用（被擋住那一列），不動。

### 6.4 StepRail 的樣式（Full Block：數值要精確才接得上線）

只改 CSS，不改 `StepRail.tsx`，所以 `data-first`、`data-last`、`data-link`、`data-out` 與 `aria` 屬性都不變。

| 項目 | 新值 |
|---|---|
| `.line-tab.step-tab` padding | `8px 10px` |
| 主線（`::before`／`::after`）`left` | `22px`（= 10 padding + 2 margin + 11 圓點半徑 − 1 線寬半） |
| 圓點 | 22px，`margin-left` 改 0；其餘不變 |
| 格間距 | 沿用 `margin-bottom: 6px`，線的 `top`／`bottom: -6px` 不變，兩格的線在格間碰在一起 |
| 選取、hover、focus | 規則不動，只有底色框因 padding 變大 |
| 格高 | 原本 7+7=14，現在 8+8=16，每格多 2px；整排不明顯變長 |

子站（`.step-tab-doc`，圓點 16px）：

| 項目 | 新值 |
|---|---|
| padding-left | `36px` |
| 圓點 | 16px，`margin-left: 0` |
| `::before`（L） | `top: -6px; bottom: 50%; width: 14px; background: none; border-left: 2px solid gray-5; border-bottom: 2px solid gray-5; border-bottom-left-radius: 9px; margin-bottom: -1px`；`data-link="done"` 時 `border-color` 換綠 |
| `::after` | `top: 50%`，與主線同 `left`，顏色看 `data-out`，主線繼續往下 |
| 舊橫線 `.step-tab-doc .step-dot::before` | 刪 |

數值抄自畫面稿的 `.pad-a`、`.sub-b`，圓點中心對齊由實作站在預覽裡量一次。與畫面稿的差別只有一處：畫面稿用 `data-in`，實作用既有的 `data-link`，兩者意思相同（前一格走過）。

## 7. Data Models

沒有新的資料與欄位。

## 8. System Flows

- 多久被叫一次：`CrumbTitle` 隨頁面重畫，任務頁開著時每秒一次（既有的時鐘）。決定頁與手機版跟各自的重畫。
- 一次做多少事：一次 `subtaskView`（Map 查詢加一次字串前綴比對），不讀檔、不打請求。與改之前（`TitleLine`、`ParentLine`）相比，每頁從呼叫兩次降為一次。

不新增輪詢與網路請求。關係讀取變慢或失敗時 `view.of` 是 `null`，畫出自己的編號與標題，頁面照樣進得來（Requirement 6 第 8 條）。

## 9. Testing Strategy

| 測試 | 檔案 |
|---|---|
| 子任務：主任務連結 `href`、文字、`title`、斜線；沒有「主任務」三字；沒有 `#` 開頭的編號；兩段同一行（同一個容器） | `CrumbTitle.test.tsx` |
| 讀不到主任務全名：只有主任務編號標籤，仍是連結 | 同上 |
| 不是子任務、關係 loading／failed、主任務不在清單：沒有斜線、沒有主任務段，文字與原標題逐字相同 | 同上 |
| 標題含 `foo 第 3 塊：` 前綴：顯示拿掉，`title` 屬性是原標題 | 同上 |
| 標題含 `<script>`：沒有 script 元素，文字原樣 | 同上 |
| 電腦版任務頁：GitHub 圖示在標題行裡、「前往目前位置」在下一行；`repo === ""` 沒有圖示 | `TaskPage.test.tsx` |
| 決定頁：標題行用新寫法，沒有 GitHub 圖示，狀態圖示與說明按鈕仍在 | 既有決定頁測試改寫 |
| 手機版：新寫法，連結指向 `#/m/task/N`，沒有「主任務：」字樣，GitHub 圖示 `aria-label` 與 `target="_blank"`，沒有新的 button | `MobileSubtask.test.tsx`、`MobileTask.test.tsx` |
| stepper：`StepRail` 的屬性與角色不變（既有的 `data-*` 測試照過）；樣式字串測試查 padding 為 `8px 10px`、`.step-tab-doc` 有 `border-bottom-left-radius` | `TaskPage.test.tsx` 或既有樣式測試 |
| 請求預算：任務頁、決定頁、手機版在子任務情況下重畫 N 次，對 `/api/` 的請求數不增加（上限寫死） | 沿用 #794 既有的重畫計數測試，確認仍通過並補決定頁與手機版 |
| 初始資料：已有「主任務標題很長的子任務」、「不是子任務」與「帶規格的任務」 | `seed-subtask.test.ts`，實作站確認，缺的才補 |

驗證站證據：電腦版任務頁子任務（長標題窄欄與寬欄）、不是子任務、規格四個子站與選取的格；決定頁子任務；手機版子任務。亮暗各一。關係讀不到的情況用 `preview.scenarios` 已有的那一條（Requirement 7 第 3 條）。

## 10. Integration & Migration Notes

三塊、三個 PR。1 先合併，2 才開工；3 隨時。不動 `fac-*`、不動 `SPEC.md`。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 主線 `left: 22px` 的算法 | 圓點中心要與線對齊；差 1px 看得出來。實作站在預覽量一次，並在 PR 貼一張放大的圖 |
| 子站 L 的 `margin-bottom: -1px` | 畫面稿用來讓橫線與圓點中心對齊；實際值要看圓點的 border 與 line-height，允許實作站微調，但要照畫面稿的樣子 |
| 手機版 `TitleLine` 以外還有別處讀 `.m-task-gh`、`.m-task-parent` | 實作站先 grep，樣式與測試一起清 |
| 決定頁標題行寬度 | 決定頁的標題旁還有說明按鈕與狀態圖示，窄欄時要確認主任務段先被截，不把按鈕擠出去 |

沒有需要廠主回答的題目。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2 | 6.1 GitHub 圖示、6.2 |
| 1.3、1.4、1.5、1.6 | 6.1 規則表與樣式 |
| 1.7、1.8 | 6.1 樣式（編號標籤、18px／500） |
| 1.9、1.10、1.13 | 6.1 樣式（截斷）與 `title` 屬性 |
| 1.11、1.12 | 4 Architecture、6.1 規則表 |
| 1.14 | 6.1 邊界條件（文字節點） |
| 1.15 | 6.2、刪 `ParentLine`（Boundary 1） |
| 2.1、2.2、2.3、2.4、2.5 | 6.4 前半表 |
| 3.1、3.2、3.3、3.4、3.5 | 6.4 子站表 |
| 4.1、4.2、4.3 | 6.3 決定頁 |
| 5.1、5.2、5.3、5.4、5.5、5.6 | 6.1 手機規則、6.3 手機 |
| 6.1、6.2 | 只改前端；沒有新按鈕與路由 |
| 6.3、6.4、6.5、6.6 | 沒有動 CSP、不變量；`TitleLine` 以外的 `of #N` 不動；9 全套測試 |
| 6.7 | 6.1 樣式（Mantine 變數） |
| 6.8 | 8 System Flows |
| 6.9 | 6.1 GitHub 圖示 |
| 7.1、7.2、7.3 | 9 初始資料與 scenarios |

## 跟別的規格重疊

| 編號 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 `.factory/contract.json`。#1049 改 `preview.up_command` 與 `preview.scenarios`；這一筆只改 `allowance` 裡的一條選擇器 | 不用等 |
