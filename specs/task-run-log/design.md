# 技術設計 — task-run-log

## 1. Overview

任務頁中欄 stepper「執行紀錄」那一步的內容換成新版：一行一個動作（編號、動詞、目標、狀態），做完的那一輪最上面放「工人最後說」與一行總覽，失敗紅底預設展開，超過 12 個動作只放最近 12 個，讀取中的骨架照新版排。只改前端。資料照舊取自 `RunRecord`（`src/shared/run-record.ts`），不改 server，不多請求。

畫面原稿是 `docs/design/task-run-log/`（必須遵循）。字以它的 `README.md` 為準，樣式以 `mock.html` 為準。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一個共用的動作清單元件，六站與 run 段頁都用它 | 改 server 或 `RunRecord` 型別 |
| 動詞與目標由前端從 `RunCall.name`、`RunCall.input` 推 | 多發請求、改輪詢間隔 |
| 新版骨架 | 右欄輪清單、stepper 外框與圓點與時間 |
| 手機寬度一列不換行 | 手機版任務頁自己的版面 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可獨立完成 |
|---|---|---|
| B1 動作文字 | 從 `RunCall` 推出動詞、目標、總覽那一行的字，純函式 | 是 |
| B2 動作清單 | 新版 `RunCalls`：列、展開、失敗、12 個上限、工人最後說、總覽、樣式 | 等 B1 |
| B3 骨架 | 新版讀取中骨架元件與樣式 | 等 B2（共用樣式變數與列寬） |
| B4 預覽情境 | 在預覽初始資料造出新版要錄的幾種輪，登記進合約 | 是 |
| B5 接線 | 各站與 run 段頁換用新版，拿掉舊標題與舊的退回線，改測試 | 等 B1、B2、B3、B4 |

## 4. Architecture

```mermaid
flowchart LR
  R[RunRecord] --> T[B1 動作文字]
  T --> L[B2 動作清單]
  S[B3 骨架] --> W[B5 各站接線]
  L --> W
  W --> P[中欄 stepper 那一步]
```

| 節點 | 說明 |
|---|---|
| RunRecord | 右欄已經在讀的那一份，或 `useRunRecord` 讀的那一輪。不新增來源 |
| B1 | 無狀態，不讀任何東西 |
| B2 | 只有一份本地狀態：這一輪展開了哪幾列、有沒有攤開前面的動作 |
| B5 | 每一站原本怎麼拿 record 就怎麼拿，只換畫的元件 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/task/run/callText.ts` | 新增 | B1 |
| `src/web/task/run/callText.test.ts` | 新增 | B1 |
| `src/web/task/run/RunCalls.tsx` | 改 | B2 |
| `src/web/task/run/RunCalls.test.tsx` | 新增 | B2 |
| `src/web/styles.css` | 改 | B2、B3 |
| `src/web/task/run/RunLogSkeleton.tsx` | 新增 | B3 |
| `src/web/task/run/RunLogSkeleton.test.tsx` | 新增 | B3 |
| `src/server/seed-traces.ts` | 改 | B4 |
| `src/server/seed-traces.test.ts` | 改 | B4 |
| `.factory/contract.json` | 改，只動 `preview.scenarios` | B4 |
| `src/web/task/run/RunView.tsx` | 改 | B5 |
| `src/web/task/run/RunView.test.tsx` | 改 | B5 |
| `src/web/task/stations/StationRunningLog.tsx` | 改 | B5 |
| `src/web/task/stations/StationRunningLog.test.tsx` | 改 | B5 |
| `src/web/task/stations/StationRunningLog.budget.test.tsx` | 改 | B5 |
| `src/web/task/stations/runningLog.ts` | 改 | B5 |
| `src/web/task/stations/Triage.tsx` | 改 | B5 |
| `src/web/task/stations/SpecSteps.tsx` | 改 | B5 |
| `src/web/task/stations/DoneRun.tsx` | 改 | B5 |

`seed-traces.ts` 的實際路徑與函式名，B4 動手時先 grep 確認；表裡寫的是現在 `src/server/seed-traces.test.ts` 旁邊的那一支。

## 6. Components & Interfaces

### B1 動作文字（Full Block）

`callText.ts` 匯出：

| 名字 | 簽名 | 說明 |
|---|---|---|
| `describeCall` | `(call: RunCall) => { verb: string; target: string }` | 動詞與目標，規則照原稿 README「動詞」那張表 |
| `summaryLine` | `(record: RunRecord, callCount: number, failedCount: number) => string[]` | 總覽的各段字，讀不到的段不放進陣列；呼叫端用「 · 」接 |

規則：

| 項目 | 規則 |
|---|---|
| 輸入怎麼讀 | `call.input` 是 server 截短過的字串。能 `JSON.parse` 成物件就取欄位（`command`、`file_path`、`pattern`、`path`、`skill`）；解析不了（被截斷）就用字串本身做目標，不拋例外 |
| 認不得 | 動詞用 `call.name`，目標用 `call.input` 原樣 |
| Bash 的細分 | 指令字頭是 `gh` → GitHub、`git` → git、`grep` → 搜尋、含 `vitest` 或 `npm test` → 測試（沒有範圍寫「全部」），其餘 → 指令 |
| 空輸入 | 目標是空字串，畫面那一列不畫目標 |
| 總覽各段 | 動作數、失敗數（0 不寫）、模型（`record.model`，null 不寫）、token 總數（`record.total.tokens`，null 不寫）、費用（`record.total.cost_usd`，null 不寫）。跑著的那一輪，token 與費用兩段換成一段「token 還在算」 |
| token 的字 | 100 萬以上寫「110 萬」，萬以下照 `formatTokens`。這是新增的格式，放在 `src/shared/run-text.ts` 旁邊以免兩處各寫一份：B1 在 `callText.ts` 寫 `formatTokensShort`，不改 `run-text.ts` |
| 費用的字 | 沿用 `formatCost`，但去掉「沒有」那一支（讀不到就不寫） |

所有字都是 `RunCall`、`RunRecord` 現成欄位推出來的，不需要新欄位。

### B2 動作清單（Full Block）

`RunCalls` 的 props 改成：

| prop | 型別 | 說明 |
|---|---|---|
| `steps` | `RunStep[]` | 照舊，B5 之前的呼叫端只傳這個也能編譯、能跑 |
| `record` | `RunRecord \| null`，選用 | 有帶才畫「工人最後說」與總覽；沒帶就只畫清單 |

畫面每一個欄位從哪裡來：

| 欄位 | 從哪裡來 |
|---|---|
| 編號 | 全部動作攤平後的序號（1 起），`steps.flatMap(s => s.calls)` |
| 動詞、目標 | B1 `describeCall` |
| 狀態 | `RunCall.status`（`ok`、`failed`、`blocked`、`pending`），已有 |
| 展開的完整內容 | `RunCall.input` 與 `RunCall.error`（`CallError`），已有 |
| 工人最後說 | `RunRecord.summary`，已有；`outcome` 非 null 才畫（做完） |
| 總覽 | B1 `summaryLine`，欄位都在 `RunRecord`、`RunTotal` |
| 跑著 | `RunRecord.alive === "running"`，已有 |
| 剛起來還沒有動作 | 攤平後長度 0 而 `alive === "running"` |

行為：

| 項目 | 規則 |
|---|---|
| 失敗列 | `status === "failed"`：預設展開，錯誤文字取 `error.kind === "text"` 的 `text`，`not-saved` 寫「沒有存錯誤訊息」 |
| 被擋列 | `status === "blocked"`：寫「被擋」，用既有 `Blocked` 圖示與不同於失敗的顏色 |
| 進行中 | `status === "pending"`（最後一個）：轉圈加「進行中」 |
| 展開 | 一列一個本地開關。點列頭切換。用 `<button aria-expanded>` |
| 失敗數可點 | 總覽的「N 個失敗」是按鈕：全部攤開前面的動作、展開所有列，並 `scrollIntoView` 第一個失敗列。沒有失敗就不是按鈕 |
| 12 個上限 | 動作超過 12 個，預設只畫最後 12 個，上面一顆「看前面 N 個動作」，點了全部攤開。編號仍是原本的序號（不重編） |
| 沒有內層捲動 | 拿掉 `.run-calls-scroll` 的固定高與 `overflow` |
| 「只看失敗」 | 刪掉 `Checkbox` 與它的狀態 |
| 沒有動作 | 非跑著：沿用「這一輪沒有存動作」 |
| 手機 | 列頭 `display: grid`，目標欄 `min-width: 0` 加 `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`；390 寬不換行 |
| 純文字 | 內容一律當純文字，不用 `dangerouslySetInnerHTML`，沿用現狀 |

### B3 骨架（Summary Only）

`RunLogSkeleton` 無 props：輪數一條、圓點與標題、右邊兩塊時間、總覽三塊，下面 8 列（編號、動詞、長短不一的目標）。用既有的骨架樣式（`Busy`、`BusyWhen` 所在的 `src/web/ready/ColumnBusy.tsx` 那一套），長短用固定的幾個寬度輪流，不用亂數。它畫在 stepper 那一步裡面，外框與圓點由 stepper 管，所以骨架只畫輪數那一條起的內容。

### B4 預覽情境（Summary Only）

在預覽初始資料多造幾筆輪，登記進 `contract.json` 的 `preview.scenarios`。見第 9 節與第 10 節。

### B5 接線（Summary Only）

| 地方 | 改什麼 |
|---|---|
| `StationRunningLog.tsx` | 拿掉 `Heading`；讀取中換成 `RunLogSkeleton`；`RunCalls` 傳 `record`；拿掉 `recent` 模式與 `recentStep` |
| `Triage.tsx` 的 `Running` 與 `DoneRun` | 同上；`Running` 的 `CallList` 退回路徑拿掉，一律用 `RunCalls` |
| `SpecSteps.tsx` 的 `WritingLog` 與 `DoneRun` | 同上 |
| `DoneRun.tsx` | `RunCalls` 傳 `record` |
| `RunView.tsx` 的 `Body` | `Overview` 與 `RunCalls` 的總覽重複的那幾格不再畫兩次：run 段頁照同一版，用 `RunCalls` 的「工人最後說」與總覽，舊的 `dl.run-overview` 與 `run-summary` 拿掉；讀取中換骨架 |
| `runningLog.ts` | 拿掉 `RUNNING_LOG_FALLBACK_AT`、`runningLogMode`、`RERENDER_BUDGET_MS` 與 `RECORD_BUDGET_BYTES` 若無人引用；留 `RECENT_CALLS`（`Triage.tsx` 的失敗前最後動作還在用） |

## 7. Data Models

不新增、不改。`RunCall`、`RunStep`、`RunRecord`、`RunTotal` 照舊。

## 8. System Flows

```mermaid
sequenceDiagram
  participant Rail as 右欄 RunRail
  participant Mid as 中欄 stepper 那一步
  participant Log as RunCalls
  Rail->>Rail: 輪詢那一輪的紀錄（照舊）
  Rail-->>Mid: share.live
  Mid->>Log: record
  Log->>Log: 推動詞目標，畫最後 12 列
```

被反覆叫的東西（4.6）：

| | 多久一次 | 一次做多少事 |
|---|---|---|
| `RunCalls` 重畫 | 跑著的時候，右欄每次拿到新紀錄一次（照舊，這一筆不改輪詢） | 攤平全部動作數失敗（O(n)），最多畫 12 列加總覽。n 在 300 以內是毫秒級 |
| 新增請求 | 零 | 零 |

時鐘與資料時間分開：這一筆沒有新增計時器。「進行中」的轉圈是 CSS 動畫，不是計時器。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `callText.test.ts` | 原稿動詞表每一列各一筆；JSON 與被截斷的字串；`vitest` 沒有範圍；總覽各段缺值不寫、失敗 0 不寫、跑著寫「token 還在算」；100 萬以上寫「N 萬」 |
| `RunCalls.test.tsx` | 失敗列預設展開、被擋與失敗字不同、點列展開、12 個上限與「看前面 N 個動作」、點失敗數攤開並捲到第一個失敗、沒有「只看失敗」、沒有內層捲動樣式、最後一列跑著時「進行中」、剛起來的一句 |
| `RunLogSkeleton.test.tsx` | 8 列、總覽三塊、沒有文字「讀取中」以外的字 |
| 請求預算 | 改寫 `StationRunningLog.budget.test.tsx`：數 `fetch` 次數，畫面換上新版之後與換之前一樣（零新增）；300 個動作時畫的列數不超過 12 |
| 各站接線 | `StationRunningLog.test.tsx`、`RunView.test.tsx`、`stations.test.tsx` 更新：六站與 run 段頁都沒有第二個「執行紀錄」標題與「工具呼叫」 |
| 預覽 | B4 的 seed 測試：每一種情境的輪存在、形狀對 |
| 驗證站證據 | 手機寬度 390 一列不換行、失敗紅底、跑著轉圈、骨架：由驗證站錄，見 tasks.md |

這些測試都在 `checks.json` 的 `commands.test` 裡。

## 10. Integration & Migration Notes

上線順序：B1 與 B4 先（互不依賴，都沒有可操作的畫面）→ B2 → B3 → B5。B2 合併時舊的呼叫端還是只傳 `steps`，畫面變成新的清單但沒有總覽與最後說；B5 合併才完整。這個中間狀態可以接受：每一筆合併後 CI 都綠。

**預覽情境（4.5）。** 查過 `preview.scenarios`：有「待派工變進行中」（#813 跑著）與「#112 有帶工具呼叫的輪次」（有一筆被擋）。下面這幾種現在沒有，B4 補：

| 情境 | 造法 | 驗證用在 |
|---|---|---|
| 做完、有失敗、超過 12 個動作 | seed 加一筆任務，一輪 26 個動作含 1 個失敗、1 個被擋，有 `summary`、`model`、`total` | 失敗紅底、看前面 N 個、總覽 |
| 工人剛起來 | seed 加一輪 `alive: "running"`、沒有動作 | 剛起來一句 |
| 讀不到、沒有存紀錄 | seed 加兩輪，結果分別是 `unreadable` 與 `no-record` | 兩句原因 |
| 讀取中骨架 | 網址加 `?seed-load-slow=3000`（已有，見 `task-direct-open`），骨架在那 3 秒裡 | 骨架 |
| 跑著、有進行中 | 沿用「待派工變進行中」，或 seed 多一輪 `alive: "running"` 最後一個動作 `pending` | 轉圈 |

B4 的子任務把新情境登記進 `contract.json` 的 `preview.scenarios`（`name`、`how`、`from`），任務內文寫明「改 `contract.json` 的 `preview.scenarios`」。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `call.input` 的實際形狀 | server 把 JSON 截短，截斷的字串 `JSON.parse` 會失敗。B1 的退路是用字串本身。若真實紀錄大部分是截斷的，目標會比原稿醜；到證據才看得到。不改 server 是需求寫死的 |
| 「各站紀錄」說明按鈕 | 舊 `Heading` 帶 `help="各站紀錄"`，拿掉標題之後那顆說明按鈕不在中欄了。這一筆不補，stepper 那一步的標題有沒有說明鈕是外框的事（`task-stepper-2`）。若有測試依賴它，B5 改測試 |
| 300 個動作退回線 | 舊的「超過 300 退回最近 5 個」被新的 12 個上限取代，量測測試也跟著換。見 B5 |
| 跟別的規格重疊 | 由 `push-spec.sh` 比對，有的話在下一節處理 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2636 task-decide-page | 不是，只是改同一個檔案（`.factory/contract.json`），各加各的情境 | 不用等 |
| #2643 design-folder-preview | 不是，只是改同一個檔案（`.factory/contract.json`），各加各的情境 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1 條 | B5（拿掉重複標題）、B2 |
| Requirement 1 第 2、3 條 | B1、B2 |
| Requirement 1 第 4、5、6、7 條 | B1（總覽的字）、B2（畫） |
| Requirement 1 第 8 條 | B2 |
| Requirement 2 第 1、2、3 條 | B2 |
| Requirement 2 第 4、5 條 | B2 |
| Requirement 3 第 1、2、3 條 | B2 |
| Requirement 4 第 1、2、3 條 | B1（token 還在算）、B2 |
| Requirement 5 第 1 條 | B3、B5 |
| Requirement 5 第 2、3 條 | B5 |
| Requirement 6 第 1 條 | B5 |
| Requirement 6 第 2 條 | B5（不新增請求，請求預算測試） |
| Requirement 7 第 1、2 條 | B2 |
| （情境供驗證站錄） | B4 |

B4 不對到驗收條件：它只是讓驗證站錄得到 Requirement 2、3、4、5 的情境，是 4.5 規定要排的前置。
