# 設計文件 — list-open-drawer

## 1. Overview

已完成頁與更新日誌的標題與連結，點了先開抽屜，不換頁。

用現有的任務抽屜，多放一種內容：更新日誌一則的內頁。手機上能點的地方分開，每一個至少 44px 高。

只改前端。不加路由，不改 server，不改資料格式。

## 2. Goals / Non-Goals

**做：**
- 抽屜能放任務，也能放更新日誌一則的內頁。
- 更新日誌的「看規格」「看任務」開抽屜。
- 已完成頁的標題、編號、「屬於」、「更新日誌」開抽屜。
- 手機兩頁能點的地方分開、夠高。

**不做：**
- `requirements.md`「本次範圍不包含」那幾條。
- 改 `specs/done-page/`、`specs/task-link-drawer/`、`specs/update-log-redesign/` 三份舊規格。

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| 抽屜與更新日誌 | 抽屜多一種內容、Esc 只關看圖的視窗、已關任務讀得完、更新日誌清單的連結與手機高度 | Full Block |
| 已完成頁 | 已完成頁的四種連結與手機每一筆的排法 | Summary Only |

先做「抽屜與更新日誌」。已完成頁的「更新日誌」要用它做的抽屜內容。

## 4. Architecture

```mermaid
flowchart LR
  A[清單上的連結] --> B[抽屜狀態]
  B -->|任務| C[任務內容]
  B -->|更新日誌| D[一則的內頁]
  C --> E[已關任務的關聯]
  D -->|看任務| B
```

| 圖上的字 | 是什麼 |
|---|---|
| 清單上的連結 | 真的 `<a href>`。一般左鍵點才攔下來開抽屜 |
| 抽屜狀態 | `TaskDrawerContext`。每一格多記是不是更新日誌 |
| 任務內容 | 現有的 `DrawerTask`，不改 |
| 一則的內頁 | 現有的 `UpdateLogDetail`，多一個抽屜裡的畫法 |
| 已關任務的關聯 | `App` 照抽屜現在那一筆讀一次 |

**為什麼連結照舊是 `<a href>`：** 按住 Ctrl 或 Cmd 點、用滑鼠中鍵點，瀏覽器自己開新分頁，不用另外寫。

**為什麼在每一個連結上攔，不在外層統一攔：** 手機已完成頁外面有 `GithubLinks`，它把 `#/task/<編號>` 改成換頁。連結自己的處理先跑，`GithubLinks` 看到已經處理過就放行。

## 5. File Structure Plan

| 檔案 | 做什麼 | 哪一個 Boundary |
|---|---|---|
| `src/web/taskDrawer/TaskDrawerContext.tsx` | 多一種內容 `openLog`；關掉時焦點不捲動 | 抽屜與更新日誌 |
| `src/web/taskDrawer/TaskLinkDrawer.tsx` | 頂端那一列、內容、「開整頁」照種類分；Esc 讓看圖的視窗先關 | 抽屜與更新日誌 |
| `src/web/taskDrawer/TaskLinkDrawer.module.css` | 頂端的「更新日誌」四個字 | 抽屜與更新日誌 |
| `src/web/taskDrawer/DrawerLog.tsx` | 新增。抽屜裡的更新日誌內頁 | 抽屜與更新日誌 |
| `src/web/taskDrawer/drawerLink.ts` | 新增。連結開抽屜的共用判斷 | 抽屜與更新日誌 |
| `src/web/updatelog/UpdateLogDetail.tsx` | 抽屜裡的畫法 | 抽屜與更新日誌 |
| `src/web/updatelog/UpdateLog.tsx` | 「看規格」「看任務」開抽屜；手機沒規格的補「看任務」 | 抽屜與更新日誌 |
| `src/web/updatelog/updatelog.css` | 手機可點高度；抽屜裡的內距 | 抽屜與更新日誌 |
| `src/web/App.tsx` | 抽屜裡那一筆是已關的，讀它的關聯 | 抽屜與更新日誌 |
| `src/web/done/DoneList.tsx` | 標題、編號、「屬於」、「更新日誌」開抽屜；手機排法 | 已完成頁 |
| `src/web/done/DonePage.tsx` | 把窄畫面與更新日誌標題交給清單 | 已完成頁 |
| `src/web/done/DonePage.module.css` | 標題與「屬於」的樣子；手機排法與可點高度 | 已完成頁 |
| `src/web/taskDrawer/TaskDrawerContext.test.tsx` | 加更新日誌那一種的測試 | 抽屜與更新日誌 |
| `src/web/taskDrawer/TaskLinkDrawer.test.tsx` | 加頂端、開整頁、Esc 的測試 | 抽屜與更新日誌 |
| `src/web/taskDrawer/drawerClosedRelations.test.tsx` | 新增。已關任務讀得完、只讀一次 | 抽屜與更新日誌 |
| `src/web/updatelog/UpdateLog.test.tsx` | 加開抽屜的測試 | 抽屜與更新日誌 |
| `src/web/mobile/MobileSpecs.test.tsx` | 沒規格的那一則現在有「看任務」 | 抽屜與更新日誌 |
| `src/web/done/DonePage.test.tsx` | 點標題不再展開；手機的連結改開抽屜 | 已完成頁 |

## 6. Components & Interfaces

### 抽屜與更新日誌（Full Block）

#### 6.1 抽屜狀態

```ts
interface LogView {
  href: string;   // 點的那個連結的 href。「開整頁」去這裡
  title: string;  // 更新日誌那一則的標題
}

interface TaskDrawerValue {
  // 原有的欄位不變
  currentLog: LogView | null;
  openLog: (issue: number, view: LogView, opener?: HTMLElement | null) => void;
}
```

| 現在最上面那一格 | 又開什麼 | 結果 |
|---|---|---|
| 同一個編號的任務 | 任務 | 照舊 |
| 同一個編號的更新日誌 | 更新日誌 | 換掉那一格，不疊 |
| 同一個編號、另一種 | 任一種 | 疊一格，「上一筆」回得去 |
| 別的編號 | 任一種 | 疊一格 |

`close` 裡的 `el.focus()` 改成 `el.focus({ preventScroll: true })`。底下那一頁不因為抽屜關掉而捲動。

`drawerLink.ts`：

| 名字 | 做什麼 |
|---|---|
| `isPlainClick(e)` | 左鍵、沒按 Ctrl、Cmd、Shift、Alt、還沒被處理過 |
| `useDrawerLinks()` | 回 `task(n)` 與 `log(n, view)` 兩個 `onClick`。一般左鍵才 `preventDefault` 再開抽屜。沒有抽屜就什麼都不做 |

#### 6.2 抽屜的外框

| 部分 | 任務 | 更新日誌 |
|---|---|---|
| 頂端 | 照舊 | 「上一筆」、「更新日誌」、`#編號`、標題、「開整頁」、關閉 |
| `aria-label` | `任務 #N` | `更新日誌 #N` |
| 內容 | `DrawerTask` 或 `PositionView` | `DrawerLog` |
| 開整頁 | 照舊 | 把網址換成 `LogView.href`，再關抽屜 |

寬度與位置不改。

內容換一格時捲回最上面。現在只在有位置時捲，改成編號或種類變了也捲。

**Esc：** 看圖的視窗開著時，抽屜不關。看圖的視窗在 capture 階段就把自己關掉，抽屜之後查 DOM 可能已經查不到。所以另掛一個 `window` 的 capture 監聽：按下 Esc 時 DOM 裡有 `.ul-lb`，就記下這一個事件。原本掛在 `document` 的監聽看到是記下的那一個，就不關。原本那一個監聽的位置不改，免得蓋過其他面板的 Esc。

手機返回鍵不用改：`useBackCloses` 一次只關最上面一個。

#### 6.3 抽屜裡的更新日誌內頁

`DrawerLog` 用自己的 `ReadyRegistry`（`routeKey` 是 `drawer-log:<編號>`），裡面畫 `UpdateLogDetail`，多傳 `inDrawer`。抽屜裡的登記不影響底下那一頁。

`inDrawer` 時跟整頁不同的地方：

| 地方 | 抽屜裡 |
|---|---|
| 「← 更新日誌」、「‹ 更新日誌」 | 不畫 |
| 版面 | 電腦版與手機都用窄版（`ul-m`），內距是 0 |
| 規格文件的目錄 | 放在文件上方（`narrow`） |
| 「看任務 #N」 | 點了在同一個抽屜換成那一筆。電腦版的 `href` 是 `#/task/N`，手機是 `#/m/task/N` |

讀不到時沿用現有的兩句：整份讀失敗寫「讀不到：<原因>」，清單裡沒有這一則寫「找不到 #N」。

畫面上的欄位：

| 欄位 | 從哪裡來 |
|---|---|
| 頂端的標題 | 開抽屜時傳進來的 `LogView.title` |
| 頂端的編號 | 開抽屜時傳進來的編號 |
| 標題、說明、類型、上線日、任務編號 | `UpdateLogItem` 的 `title`、`summary`、`kind`、`shipped_at`、`issue`（`useUpdateLogFeed`） |
| 證據 | `UpdateLogItem.evidence` |
| 規格文件 | `UpdateLogItem.spec`，再讀 `SpecFeature` |

#### 6.4 更新日誌清單

| 連結 | `href` | 點了 |
|---|---|---|
| 看規格，電腦版 | 照舊 `deskHref(issue, filter)` | `openLog` |
| 看規格，手機 | 照舊 `mobileSpecHref(spec)` | `openLog` |
| 看任務，電腦版 | 照舊 `#/task/N` | `open` |
| 看任務，手機（新增） | `#/m/task/N` | `open` |

標題照舊展開說明。展示版照舊沒有這兩個連結。

手機的高度寫在 `.update-log.ul-m` 底下。現有的兩條會蓋掉外殼的 44px（`.update-log .ul-t` 是 40px，小事那一列是 28px），所以要寫得比它們重：

| 東西 | 手機 |
|---|---|
| `.ul-go` | `inline-flex`、置中、`min-height: 44px` |
| `.ul-t`，含小事那一列 | `min-height: 44px` |
| `.ul-rest` | `min-height: 44px` |

#### 6.5 已關任務的關聯

更新日誌那一頁不讀已關任務的關聯。抽屜裡開一筆已關的任務，關聯那一塊會一直是讀取中。

`App.tsx`：

1. `DrawerProbe` 除了寫 ref，也把「抽屜現在那一筆任務」放進 state。現在是更新日誌就是 `null`。
2. 那一筆在清單裡是已關的，而這一頁本來要讀的編號裡沒有它，就再用一個 `useClosedRelations` 讀它，`key` 是 `task:<編號>`，跟任務頁一樣讀線上。
3. 這份結果只交給 `TaskLinkDrawer`。底下那一頁拿到的不變。

任務內容本身照舊由 `useFullTask` 讀完整版。

### 已完成頁（Summary Only）

標題變成連結，只包標題、等級標示與「不做」，保持原本的字色與粗細，停上去才加底線。「屬於 #N 標題」整句是一個連結，只有 `#N` 用連結色。「更新日誌」開抽屜，標題用更新日誌那一則的。`href` 照螢幕寬度：手機外殼（`useIsMobile`）是 `#/m/task/N`，否則 `#/task/N`。窄畫面（700px 以下，跟現有版面同一條線）的排法照原稿：標題、時間與編號與 PR 那幾樣、「屬於」三層，編號只是字。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 標題、編號、主任務編號 | `DoneTask.title`、`number`、`root` |
| 主任務的標題與「（還在做）」 | `tasks` 那張對照表的 `Task.title`、`state` |
| 抽屜裡更新日誌的標題 | `useUpdateLogFeed` 的 `UpdateLogItem.title`。`DonePage` 把現在的編號集合改成「編號對標題」 |

實作要注意的三件事：

1. 樣式檔裡 `.list .row a` 會把每個連結壓成 `display: inline`、`min-height: 0`。標題、「屬於」與手機的高度要寫得比它重。
2. 窄畫面的「屬於」要放在那一筆的最後面，不在標題裡。寬畫面照舊在標題底下。
3. 連結以外的地方照舊切換展開。寬畫面的標題與「屬於」連結不要撐滿整欄。

窄畫面的尺寸照 `mock.html`：有箭頭欄的那幾種，左內距 52px，子任務清單 12px；箭頭 44×44；PR 與「更新日誌」`min-height: 44px`，左右 `padding: 0 4px`、`margin: 0 -4px`，彼此橫向間隔至少 16px；「屬於」佔一整行，上面一條虛線，太長截成一行加「…」。

## 7. Data Models

不改。抽屜狀態只在記憶體：每一格是編號、位置、`LogView`（任務是 `null`）。不寫網址，不寫 `localStorage`。

## 8. System Flows

點更新日誌的「看規格」：

1. 一般左鍵點，攔下換頁。
2. 抽屜滑出，頂端用傳進來的編號與標題。
3. `DrawerLog` 讀一次 `/api/update-log`，找那一則，有規格再讀規格。
4. 按「看任務」，疊一格任務。那一筆是已關的，讀一次它的關聯。
5. 關抽屜。底下那一頁沒有重掛，捲動、篩選、展開都在。

多久叫一次、一次多貴：

| 東西 | 多久一次 | 一次做什麼 |
|---|---|---|
| `/api/update-log` | 開一次抽屜一次。server 說還在更新時照現有的規則再讀，最多 15 次 | 讀快取 |
| 已關任務的關聯 | 抽屜換到另一筆已關的任務一次。失敗照現有的退避重讀 | 一個編號 |

沒有新的計時器。

## 9. Testing Strategy

**CI 跑得到的：**

| 測什麼 | 怎麼測 |
|---|---|
| 抽屜狀態的四種疊法 | `TaskDrawerContext.test.tsx` |
| 頂端那一列、開整頁、Esc 不關到抽屜 | `TaskLinkDrawer.test.tsx`。Esc 那一條放一個 `.ul-lb` 在畫面上 |
| 一般點開抽屜，按修飾鍵不攔 | 清單的測試看 `defaultPrevented` |
| 請求預算：抽屜開一筆已關任務，重畫不重讀 | `drawerClosedRelations.test.tsx` 數 `/api/relations` 的次數，上限 1 |
| 手機的可點高度與不蓋掉 | 讀樣式檔比對 |

**預覽裡看的。** 測試不排版，高度、重疊、左右捲動要在預覽看。情境用已經登記的，不用新增：

| 要看什麼 | 情境的名字 |
|---|---|
| 已完成頁的每一種連結、手機的排法 | 「已完成頁：預設」 |
| 更新日誌的「看規格」「看任務」、抽屜裡看圖 | 「光箱：很多張的縮圖列，沒有標註」。同一頁搜尋「沒規格」看得到只有「看任務」的那幾則 |

## 10. Integration & Migration Notes

兩個 PR，「抽屜與更新日誌」先。沒有資料要搬。

#3461 改同兩頁的上半部。後做的那一筆照任務內文，一起檢查清單的每一列與手機的排法。

## 11. Open Questions / Risks

沒有要廠主回答的題目。

| 風險 | 說明 | 怎麼看 |
|---|---|---|
| 電腦版抽屜蓋住已完成頁右邊的「更新日誌」 | 抽屜沒有遮罩，蓋住的部分要先關抽屜才點得到。跟現有的任務抽屜一樣 | 不處理 |
| 抽屜裡的規格文件很寬 | 480px 放表格要靠自己的框左右捲 | 預覽裡開一份有表格的規格 |
| 手機橫放時返回鍵 | 看圖的視窗與抽屜判斷手機的方式不同 | 預覽裡在寬 390 開圖按返回 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 哪一節 |
|---|---|---|
| 1.1 | 已完成頁 | 已完成頁 |
| 1.2 | 已完成頁 | 已完成頁 |
| 1.3 | 已完成頁 | 已完成頁 |
| 1.4 | 已完成頁 | 已完成頁 |
| 1.5 | 已完成頁 | 4、7 |
| 2.1 | 已完成頁 | 已完成頁 |
| 2.2 | 已完成頁 | 已完成頁 |
| 2.3 | 已完成頁 | 已完成頁 |
| 2.4 | 已完成頁 | 已完成頁 |
| 2.5 | 已完成頁 | 已完成頁 |
| 3.1 | 已完成頁 | 已完成頁。抽屜內容是 6.3 |
| 3.2 | 抽屜與更新日誌 | 6.4 |
| 3.3 | 抽屜與更新日誌 | 6.4 |
| 3.4 | 抽屜與更新日誌 | 6.4 |
| 3.5 | 抽屜與更新日誌 | 6.4 |
| 3.6 | 抽屜與更新日誌 | 6.3 |
| 3.7 | 抽屜與更新日誌 | 6.3 |
| 3.8 | 抽屜與更新日誌 | 6.2 |
| 3.9 | 抽屜與更新日誌 | 6.2 |
| 3.10 | 抽屜與更新日誌 | 6.1、6.3 |
| 3.11 | 抽屜與更新日誌 | 6.3 |
| 4.1 | 抽屜與更新日誌 | 6.2 |
| 4.2 | 抽屜與更新日誌 | 6.5 |
| 4.3 | 抽屜與更新日誌 | 6.2 |
| 4.4 | 抽屜與更新日誌 | 6.1 |
| 4.5 | 抽屜與更新日誌 | 6.1、8 |
| 4.6 | 抽屜與更新日誌 | 6.2 |
| 4.7 | 已完成頁 | 已完成頁。PR 連結不改 |
| 4.8 | 抽屜與更新日誌 | 4、6.1 |
| 5.1 | 抽屜與更新日誌 | 6.2 寬度不改，手機本來就蓋滿 |
| 5.2 | 抽屜與更新日誌 | 6.2 |
| 5.3 | 已完成頁 | 已完成頁 |
| 5.4 | 已完成頁 | 已完成頁 |
| 5.5 | 已完成頁 | 已完成頁 |
| 5.6 | 已完成頁 | 已完成頁 |
| 5.7 | 已完成頁 | 已完成頁 |
| 5.8 | 已完成頁 | 已完成頁 |
| 5.9 | 抽屜與更新日誌 | 6.4。順序照現有的 |
| 5.10 | 抽屜與更新日誌 | 6.4 |
| 5.11 | 抽屜與更新日誌 | 6.4 |
| 5.12 | 抽屜與更新日誌、已完成頁 | 6.3、已完成頁 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3435 | 不是，只是改同一個檔案。它做出已完成頁與 `App.tsx` 的接線，這一筆在上面改連結與排法 | 不用等 |
| #3470 | 不是，只是改同一個檔案。它在 `App.tsx` 接外迴圈的狀況，這一筆接抽屜那一筆的關聯 | 不用等 |
