# 設計文件 — loading-skeleton-all

## 1. Overview

把任務 #1772 列的 32 處載入中的字，換成共用的占位塊 `Skel`。先把 `Skel` 補成三種形狀（圓形、稍微圓角長方形、膠囊），再依電腦版、手機版分塊替換。不改資料流程：每一處本來就有「還在讀」的判斷，只換掉那個分支畫的東西。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 每一處載入中畫占位塊；形狀只有三種；失敗照樣寫字；占位有動畫、減少動態時不動、輔助工具只讀到一次「讀取中」；名詞表跟著改 |
| Non-Goals | 改資料讀取；改「還在讀」與「讀失敗」的判斷（#1769 已做）；第 22 處；進度條；讓占位至少顯示一段時間 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 對到的處 |
|---|---|---|---|
| 1 | 共用占位塊 | `Skel` 加形狀選項（圓形、稍微圓角長方形、膠囊）；`.skel` 樣式補三種形狀；測試擋橢圓 | 全部 |
| 2 | 首頁與工廠選單（電腦） | 用量選單、進行中卡、待派工與等待中卡、產線圖卡片、待決定清單 | 1、2、3、4、5 |
| 3 | 任務頁（電腦） | 整頁、規格、合併佇列、容器、存下來的 log、審查 diff、標註入口 | 6–12 |
| 4 | 用量頁（電腦） | 每週結論、動作紀錄、怎麼變化、監控報告 | 13–16 |
| 5 | 其他電腦頁面 | 說明視窗、學習頁、更新日誌內頁、流程圖、鈴鐺底端 | 17–21 |
| 6 | 手機版 | 用量、進行中卡、首頁、產線、已完成、關卡頁、回答頁、任務頁、規格頁、審查 | 23–32 |
| 7 | 名詞表 | `CONTEXT.md` 兩處「關聯讀取中」改成畫成占位塊 | 4 |

順序：1 先做，2–6 各自等 1，彼此可並行。7 等 2（第 4 處換掉才改字）。第 2、24 處等 #1769；#1769 已關閉並合併（`82f8e3a`），所以 2 與 6 不用另外等。

## 4. Architecture

```mermaid
flowchart LR
  S[Skel 與 .skel 樣式] --> D[電腦版各處]
  S --> M[手機版各處]
  D --> G[CONTEXT.md 名詞]
```

| 節點 | 說明 |
|---|---|
| Skel 與 .skel 樣式 | 唯一畫占位塊的地方。形狀由屬性決定，不在各處寫樣式 |
| 電腦版各處 | 16 個元件的載入分支 |
| 手機版各處 | `mobile/` 底下與 `App.tsx` 的載入分支 |
| CONTEXT.md 名詞 | 第 4 處換掉之後跟著改 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/skeleton/Skel.tsx` | 改：加 `shape` 屬性 | 1 |
| `src/web/skeleton/Skel.test.tsx` | 新增 | 1 |
| `src/web/styles.css` | 改：`.skel` 形狀規則與各處占位的版面，加在檔尾 | 1–6 |
| `src/web/nav/UsageMenuSection.tsx` | 改 | 2 |
| `src/web/nav/usageMenuModel.ts` | 改：「還在讀」與「讀失敗」兩種 `none` 分開給畫面 | 2、6 |
| `src/web/standing/StatusCard.tsx` | 改 | 2 |
| `src/web/map/classify.ts` | 改：第 4 處不再回「關聯讀取中」的字，改回讀取中的標記 | 2 |
| `src/web/standing/relationLine.ts` | 改 | 2 |
| `src/web/task/TaskPage.tsx` | 改 | 3 |
| `src/web/detail/Now.tsx` | 改 | 3 |
| `src/web/task/stations/Spec.tsx` | 改 | 3 |
| `src/web/detail/QueueTrail.tsx` | 改 | 3 |
| `src/web/detail/ContainerSlot.tsx` | 改 | 3 |
| `src/web/detail/SavedRuns.tsx` | 改 | 3 |
| `src/web/actions/Review.tsx` | 改 | 3 |
| `src/web/specs/annotate/AnnotatePage.tsx` | 改 | 3 |
| `src/web/usage/weekly/WeeklySection.tsx` | 改 | 4 |
| `src/web/usage/weekly/QuestionColumn.tsx` | 改 | 4 |
| `src/web/usage/where/WhereSection.tsx` | 改 | 4 |
| `src/web/usage/timeline/TimelineSection.tsx` | 改 | 4 |
| `src/web/usage/reports/ReportsSection.tsx` | 改 | 4 |
| `src/web/usage/reports/ReportContentCard.tsx` | 改 | 4 |
| `src/web/help/HelpDialog.tsx` | 改 | 5 |
| `src/web/learn/LearnPage.tsx` | 改 | 5 |
| `src/web/updatelog/UpdateLogDetail.tsx` | 改 | 5 |
| `src/web/docs/MermaidBlock.tsx` | 改 | 5 |
| `src/web/notify/Bell.tsx` | 改：底端那一列 | 5 |
| `src/web/mobile/MobileUsageSection.tsx` | 改 | 6 |
| `src/web/mobile/MobileStatusCards.tsx` | 改 | 6 |
| `src/web/mobile/MobileHome.tsx` | 改 | 6 |
| `src/web/mobile/MobileLine.tsx` | 改 | 6 |
| `src/web/mobile/MobileDone.tsx` | 改 | 6 |
| `src/web/history/History.tsx` | 改 | 6 |
| `src/web/mobile/MobileGatePage.tsx` | 改 | 6 |
| `src/web/App.tsx` | 改：手機回答畫面的載入分支 | 6 |
| `src/web/mobile/MobileTask.tsx` | 改 | 6 |
| `src/web/mobile/MobileSpec.tsx` | 改 | 6 |
| `src/web/mobile/MobileReview.tsx` | 改 | 6 |
| `CONTEXT.md` | 改：「這個產品」那一節兩處 | 7 |

各處對應的測試檔跟著改，不逐一列出。樣式放檔尾；`loadingStyles.test.ts` 取檔裡第一條 `prefers-reduced-motion`，新的規則不要排在它前面。

## 6. Components & Interfaces

### 6.1 Skel（Full Block，Boundary 1）

所有占位塊從這裡出，形狀規則放這一塊才守得住。

| 項目 | 規定 |
|---|---|
| `shape` | `"rect"`（預設，稍微圓角長方形）、`"pill"`（膠囊）、`"circle"`（圓形） |
| `round` | 保留，等於 `shape="pill"`。已有的用處（鈴鐺、設定）不用動 |
| `circle` | 只收一個 `size`，寬高都用它；沒給大小時用 `1em` |
| `rect`、`pill` | 收 `w`、`h`，同現在 |
| 樣式 | `.skel` 稍微圓角（現有 4px）；`.skel.round` 與 `.skel.pill` 為 `9999px`；`.skel.circle` 為 `50%`，只配寬等於高 |
| 不做 | 沒有橢圓這個選項；`circle` 不收獨立的寬與高，不可能做出 50% 圓角的不等寬塊 |
| 動畫 | 沿用現有 `.skel`，三種形狀同一條 |
| 輔助工具 | 塊 `aria-hidden`；外層由使用的地方放 `role="status"` 與 `aria-label="讀取中"` |

邊界條件：沒給任何大小的 `rect` 與 `pill`，高度為一行字（`min-height: 1em`），寬度由外層的版面撐開，不是 0。

### 6.2 各處怎麼換（Summary Only，Boundary 2–6）

每一處用同一個做法：載入分支原本回字，改成回一個外層帶 `role="status"` 與 `aria-label="讀取中"` 的容器，容器裡照讀好之後的位置放 `Skel`。失敗分支不動。

| 形狀 | 用在 |
|---|---|
| 圓形 | 圖示、頭像、狀態點 |
| 膠囊 | 一行字、標籤、時間、按鈕、第 4、5、21 處的一小條 |
| 稍微圓角長方形 | 整塊內容、圖、程式碼、diff、流程圖、卡片區塊 |

占位的版面照該處讀好之後的樣子；高度先與讀好之後差不多，避免換成內容時版面跳。

### 6.3 第 2、24 處進行中卡（Full Block）

碰「還在讀」與「讀失敗」的分流，寫清楚。#1769 已合併，`StatusCard` 與 `MobileStatusCards` 現在能分辨兩者。

| 項目 | 規定 |
|---|---|
| 還在讀 | 畫占位塊 |
| 讀失敗 | 照 #1769 現在寫的字，不動 |
| 來源 | `StatusCard.tsx` 的 `card.loading`；手機版同一份卡片資料 |
| 邊界 | 兩種狀態不會同時成立；`loading === true` 先判 |

### 6.4 第 4、5、21 處一小條（Summary Only）

只畫一條膠囊，寬度約等於原來那句字。第 4 處：`classify.ts` 的 `pending` 不再回字，改讓畫面判斷後畫一條占位；`classify` 的失敗分支回字不變。第 5 處：`relationLine.ts` 把「讀取中」與「讀失敗」分開回傳，讀失敗沿用「擋誰未知」。第 21 處：`Bell.tsx` 的 `bell-foot-loading` 裡放一條，高度仍是 `FOOT_H`。

### 6.5 第 11 處審查 diff（Summary Only）

`Review.tsx` 目前 `diff === null` 同時代表還在讀與讀不到。要分開：還在讀畫稍微圓角長方形占位；讀不到寫「diff 讀不到」。分的方式是看讀取的狀態而不是看 `diff` 是不是 null，讀取狀態從該元件現有的讀取 hook 拿；它拿不到的話在該元件的讀取處補一個狀態欄位，並把那一個檔案列入第 5 節。

### 6.6 第 6、25、26、28–32 處整頁（Summary Only）

整頁的占位照該頁讀好之後的骨架：標題一條膠囊、內容幾塊稍微圓角長方形。外層容器只有一個，在頁面最外層。

## 7. Data Models

沒有新資料。`Skel` 的 `shape` 是新的屬性型別：`"rect" | "pill" | "circle"`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant V as 畫面
  participant S as 伺服器
  U->>V: 打開
  V->>V: 畫占位塊
  V->>S: 讀取
  S-->>V: 回來
  V->>V: 換成內容
  S-->>V: 失敗
  V->>V: 寫失敗的字
```

被叫的頻率：占位是純畫面，沒有計時器、沒有請求、不讀檔。動畫是 CSS，不經過 JavaScript。多久被叫一次：只在資料未回來時渲染；一次做多少事：每處渲染數個到數十個 span。不新增輪詢，所以不排請求預算測試。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `Skel` 三種形狀的 class；`circle` 寬等於高；沒有橢圓選項 | `Skel.test.tsx` |
| 讀 CSS：`.skel.circle` 是 `50%`，其餘形狀沒有 50% | `Skel.test.tsx` 讀 `styles.css` |
| 沒有任何一個 `Skel` 同時給 `circle` 與不等的寬高 | `Skel.test.tsx`（型別層面也擋） |
| 每一處載入：外層 `role="status"`、塊 `aria-hidden`、沒有原本那句字 | 各元件的測試 |
| 每一處失敗：寫字、不畫占位 | 各元件的測試 |
| 第 22 處仍寫「導向中」；進度條仍在 | `SpecRedirect` 與載入畫面的既有測試不改，加一條斷言 |
| 第 2、24 處：還在讀畫占位、讀失敗寫字 | `StatusCard`、`MobileStatusCards` 測試 |
| 第 11、5 處：還在讀與讀失敗分開 | `Review.test.tsx`、`relationLine.test.ts` |
| `CONTEXT.md` 沒有「關聯讀取中」，仍有「關聯讀取失敗」 | 讀檔的測試，放在名詞表現有的測試旁 |
| 減少動態與動畫存在 | 沿用 `loadingStyles.test.ts` |

## 10. Integration & Migration Notes

Boundary 1 只加屬性與樣式，沒有人用新屬性也不紅，合併後 CI 綠。2–6 各自只改自己的元件與測試，彼此不引用。7 只改文件，等 2 合併；改之前 2 先合併，所以名詞表不會先於畫面。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 32 處散在多個檔案 | 已拆成 5 塊畫面加 1 塊基礎加 1 塊名詞，各自合併 |
| 第 11 處要分開「還在讀」與「讀不到」 | 6.5。讀取 hook 沒有狀態的話要補，會多動一個檔案；實作站碰到就在 `tasks.md` 寫偏離 |
| 占位與內容高度不同，換成內容時版面跳 | 占位高度先照讀好之後的樣子；跳動只在資料很少時，可接受 |
| 手機版整頁占位的骨架各頁不同 | 6.6 只定原則，各頁由實作站照該頁讀好之後的樣子 |

## 跟別的規格重疊

這一份的檔案清單與 `loading-placeholder`（#1094，已做完）重疊在 `Skel.tsx`、`styles.css`、`Bell.tsx`。那一份已經上線，不用等。其他還沒做完的規格若也改 `styles.css`，加的是各自的樣式，不是同一個東西，不用等。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `loading-placeholder`（#1094） | 不是，它已上線；這邊在它的 `Skel` 上加 `shape`，`round` 保留 | 不用等 |
| #1742 task-spec-always | 是：`task/stations/Spec.tsx` 非等待時的「讀取中」那一句字，它加，這邊換成占位塊；`detail/Now.tsx` 與 `App.tsx` 只是改同一個檔案的不同處 | #1742 先加那句字，這邊沿用它的分支去換。Boundary 3 `--blocked-by` #1742 本身。`Now.tsx`、`App.tsx` 不用等 |
| #1744 implement-pr-body-files | 不是，只是改同一個檔案：`styles.css`（它加檔案清單樣式，這邊加占位樣式）、`TaskPage.tsx`（它傳 cache ref 與 `repo`，這邊改載入分支） | 不用等 |
| #1766 stale-banner-box | 不是，只是改同一個檔案：`styles.css`（它拿掉橫幅樣式）、`MobileSpec.tsx`（它包 `StaleBanner`，這邊改載入分支） | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1、2、5、6 條 | 6.2、6.6（Boundary 2–6） |
| Requirement 1 第 3 條 | 6.4 |
| Requirement 1 第 4 條 | 6.3 |
| Requirement 2 第 1、2、3、4 條 | 6.1 |
| Requirement 2 第 5 條 | 6.1、6.2 |
| Requirement 3 第 1 條 | 6.2 |
| Requirement 3 第 2 條 | 6.4 |
| Requirement 3 第 3 條 | 6.5 |
| Requirement 4 第 1、2 條 | 第 2 節 Non-Goals；9 節的斷言 |
| Requirement 5 第 1、2 條 | 6.1 |
| Requirement 5 第 3 條 | 6.1、6.2 |
| Requirement 6 第 1、2 條 | Boundary 7 |
