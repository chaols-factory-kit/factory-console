# 技術設計 — task-right-decisions

## 1. Overview

任務頁右欄的「決定」現在把每一筆決定寫成一句短句，放在項目清單裡，不能點。這次改兩處：

1. 中欄：每一站在內容之後、底部決定按鈕之前，多一塊「決定過的」，列這一站的決定全文，每一筆帶固定定位。
2. 右欄：每一筆決定畫成兩行的整列連結，點了換站並捲到中欄那一筆。

不新增資料來源，不新增請求。決定的資料是 `Task.decisions`，伺服器端 `deriveTaskDecisions` 已經在算，這次不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 右欄決定一筆兩行、整列可點、最多兩行刪節號 | 右欄區塊標題、文字分層、拿掉子任務與執行紀錄（#2377、#2379） |
| 各站中欄的「決定過的」 | 「這筆任務」的 chip（#2378）、完整歷史（#2381） |
| 點了換站並捲到那一筆、短暫標示 | 網址帶那一筆決定；重新整理後自動捲 |
| 列出全部決定：自動、親自、判不出 | 改 `decider.ts` 的判法、補決定的資料來源 |
| 寬度與換行：300 px 右欄、320 px 抽屜 | 手機版（沒有這個右欄） |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| **A. 中欄「決定過的」** | `DecidedBlock` 元件、定位 key 的共用函式、掛進各站的 Panel、樣式 | 無 |
| **B. 右欄決定列與跳轉** | `DecisionRow`、取代 `InfoRail` 的決定區、點了換站並捲過去、樣式 | A（要用 A 的定位 key 與錨點） |

A 單獨合併：中欄多一塊，右欄照舊，CI 綠。B 在 A 之後：右欄換樣式並接上跳轉。

## 4. Architecture

```mermaid
flowchart LR
  D[Task.decisions] --> R[右欄 DecisionRow]
  D --> M[中欄 DecidedBlock]
  R -- 點 --> N[換站：useTaskNav.go]
  R -- 點 --> J[TaskPageBody 的 jump 狀態]
  N --> M
  J --> M
```

| 步驟 | 說明 |
|---|---|
| 資料 | 右欄與中欄讀同一份 `Task.decisions`，不各自請求 |
| 點擊 | `DecisionRow` 是 `<a href>`，網址換成那一站，瀏覽器本身就換站；同時呼叫 `onJump` 記下要捲的那一筆 |
| 捲動 | `TaskPageBody` 的 effect 在站換好之後找 `[data-decision-key]`，`scrollIntoView` 並短暫標示，找到或確定找不到就清掉 `jump` |

不碰資料憑證，不新增伺服器路由，沒有資安規則要處理。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/decisionKey.ts` | 新增。`decisionKey(task, d)`：`d` 在 `task.decisions` 的位置，字串 `d-<n>` | A |
| `src/web/task/stations/DecidedBlock.tsx` | 新增。「決定過的」一塊 | A |
| `src/web/task/stations/rounds.ts` | 不改。沿用 `decisionsFor`（新到舊，目前沒有人用它） | A |
| `src/web/task/decisionLine.ts` | 改。匯出 `STATION`、`WHO` 兩張表給兩邊共用；`decisionLine` 保留 | A |
| `src/web/task/TaskPage.tsx` | 改。`Panel` 在規格、審查、驗證、分辨、實作、上線與子任務各站的按鈕之前放 `DecidedBlock`；B 再加 `jump` 狀態與 effect，並把 `onJump` 傳給 `InfoRail` | A、B |
| `src/web/task/DecisionRow.tsx` | 新增。右欄一筆決定 | B |
| `src/web/task/InfoRail.tsx` | 改。決定區改用 `DecisionRow`，收 `onJump` | B |
| `src/web/styles.css` | 改。`.decided-*`（A）、`.decision-row*`、`.decided-flash`（B） | A、B |

## 6. Components & Interfaces

### 6.1 `decisionKey`（Summary Only）

純函式，回傳決定在 `task.decisions` 裡的位置組成的字串。右欄與中欄用同一個函式，所以兩邊一定對得上。同一刻有兩筆決定也不會撞（用位置，不用時間）。

### 6.2 `DecidedBlock`（Full Block）

`DecidedBlock({ task, station })`。呼叫 `decisionsFor(task, station)`；結果是空的就回 `null`（Requirement 3 第 3 條）。

| 畫的欄位 | 從哪來 |
|---|---|
| 誰決定 | `Decision.who`，經 `WHO` 表（`decisionLine.ts` 匯出）。`unknown` 不寫「你」或「自動」 |
| 時間 | `Decision.at`，經既有的 `formatTime` |
| 決定的那一句全文 | `Decision.result`（已存在，取自留言第一行） |
| 定位 | `data-decision-key={decisionKey(task, d)}`，掛在每一筆的外層 |

| 規則 | 內容 |
|---|---|
| 位置 | 站的內容之後、`ActionDock` 之前，不動原有內容與按鈕 |
| 排序 | `decisionsFor` 已排好，新到舊 |
| 標題 | 「決定過的」，不帶問號 |
| 長字 | 全文，不限行數；`overflow-wrap: anywhere` |
| 標示 | 一筆帶 `data-flash` 時，底色淡出約 1.5 秒（CSS animation，不用計時器） |

邊界：站沒有決定不畫；`task.decisions` 是 `undefined`（舊資料）當空的。

### 6.3 `DecisionRow`（Full Block）

`DecisionRow({ task, decision, onJump })`，畫成 `<a>`，整列都是連結。

| 畫的欄位 | 從哪來 |
|---|---|
| 站名 chip | `Decision.station`，經 `STATION` 表對到 `Box`，圖示 `BoxIcon[box]`，用既有 `Chip` |
| 誰決定與動作 | `Decision.who` 與 `ACTION` 表（`decisionLine.ts`，匯出）。`unknown` 只寫動作 |
| 時間 | `Decision.at`，`formatTime`，等寬數字，靠右不換行 |
| 第二行 | `Decision.result`，`-webkit-line-clamp: 2`，`overflow-wrap: anywhere`，`title` 放全文 |
| 連結目標 | `stepHref(task.number, step)`：`spec` 用 `"spec"`，其他站用站名 |

行為：

| 情況 | 結果 |
|---|---|
| 點 | 網址換成那一站，並 `onJump(decisionKey(task, d))` |
| 鍵盤 | `<a href>` 本來就能 Tab 走到、Enter 點開 |
| 那一站不存在 | 網址指到走不到的站，`useFollow` 在讀完後已經會把網址補回現在的站（既有行為，不報錯）。`jump` 找不到那一筆就清掉 |

右欄的決定區：沒有決定寫淡色的「沒有決定」；標題「決定」不帶問號；區塊不設高度上限、不設捲軸。不用粗體，時間用淡色。

### 6.4 跳轉（Full Block）

`TaskPageBody` 新增 `const [jump, setJump] = useState<string | null>(null)`。

| 時機 | 做什麼 |
|---|---|
| `onJump(key)` | `setJump(key)` |
| effect，相依 `[jump, selected]` | `jump` 非空：用 `scopeRef.current` 底下 `querySelector([data-decision-key="…"])` 找。找到：`scrollIntoView({ block: "center" })`、加 `data-flash`、約 1.5 秒後在 `animationend` 拿掉、`setJump(null)`。找不到：`selected` 已經是那一筆所屬的站就 `setJump(null)`（它不存在），否則等下一次換站 |

換任務整頁重掛，`jump` 跟著清掉。

## 7. Data Models

不新增。使用既有 `Decision`（`station`、`at`、`what`、`result`、`who`）與 `Task.decisions?`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant R as 右欄 DecisionRow
  participant T as TaskPageBody
  participant M as 中欄 DecidedBlock
  U->>R: 點一筆
  R->>T: onJump(key)，網址換站
  T->>M: 站換好，畫出那一站
  T->>M: 找 key，捲進視窗並標示
```

**被叫的頻率與成本（4.6）：** 沒有輪詢、沒有計時器、沒有新請求。右欄與中欄每次畫面更新各把 `task.decisions`（每站最多 20 筆，共最多 120 筆）走一遍；跳轉的 effect 只在 `jump` 非空時查一次 DOM，一次點擊最多一次。

## 9. Testing Strategy

| 測試 | 內容 |
|---|---|
| `DecidedBlock` 單元 | 沒有決定回 `null`；多筆新到舊；每筆帶 `data-decision-key`；`unknown` 不寫「你」「自動」 |
| `DecisionRow` 單元 | 兩行；整列是 `<a>`，`href` 對；第二行有 `title` 全文；時間與站名 chip 有不換行的 class；自動、親自、判不出三種都列 |
| `InfoRail` | 沒有決定寫「沒有決定」；不加 `max-height`、`overflow` 的樣式；標題「決定」不含問號；決定區沒有粗體 |
| `TaskPage` 整合 | 點右欄一筆，網址換成那一站、中欄出現那一筆並被標示；那一站不存在時留在原站、不丟錯 |
| 位置 | `DecidedBlock` 在內容之後、`ActionDock` 之前 |
| CSS 規則 | 樣式檔裡 `.decision-row` 有 `line-clamp: 2`、`overflow-wrap: anywhere`、時間 `white-space: nowrap`；`.info-rail` 決定區沒有 `max-height`（照 `stepperStyles.test.ts` 的做法讀樣式檔字串） |
| 請求預算 | 在 `taskPage.budget.test.tsx` 的做法上加一條：渲染有決定的任務並點一筆，數 fetch 次數，增加量為 0 |
| 證據（驗證站） | 右欄 300 px 與抽屜 320 px 截圖，含最長的情況：很長的中文、英文、網址的決定內文；站名加時間都最長。由驗證站產，不由實作站 |

## 10. Integration & Migration Notes

先 A 後 B。A 合併後各站中欄就多一塊，右欄照舊；B 合併後右欄換樣式並可跳。兩塊之間任何一刻 CI 都是綠的。拿掉 A 就回到現在的樣子。

## 跟別的規格重疊

重疊的對方在 push 時由 `push-spec.sh` 列出。目前已知 #2377、#2378、#2379、#2381 也改 `InfoRail.tsx` 與 `styles.css`，各自改右欄的別的區，加的不是同一個東西。**不用等，不掛 blocked-by。** 推的時候它印出別的編號，再照它列的補。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `result` 可能很長 | 它是留言第一行，右欄用兩行刪節號擋住；中欄是全文。極端長字靠 `overflow-wrap: anywhere` |
| 規格站四份文件 | 規格的決定放在規格站每一份文件底下都會出現。跳過去用網址 `spec`，由既有的規則換成其中一份 |
| 同一站決定被 20 筆上限截掉 | 伺服器端每站只留最近 20 筆，右欄與中欄一致，不是這一筆的問題 |
| 與 #2377 等同時改 `InfoRail.tsx` | 見「跟別的規格重疊」。衝突在合併時處理 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 兩行 | 6.3 `DecisionRow` |
| R1.2 列出全部決定 | 6.3，資料用 `task.decisions`，不過濾 |
| R1.3 判不出不寫你或自動 | 6.3 誰決定與動作 |
| R1.4 站名與時間不換行、時間靠右 | 6.3 樣式 |
| R1.5 第二行兩行刪節號與提示文字 | 6.3 第二行 |
| R1.6 不加高度上限與捲軸 | 6.3 右欄決定區 |
| R1.7 沒有決定 | 6.3 右欄決定區 |
| R1.8 300／320 px 不撐出 | 6.3 樣式；第 9 節證據 |
| R2.1 點了換站 | 6.3 連結目標與 6.4 |
| R2.2 捲到那一筆並標示 | 6.4 與 6.2 標示 |
| R2.3 整列是連結 | 6.3 |
| R2.4 鍵盤 | 6.3 行為 |
| R2.5 站不存在 | 6.3 行為與 6.4 |
| R3.1 每站多一塊 | 6.2 |
| R3.2 誰、時間、全文 | 6.2 欄位表 |
| R3.3 沒有決定不畫 | 6.2 邊界 |
| R3.4 位置 | 6.2 規則與 5 的 `TaskPage.tsx` |
| R3.5 固定定位 | 6.1、6.2 |
| R3.6 原有內容不變 | 6.2 位置 |
| R4.1 不用粗體 | 6.3 |
| R4.2 標題不帶問號 | 6.3 |
| R4.3 證據截圖 | 第 9 節證據 |
