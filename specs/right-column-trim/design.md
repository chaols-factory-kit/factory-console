# 技術設計 — right-column-trim

## 1. Overview

任務頁右欄拿掉「子任務」與「執行紀錄」兩區。執行紀錄那一區現在順便負責讀輪清單與正在跑的那一輪，再用 `onShare` 交給中欄。拿掉它之前，讀取要先搬到任務頁自己。

#2328 已關掉（派工查過），執行紀錄那一塊不用掛 blocked-by。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 右欄拿掉「子任務」「執行紀錄」兩區 | 右欄剩下三區的樣式、標題、chip、決定、歷史（#2377、#2378、#2380、#2381） |
| 輪清單與正在跑的那一輪，改由任務頁讀，交給中欄的東西不變 | 改重讀的時機（#2327） |
| 兩份區塊說明改寫 | 手機版 `src/web/mobile/` |
| 左欄的「子任務」那一步照舊 | 替每一站補執行紀錄入口（#2328） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 搬讀取並拿掉執行紀錄 | 新增任務頁用的讀取，拿掉右欄的 `RunRail`，改兩份區塊說明 |
| B. 拿掉子任務 | 右欄拿掉「子任務」一區與它專用的輔助程式 |

兩塊互不依賴，各自合併後 CI 都綠。B 不動讀取，A 不動子任務。

## 4. Architecture

現在：`TaskPage` → `InfoRail` → `RunRail`（讀清單、讀正在跑的那一輪）→ `onShare` → `TaskPage` 的 `share` → 中欄各站。

之後：`TaskPage` 自己呼叫一個讀取 hook，結果直接就是 `share`，傳給中欄各站。`InfoRail` 不再知道輪。

## 5. File Structure Plan

| 檔案 | 塊 | 動作 |
|---|---|---|
| `src/web/task/run/useRunShare.ts` | A | 新增。把 `RunRail` 裡讀取的部分原封搬來 |
| `src/web/task/run/RunRail.tsx` | A | 拿掉畫面（`RunRail` 元件、`Row`、`RunningLine`）；`RunShare`、`LiveRun`、`resultText` 等別處在用的匯出留著 |
| `src/web/task/InfoRail.tsx` | A、B | A 拿掉執行紀錄那一區與 `selectedStation`、`run`、`onShare` 三個屬性；B 拿掉子任務那一區與 `ChildrenBody` |
| `src/web/task/TaskPage.tsx` | A | 用 `useRunShare` 取代 `useState<RunShare>` 與 `onShare={setShare}`；不再傳那三個屬性 |
| `src/web/relations/Children.tsx` | B | 沒有別人用就刪；有人用就留 |
| `CONTEXT.md` | A | 「container」與「關卡的 container 警示」兩節改寫 |
| `src/web/task/run/useRunShare.test.tsx` | A | 新增。接手 `RunRail` 原本讀取相關的測試 |
| `src/web/task/taskPage.budget.test.tsx` | A | 加請求預算，見第 9 節 |
| `src/web/task/InfoRail.test.tsx` | A、B | 五區改三區 |

## 6. Components & Interfaces

### 6.1 `useRunShare`（Full Block，碰讀取與輪詢）

簽名：`useRunShare(task: Task): RunShare`。`RunShare` 型別不變：`{ list: RunListState; live: LiveRun | null }`。

行為與 `RunRail` 現在逐條一樣，只有兩處不同：

| 項目 | 做法 |
|---|---|
| 清單 | `useRunList(task.number, reload)`，一次載入只讀一次 |
| 正在跑的那一輪 | `rows[0].result === null` 才有；用 `useRunningRecord`，每 5 秒，分頁隱藏就停 |
| 清單重讀時機 | 照搬：進行中而清單沒有正在跑的那一輪，每 `RERUN_INTERVAL_MS` 重讀；任務從非進行中變進行中，立刻讀一次；那一輪結束，重讀一次 |
| 右欄在不在畫面上 | **不再看。** 傳給 `useRunningRecord` 的 `onScreen` 恆回 `true`。窄視窗收起右欄，中欄的執行紀錄照樣更新 |
| 回傳 | 每次值有變才換物件，不要每次渲染都換，免得 `TaskPage` 的 effect 重跑 |

`runRows(runs, stations)` 的 `stations` 由 `task.line?.stations ?? []` 取，與 `InfoRail` 現在傳給 `RunRail` 的一樣。

### 6.2 `InfoRail`（Summary Only）

剩下三區：這筆任務、決定、歷史，順序不變，內容不動。屬性拿掉 `selectedStation`、`run`、`onShare`。`relation` 還要留：「這筆任務」的被擋住提示用它。

### 6.3 區塊說明（Summary Only）

兩份寫著「任務頁右欄的執行紀錄」的地方改成「從左欄各站進去看」。`CONTEXT.md` 的區塊說明由 `src/shared/blockHelpParse.ts` 解析，標題不改，只改內文，解析測試照過。

### 畫面欄位的來源（4.4）

沒有新欄位。右欄剩下的每一個欄位來源與現在相同。

## 7. Data Models

沒有新資料。`RunShare` 與 `LiveRun` 型別不變。

## 8. System Flows

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 讀輪清單 | 一次載入一次；進行中而沒有正在跑的那一輪時每 `RERUN_INTERVAL_MS`；那一輪結束一次 | 讀一次輪清單 |
| 讀正在跑的那一輪 | 每 5 秒，只在有正在跑的那一輪、分頁看得到時 | 讀一個 record |

跟現在一樣，沒有新增。右欄少了子任務與執行紀錄，不新增請求。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 右欄只剩三區，順序是這筆任務、決定、歷史 | `InfoRail.test.tsx` |
| 沒有子任務、關係沒讀到、讀不到，右欄都不多畫字 | `InfoRail.test.tsx` |
| 中欄拿到的輪清單與正在跑的那一輪，跟拿掉之前一樣 | `useRunShare.test.tsx`，沿用 `RunRail` 的測資 |
| `run/<k>` 開第 k 輪 | 既有 `stationSwitch` 與 `RunRail` 測試改接 `useRunShare` |
| 窄視窗收起右欄照樣讀 | `useRunShare.test.tsx`：不掛右欄也發請求 |
| 分頁隱藏停止讀 | 沿用 `useRunningRecord` 的測試 |
| **請求預算** | `taskPage.budget.test.tsx`：掛任務頁一段時間，輪清單 GET 不超過 1 次、record GET 不超過 5 秒一次；上限寫死，超過就紅。跑在 `commands.test` |
| 300 px、320 px、值最長的情況沒有擠壞 | 驗證站證據：截右欄與抽屜。實作站的完成狀態只寫測試看得到的那一半 |

## 10. Integration & Migration Notes

先合併 A 或 B 都可以。A 之前，`RunRail` 還在右欄讀取；A 是同一個 PR 內搬讀取並拿掉右欄入口，沒有兩邊同時讀的中間狀態。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `TaskPage` 的 `share` 型別從 state 變成 hook 回傳 | 要確認值穩定，不然 `useRunShare` 的使用端 effect 反覆重跑；測試要數渲染次數 |
| 刪 `RunRail` 畫面時誤刪 `RunShare`、`resultText` | 別處在用，實作站先 grep 再刪 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3 | B：`InfoRail`（6.2） |
| R1.4 | B：不動左欄，只靠既有測試守住 |
| R2.1 | A：`InfoRail`（6.2） |
| R2.2 | #2328 已關掉，A 不用掛 blocked-by |
| R2.3、R2.4 | A：`useRunShare`（6.1） |
| R2.5 | A：`useRunShare` 與 `TaskPage`（6.1） |
| R2.6 | A：`useRunShare`，`onScreen` 恆真（6.1） |
| R2.7 | A：`useRunShare` 沿用 `useRunningRecord`（6.1） |
| R2.8 | A：區塊說明（6.3） |
| R3.1、R3.2 | A、B：`InfoRail`（6.2） |
| R3.3 | 驗證站證據（第 9 節） |
| R3.4 | 第 8 節與請求預算測試 |

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #2377、#2378、#2380、#2381 | 都改 `src/web/task/InfoRail.tsx`，加的不是同一個東西。不用等，不掛 blocked-by。各自只動自己那一區，合併時以預設分支為準 |
