# 技術設計 — task-spec-steps-live

來源任務：#2287。需求見 `requirements.md`。改的是 `specs/task-three-columns/` 的左欄，舊的那一份不改。

## 1. Overview

左欄四份規格的狀態現在只看「讀到規格沒有」，讀不到就一律當成走過。這一筆改成三件事：

1. 左欄四格的狀態改由「規格站的狀態」加「規格讀到了什麼」一起算，讀不到不再等於走過。
2. 規格站在跑或待派工時，`useSpec` 跟著首頁輪詢重讀。
3. 正在寫的那一份，中欄放這一輪的執行紀錄，跟隨時自動選到它。

不動後端、不新增請求種類、不動核准流程。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 四格照實際狀態顯示（需求 1、2、3） | 其他站的左欄顯示 |
| 規格站在跑時重讀規格（需求 4） | 核准、退回的按鈕與流程 |
| 正在寫的那一份放執行紀錄（需求 5） | 執行紀錄本身的畫面樣式 |
| 動作太多時退回最近動作（需求 5.5） | 分辨站中欄（#2288） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 左欄狀態規則 | `taskSteps` 與 `SpecState` 型別：四格怎麼算、讀不到怎麼顯示 |
| 2 | 規格重讀 | `useSpec` 在規格站跑或待派工時跟輪詢重讀 |
| 3 | 正在寫的那一份的執行紀錄 | 跟隨選到它、中欄放執行紀錄、太多動作時退回最近動作 |

順序：1 先。2 與 3 都依賴 1 新增的 `SpecState` 與狀態規則，各自 `--blocked-by` 1。2 與 3 彼此不依賴。

## 4. Architecture

資料流不變：首頁輪詢 → `App.tsx` 的 `useSpec` → `TaskPage` 的 `taskSteps` → `StepRail`；中欄 `Panel` → `Spec`。右欄 `RunRail` 已經每 5 秒讀正在跑的那一輪，結果經 `onShare` 放進 `share.live`，中欄共用，不另外請求。

新增的只有判斷：「規格站現在在跑或待派工」。它從 `stationStates` 的現在站與 `task.place.state` 得到，`taskSteps` 與 `useSpec` 用同一個函式，不各寫一份。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/task/steps.ts` | 改：四格狀態規則；`SpecState` 加 `"none"` | 1 |
| `src/web/task/specStep.ts` | 改：新增 `specStationActive(task)`；`writingStep` 在讀不到規格時，規格站在跑就回「需求」 | 1 |
| `src/web/task/TaskPage.tsx` | 改：`specFiles` 把 none 與 failed 分開傳；`specDocStep` 跟隨時用新規則；把正在寫的那一份交給 `Spec` | 1、3 |
| `src/web/detail/useSpec.ts` | 改：`active` 時跟 stamp 重讀，且不被「已讀過就不重讀」那一行擋掉 | 2 |
| `src/web/task/stations/Spec.tsx` | 改：正在寫的那一份放執行紀錄，不是「還沒寫」或骨架 | 3 |
| `src/web/task/run/liveLog.ts` | 新增：`FULL_LOG_MAX_CALLS` 與 `pickLog(record)`（整份或最近動作） | 3 |
| `src/web/task/steps.test.ts` | 改：新規則的測試 | 1 |
| `src/web/detail/useSpec.test.tsx` | 改：重讀與請求預算的測試 | 2 |
| `src/web/task/stations/Spec.test.tsx` | 改：正在寫的那一份的測試 | 3 |

## 6. Components & Interfaces

### 6.1 左欄狀態規則（Full Block）

`SpecState`（`steps.ts`）：`feature | "loading" | "none" | null`。`"none"` 是新增：列表裡找不到這一筆的規格。`null` 維持「讀取失敗」。`TaskPage` 的 `specFiles` 照 `useSpec` 的 phase 對應：`idle`、`loading` → `"loading"`；`none` → `"none"`；`failed` → `null`；`loaded` → feature。

`specStationActive(task)`：規格是現在站，而且 `task.place.state` 是 `running` 或 `queued`（待派工）回 `true`。

四格的狀態，由上往下第一條符合的：

| 條件 | 需求 | 畫面 | 設計 | 任務 |
|---|---|---|---|---|
| 規格站在跑，規格是 loading／none／null | 進行中，帶跑了多久，能點 | 還沒走到，不能點 | 還沒走到，不能點 | 還沒走到，不能點 |
| 規格站待派工，規格是 loading／none／null | 待派工，能點 | 同上 | 同上 | 同上 |
| 規格是 `null`，規格站不在跑 | 「讀不到」，不能點 | 同左 | 同左 | 同左 |
| 規格是 `"none"`，規格站不在跑 | 「讀不到」，不能點 | 同左 | 同左 | 同左 |
| 規格是 `"loading"`，規格站不在跑 | 空白備註，不打勾，不能點 | 同左 | 同左 | 同左 |
| 規格讀到了 | 照 spec.json 三道算，見下 | 見下 | 照三道 | 照三道 |

規格讀到了時，每一份：

| spec.json | 規格站有在跑或待派工 | 狀態 | 備註 | 能點 |
|---|---|---|---|---|
| `approved` | 不論 | 走過（打勾） | 已核准 | 能 |
| `generated` 沒核准 | 不論 | 等你核准 | 等你核准 | 能 |
| 都沒有，而且是第一份沒寫好的 | 在跑 | 進行中 | 跑了多久 | 能 |
| 同上 | 待派工 | 待派工 | 待派工 | 能 |
| 同上 | 都不是 | 還沒走到 | 還沒寫 | 不能 |
| 都沒有，不是第一份沒寫好的 | 不論 | 還沒走到 | 還沒寫 | 不能 |

畫面那一格：看 `files` 有沒有 `ui/*.html`。有方案：狀態與備註跟需求一起走，能點。沒有方案：需求還沒寫好時是「還沒走到」不能點；需求寫好了仍沒有方案是「跳過」不能點。規格是 loading／none／null 時一律是還沒走到、不能點。

「規格」本身維持不能點，`asTitle` 那條不動。

邊界：規格站在跑、規格已讀到、三份都 `generated`：沒有「正在寫的那一份」，三份照核准狀態顯示，沒有進行中。

欄位來源（4.4）：

| 畫面上的欄位 | 從哪來 |
|---|---|
| 狀態與備註的文字 | `StepStatus` 與 `DOC_STATE_NOTE`（已有） |
| 跑了多久 | `task.place.since` 與 `elapsed()`（已有） |
| 待派工 | `task.place.state === "queued"`（已有） |
| 讀不到 | `SpecState` 為 `null` 或 `"none"`（`"none"` 新增） |
| 有沒有畫面方案 | `SpecFeature.files`（已有） |
| 三道的核准 | `gateStates(spec.spec_json)`（已有） |

### 6.2 規格重讀（Full Block）

`useSpec(task, stamp, seedQuery)` 的簽名不變。

- `active = specStationActive(task)`。`follows = inGate || active`。`stampDep = follows ? stamp : null`。
- 「不在規格關卡且已讀過這一筆就不重讀」那一行，改成「不 follows 且已讀過」。
- 重讀照舊：不回 loading、失敗不蓋掉舊的（`prev.phase === "loaded"` 就保留）、舊回應不蓋新的、內容相同不換物件。
- `active` 時列表找不到規格，結果是 `none`，下一個 stamp 再讀；不寫成 failed。
- `active` 轉成 `false` 又不在規格關卡：下一次 effect 照舊停止，不再重讀。

邊界：換任務時 `lastWanted` 重設，照舊進 loading。

### 6.3 正在寫的那一份的執行紀錄（Full Block）

跟隨時：`specDocStep(feature, "follow")` 在 `feature === null` 而規格站在跑時回 `spec-requirements`（現在就是這樣，只要左欄能列出四份，`docsListed` 為真）。`writingStep` 在 feature 為 null 且規格站在跑時回 `spec-requirements`。

`Spec` 新增一個 `writing: boolean`：

| 這一份 | 中欄放 |
|---|---|
| 正在寫（`writing`） | 這一輪的執行紀錄，取自 `share.live`（右欄已讀的那一份） |
| 寫好了 | 規格內容，不放執行紀錄 |
| 還沒走到 | 不能點，進不來 |

`pickLog(record)`：

- 動作數 ≤ `FULL_LOG_MAX_CALLS`：回整份。
- 動作數 > `FULL_LOG_MAX_CALLS`：回最近 `RECENT_CALLS` 個，並在上面寫「動作很多，只列最近的」。
- `share.live` 還沒有（右欄還沒讀到）：寫「讀取中」，不自己發請求。
- `share.live` 失敗：寫「讀取失敗」加原因，並且這個框照樣畫出來。

`FULL_LOG_MAX_CALLS` 的數字由第 9 節的量測決定，**先設 200**，量測不過再調。

跟 #2288 對齊：兩邊共用 `FULL_LOG_MAX_CALLS` 與 `pickLog`，各自接上自己那一站的中欄。

## 7. Data Models

沒有新資料。不改 `spec.json`、不改 API。`SpecState` 多一個值 `"none"`，只在前端。

## 8. System Flows

規格站開始跑到第一份寫好：

1. 廠主打開任務頁。`task.place` 是規格站，`running`。`useSpec` 讀列表，找不到 → `none`。
2. 左欄：需求進行中，其餘三份還沒走到。跟隨選到需求。中欄放 `share.live` 的執行紀錄。
3. 工人推上去 `spec/2287`。下一個輪詢 stamp 換了，`useSpec` 重讀，找到、讀到 → `loaded`。
4. 需求還沒 `generated`：仍是進行中。`generated` 之後：需求等你核准、設計進行中。

多久一次 × 一次多貴（4.6）：

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 規格重讀（`active` 時） | 每個首頁輪詢（`POLL_INTERVAL_MS`）一次 | 還沒找到名字：讀一次列表。找到之後：讀一個功能的全文。不會兩個都讀 |
| 執行紀錄 | 0 次額外請求 | 共用右欄每 5 秒那一份 `share.live` |
| 整份執行紀錄的重畫 | 每 5 秒一次 | 動作數 ≤ 200：畫全部。> 200：畫最近 `RECENT_CALLS` 個 |

`active` 結束就不再重讀。其他任務頁的請求數不變。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `taskSteps` 規則表 | 6.1 的每一列：在跑、待派工、讀不到、none、loading、已讀到的每種核准組合、畫面有無方案 |
| `taskSteps` 不打勾 | 沒有任何一種「讀不到」會產生走過的規格格（需求 3.3） |
| `useSpec` 重讀 | `active` 時 stamp 換了就重讀；`active` 結束就停；失敗不蓋掉已讀到的；none 之後讀到會變 loaded |
| **請求預算** | `active` 時，模擬 10 次輪詢：列表最多讀 10 次、找到之後全文每次一次、列表不再讀；`share.live` 的請求數是 0。超過上限就紅。跑在 `checks.json` 的 `commands.test` |
| `pickLog` | 剛好 200 個回整份、201 個回最近的並帶說明、0 個、`live` 沒有、`live` 失敗 |
| 跟隨 | 規格站在跑、規格讀不到：自動選到需求，中欄是執行紀錄的框 |
| 重畫成本 | 在測試裡用 200 個動作量一次整份重畫的時間，寫死一個寬鬆的上限，超過就紅；上限與 `FULL_LOG_MAX_CALLS` 在量測後一起定 |

驗證站證據：左欄四格在規格站跑的畫面、寫好一份之後的畫面，見 `tasks.md`。

## 10. Integration & Migration Notes

先合併第 1 塊（狀態規則），再合併 2、3，順序見第 3 節。第 1 塊單獨合併時，規格站在跑的畫面已經正確（不再假打勾），只是重讀與執行紀錄還沒有；CI 不會紅。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `FULL_LOG_MAX_CALLS` 的數字 | 先設 200，是猜的。實作站量了之後在 `tasks.md` 的「偏離原計畫」寫出量到的數字 |
| 整份重畫的實際時間 | 還沒量。量到超過上限時，退回最近動作就是需求 5.5 |
| 「待派工」時有沒有執行紀錄 | 還沒開跑，右欄沒有這一輪。中欄寫「讀取中」，不報錯 |
| 規格站待派工與 `task.place.state` 的值 | 實作站要先確認 `queued` 的實際字串，對不上就停下來回報 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.4 | 6.1 第一、二列 |
| R1.3 | 6.1 末段（`asTitle` 不動） |
| R2.1–R2.4 | 6.1 讀到之後那張表 |
| R2.5、R2.6 | 6.1 畫面那一格 |
| R3.1–R3.3 | 6.1 第三、四列 |
| R4.1–R4.4 | 6.2 |
| R5.1 | 6.3 跟隨 |
| R5.2、R5.3 | 6.3 表 |
| R5.4、R5.5 | 6.3 `pickLog` |

每一塊都有驗收條件對到：6.1 對需求 1、2、3；6.2 對需求 4；6.3 對需求 5。

## 跟別的規格重疊

待 `push-spec.sh` 列出後補上。
