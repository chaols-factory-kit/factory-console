# 設計文件 — lighter-titles

## 1. Overview

全站的標題改成 400 的粗細。

很多標題沒有寫粗細，是瀏覽器或 Mantine 預設就粗。逐一改會漏，之後新加的標題也會是粗的。所以先把**預設**改成 400，再把文章與更新日誌設成例外。有寫粗細的地方，照下面的表一處一處改。

## 2. Goals / Non-Goals

**Goals**

- 標題與欄位名的預設是 400。
- 設計稿的表點名的字是 400。
- 粗體只留給大數字、選中的那一個、按鈕、警示、等級與狀態標籤。
- `docs/design-system.md` 寫的是新的做法。

**Non-Goals**

- 更新日誌的標題、文章裡的字、頁首的產品名稱。
- 抽屜的寬度（#3518）。
- 加新的 class 名稱系統或換元件。只改樣式。
- 不是標題、表上也沒寫的粗字。

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 |
|---|---|---|
| B1 預設與產線頁 | 全站預設、例外、設計規範、產線圖、待決定列表、手機待決定 | Full Block |
| B2 已完成與用量 | 已完成頁、用量頁、每一頁被打開幾次 | Summary Only |
| B3 任務頁與外迴圈 | 任務頁、完整歷史、手機任務頁、外迴圈、外迴圈紀錄 | Summary Only |
| B4 沒畫到的地方 | 抽屜、通知、設定、腳手架差異、動作、規格核准、讀取畫面 | Summary Only |

B1 先做。預設是全站共用的，沒有它，另外三筆不知道哪些地方還需要改。B2、B3、B4 可以並行。

## 4. Architecture

```mermaid
flowchart TD
  A[全站預設 400] --> B[文章例外]
  A --> C[更新日誌例外]
  A --> D[各頁寫明粗細的地方]
  D --> E[失敗與警示保留粗體]
```

| 框 | 寫在哪 |
|---|---|
| 全站預設 400 | `styles.css` 的元素規則，加 `theme.ts` 的 `headings` |
| 文章例外 | `styles.css`，只管 `.text` 底下 |
| 更新日誌例外 | `updatelog.css`，只管 `.update-log` 底下 |
| 各頁寫明粗細的地方 | 各自的 CSS 與 `fw` 屬性 |
| 失敗與警示保留粗體 | 各自的 class |

## 5. File Structure Plan

| 檔案 | Boundary | 做什麼 |
|---|---|---|
| `src/web/styles.css` | B1、B2、B3、B4 | 預設、文章例外、各區的規則 |
| `src/web/theme.ts` | B1 | Mantine 標題的粗細 |
| `src/web/updatelog/updatelog.css` | B1 | 更新日誌例外 |
| `src/web/mobile/mobile.css` | B1、B3、B4 | 手機的規則 |
| `docs/design-system.md` | B1 | 文字角色與原則 |
| `src/web/standing/StatusCard.tsx` | B1 | 四張卡的小標 |
| `src/web/map/bandSub.test.tsx` | B1 | 舊斷言要求筆數有透明度，要改 |
| `src/web/titleWeight.line.test.ts` | B1 | 新增 |
| `src/web/done/DonePage.module.css` | B2 | 已完成 |
| `src/web/page-opens/PageOpens.module.css` | B2 | 每一頁被打開幾次 |
| `src/web/usage/weekly/WeeklySection.tsx` | B2 | 區塊標題 |
| `src/web/usage/where/WhereSection.tsx` | B2 | 區塊標題 |
| `src/web/usage/where/TotalCard.tsx` | B2 | 欄位名 |
| `src/web/usage/where/StationShareCard.tsx` | B2 | 欄位名 |
| `src/web/usage/where/TopTasksTable.tsx` | B2 | 欄位名 |
| `src/web/usage/where/HeavyRoundsTable.tsx` | B2 | 欄位名 |
| `src/web/usage/timeline/TimelineSection.tsx` | B2 | 區塊標題 |
| `src/web/usage/timeline/CompareTable.tsx` | B2 | 區塊標題、改動的名稱 |
| `src/web/usage/timeline/UsageBars.tsx` | B2 | 區塊標題 |
| `src/web/usage/timeline/MachineLine.tsx` | B2 | 區塊標題 |
| `src/web/usage/timeline/MachineHistory.tsx` | B2 | 群組名 |
| `src/web/usage/timeline/QuotaLine.tsx` | B2 | 區塊標題 |
| `src/web/usage/timeline/WorkersStep.tsx` | B2 | 區塊標題 |
| `src/web/usage/timeline/LimitHits.tsx` | B2 | 區塊標題 |
| `src/web/usage/reports/ReportsSection.tsx` | B2 | 區塊標題 |
| `src/web/usage/reports/MetricsCard.tsx` | B2 | 欄位名 |
| `src/web/usage/reports/NextReportCard.tsx` | B2 | 欄位名 |
| `src/web/usage/reports/ReportContentCard.tsx` | B2 | 欄位名 |
| `src/web/titleWeight.usage.test.ts` | B2 | 新增 |
| `src/web/task/decide/decide.module.css` | B3 | 決定區的標題 |
| `src/web/task/Ask.tsx` | B3 | 「問你什麼」 |
| `src/web/task/stations/SpecBar.tsx` | B3 | 待核准的標題 |
| `src/web/task/gate-mode/gateMode.module.css` | B3 | 子任務小標 |
| `src/web/task/railFrameStyle.test.ts` | B3 | 舊斷言要求右欄小標 600，要改 |
| `src/web/related/RelatedColumn.tsx` | B3 | 「關聯的任務」 |
| `src/web/outer/OuterLoopPage.module.css` | B3 | 外迴圈 |
| `src/web/outer/CardParts.tsx` | B3 | 建議卡的小標題 |
| `src/web/factorylog/FactoryLogPage.module.css` | B3 | 外迴圈紀錄 |
| `src/web/titleWeight.task.test.ts` | B3 | 新增 |
| `src/web/taskDrawer/TaskLinkDrawer.module.css` | B4 | 抽屜標題 |
| `src/web/notify/Bell.tsx` | B4 | 「通知」 |
| `src/web/notify/GateTip.tsx` | B4 | 提示的小標題 |
| `src/web/scaffold/ScaffoldDiffPage.tsx` | B4 | 失敗與不能升級保留粗體 |
| `src/web/scaffold/ScaffoldDiffPage.module.css` | B4 | 腳手架差異 |
| `src/web/scaffold/ScaffoldDoor.tsx` | B4 | 升級入口 |
| `src/web/scaffold/ConfirmDialog.tsx` | B4 | 項目名 |
| `src/web/load/LoadingScreen.tsx` | B4 | 失敗標題保留粗體 |
| `src/web/specs/annotate/AnnotatePage.tsx` | B4 | 標註頁 |
| `src/web/task/NextBar.tsx` | B4 | 下一筆的標題 |
| `src/web/feedback/SendRows.tsx` | B4 | 完成提示的標題 |
| `src/web/titleWeight.rest.test.ts` | B4 | 新增 |

## 6. Components & Interfaces

沒有新的型別、介面、路由。「細」都是 `font-weight: 400`，不用 500 或 600。「灰」都是 `var(--mantine-color-dimmed)`，不加 `opacity`。

### B1 預設與產線頁（Full Block）

**全站預設**

| 寫在哪 | 內容 |
|---|---|
| `styles.css` | `h1, h2, h3, h4, h5, h6, th { font-weight: 400; }`。只用元素選擇器，任何 class 規則都蓋得過它 |
| `theme.ts` | `headings: { fontWeight: "400" }`，管 Mantine 的 `Title` |
| `styles.css` | `:where(.text) :is(h1, h2, h3, h4, th) { font-weight: bold; }`，寫在上面第一條**之後** |
| `updatelog.css` | `:where(.update-log) :is(h1, h2, h3, h4, th) { font-weight: bold; }` |

文章例外用 `:where`，是為了不蓋掉現有的 `.text h5`、`.text h6`、`.text-scroll th`（它們寫 600，照舊）。

頁首的產品名稱由 `.top-bar .wordmark` 寫 600，蓋得過 `Title` 的預設。手機的 `.m-repo` 不動。

`b` 與 `strong` 不加預設。它們大多是句子裡的強調或警示。當標題用的，各 Boundary 逐一改。

Mantine 的彈窗與抽屜標題有自己的 class。實作時讀 `node_modules/@mantine/core` 的樣式確認它寫多少。大於 400 就在 `theme.ts` 一起改。

**產線圖**（`styles.css`）

| 選擇器 | 改成 |
|---|---|
| `.band-name` | 400、灰、13px |
| `.band-sub` | 灰、拿掉 `opacity`。字級照舊 |
| `.box-name` | 400。字級與顏色照舊 |
| `.box-count` | 灰 |
| `.mc-no` | 400、灰。灰卡的 `.map-card-sent .mc-no` 照舊蓋過它 |
| `.mc-age`、`.mc-stage`、`.mc-merging`、`.mc-source` | 400，顏色照舊 |

不動：`.sev`、`.fam-mark`、`.ui-tag`、`.mc-blocker`、`.mc-more`、`.mc-owner`、`MapCard.module.css` 的 `.lost`。

`StatusCard.tsx` 四張卡的小標 `fw={500}` 改 400。大數字照舊。

**待決定列表**

| 選擇器 | 改成 |
|---|---|
| `.waiting-col .heading` | 標題、問號、筆數排在同一行。只限待決定列表，其他 `Heading` 不變 |
| `.waiting-col .heading-title` | 400、灰、13px |
| `.waiting-col .heading-sub` | 灰、12px、拿掉 `opacity` |
| `.waiting-box`、`.waiting-title` | 400 |
| `.waiting-card .age-badge` | 400，顏色照舊。別處的 `.age-badge` 不動 |

`Heading` 元件不改。分頁與分頁旁的筆數不動。

**手機待決定**（`mobile.css`）

`.m-card-kind`：400、灰、13px。「異常：…」用同一個 class，一起改。

**設計規範**

| 位置 | 改成 |
|---|---|
| 文字角色表的 Primary Title | `fw={400}` |
| 文字角色表的 Field Label | `fw={400}` |
| 新增「粗細」一小節 | 標題用 400。粗體只留給大數字、目前選中的那一個、按鈕、警示、等級與狀態標籤。不用 500、600 |

**畫面欄位的來源**

| 欄位 | 從哪裡來 |
|---|---|
| 分區名與筆數 | `PipelineMap` 現有的 `b.name` 與 `bandCount` |
| 「待決定任務」的筆數 | `WaitingList` 現有的 `shownCount` |
| 手機關卡名 | `MobileHome` 現有的 `kindText` |

沒有任何新欄位。

### B2 已完成與用量（Summary Only）

已完成頁的任務標題、日期、「主任務／子任務」改細，旁邊的數字照舊粗。用量頁的區塊標題、欄位名、三句結論與句子裡的數字改細。

| 寫在哪 | 改 |
|---|---|
| `DonePage.module.css` | `.count`、`.day`、`.title` 改 400。`.count` 裡的 `b` 要仍然是粗的。`.tag` 不動 |
| `styles.css` | `.wk-qlbl`、`.wk-concl`、`.wk-num` 改 400。`.where-table th` 改 400。`.wk-j` 不動 |
| `PageOpens.module.css` | `.pageConcl`、`.table th` 改 400。`.table td` 的數字不動 |
| 用量底下各 `.tsx` | 當標題或欄位名的 `fw={600}`、`fw={500}` 改 400 |
| `CompareTable.tsx` | 改動名稱那一段 `fw={600}` 改 400 |
| `MachineHistory.tsx` | 群組名的 `b` 改成 400 |

不動：`fz={24}` 的大數字、`reports-val`、`.tl-num` 的合計數字、紅字警示、`.where-badge`、`.reports-badge`、分段按鈕選中的那一格、`OutageList` 的「輔機連不上」、週的翻頁列。

### B3 任務頁與外迴圈（Summary Only）

中欄各步的標題、右欄小標、外迴圈的標題改細。左欄目前那一站照舊粗。

| 寫在哪 | 改 |
|---|---|
| `styles.css` | `.stepper-title`、`.info-title`、`.round > summary`、`.crumb-text` 改 400。`.step-tab.line-tab-selected .line-tab-label` 與 `.info-bold` 不動 |
| `decide.module.css` | `.title`、`.todoTitle` 改 400。紅色的 `.titleRed` 寫 700 |
| `gateMode.module.css` | `.childrenTitle` 改 400。`.loosen-title` 是警示，不動 |
| `Ask.tsx`、`SpecBar.tsx`、`RelatedColumn.tsx` | `fw` 改 400 |
| `mobile.css` | `.m-task-facts dt`、`.m-task-comment-head`、`.m-task-rel h3` 改 400。`.m-step-btn[aria-current="true"]`、`.m-task-status`、`.m-task-go-main` 不動 |
| `OuterLoopPage.module.css` | `.title` 改 400。窄畫面表格第一格的 600 改 400。選中的列、目前那一站、徽章不動 |
| `FactoryLogPage.module.css` | `.title`、`.name` 改 400。展開那一列的 `.name` 是選中的，不動 |
| `CardParts.tsx` | 當小標題的 `b` 改成 400 |

`Review` 的「這一筆要逐行讀 diff」是警示，不動。停下來的紅標題照舊粗。

### B4 沒畫到的地方（Summary Only）

設計稿沒畫、但用同一種標題的地方照同一個原則改。失敗與警示留粗體。

| 寫在哪 | 改 |
|---|---|
| `TaskLinkDrawer.module.css` | `.title` 改 400。`.closed` 是提示，不動 |
| `styles.css` | `.sd-name`、`.bell-day`、`.settings-title`、`.settings-presets`、`.repo-popover-repo`、`.usage-title`、`.container-name`、`.loading-screen .tip .w` 改 400 |
| `mobile.css` | `.m-avatar-repo`、`.m-sheet-head`、`.m-usage-title` 改 400 |
| `Bell.tsx`、`GateTip.tsx` | 當小標題的 `b` 改成 400 |
| `ScaffoldDiffPage.module.css` | `.title`、`.name`、`.emptyTitle` 改 400。展開與改鬆那一列的 `.name` 不動 |
| `ScaffoldDiffPage.tsx` | 「查不到」與「不能直接升級」加一個粗體 class |
| `ScaffoldDoor.tsx`、`ConfirmDialog.tsx` | 當標題的 `b` 改成 400 |
| `LoadingScreen.tsx` | 「讀取失敗」「GitHub 額度用完」保留粗體。平常的標題走預設 400 |
| `AnnotatePage.tsx`、`NextBar.tsx`、`SendRows.tsx` | 標題改 400。「送出失敗」照舊粗 |

不動：`.banner-main`、`.load-gap-row .gap-k`、`.count-warn`、`.gate-alert-title`（寫 700 保留）、`.bell-to`、`.bell-tab.is-on`、各種按鈕、更新日誌與它的燈箱。

`.gate-alert-title` 現在靠瀏覽器預設是粗的，B1 之後要在 `styles.css` 寫明 700。同一類的警示標題也一樣。

## 7. Data Models

沒有改動。

## 8. System Flows

沒有新的請求、輪詢、計時器。畫面讀資料的方式照舊。

## 9. Testing Strategy

| Boundary | 怎麼驗 |
|---|---|
| B1 | 讀 CSS 的測試：預設規則存在、文章例外在它之後、表上的選擇器是 400、筆數沒有 `opacity`。`theme.headings.fontWeight` 是 `"400"` |
| B2、B3、B4 | 各自一支測試檔，同樣的寫法。分開寫是為了並行時不互撞 |
| 全部 | `npm run test:related`。畫面由驗證站拍電腦亮色、暗色、手機寬 390 |

既有的斷言有兩處會紅，是預期中的：`bandSub.test.tsx` 的透明度、`railFrameStyle.test.ts` 的 600。

不加請求預算的測試：這次沒有會被反覆叫的東西。

## 10. Integration & Migration Notes

B1 上線後，沒寫粗細的標題全站一起變細。B2、B3、B4 還沒上的那段時間，有寫粗細的地方仍是粗的，換頁會看到不一致。三筆上完就一致。

沒有資料要搬。要撤回就 revert。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| 預設改細之後，原本靠預設變粗的警示標題會跟著變細 | B1 要掃一次所有 `h1` 到 `h6`，是警示或失敗的寫明 700 |
| 清單漏掉某一處粗標題 | 各 Boundary 在預覽走一次自己的畫面。漏的照同一個原則改 |
| #3518 也改抽屜 | 只改到同一支檔案的不同規則。後做的那一筆確認抽屜標題是細的 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3518 | 不是，只是改同一個檔案。它改抽屜的寬度、讓位與排法，這一筆只改字的粗細 | 不用等 |
| #3524 | 不是，只是改同一個檔案。它加清單占位塊的樣式 | 不用等 |
| #3526 | 不是，只是改同一個檔案。它改目錄按鈕的層級與讓開 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | B1、B2、B3、B4 |
| 1.2 | B1、B2 |
| 1.3、1.4 | B1、B2、B3、B4 |
| 1.5、1.6 | B1、B2、B3、B4 |
| 1.7、1.8、1.9 | B1 |
| 2.1 到 2.10 | B1 |
| 3.1 到 3.7 | B1 |
| 4.1 到 4.8 | B2 |
| 5.1 到 5.5 | B3 |
| 6.1 到 6.4 | B1 |
| 6.5、6.6 | B3 |
| 7.1、7.2 | B4。B1 的預設同時涵蓋沒寫粗細的標題 |
| 7.3、7.4、7.5 | B1、B2、B3、B4 |
| 8.1 到 8.4 | B1、B2、B3、B4 |
| 9.1、9.2 | B1 |
