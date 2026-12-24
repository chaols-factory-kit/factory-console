# 實作任務 — stopped-station-question

- [x] 1. B1 挑問題
- [x] 1.1 讓挑問題認得停下來的站，並取最後輸出
  - `src/web/actions/decision.ts`：新增 `askedStation(task)` 與 `lastOutput(body)`
  - `pickSource`：`askedStation` 是站名時，只看那一站的留言，挑時間最晚、站名註記是 `dispatch` 的那一則，不要求有標題；沒有就回 null。`askedStation` 是 null 時照舊
  - `parseDecision`：`askedStation` 不是 null 而留言沒有「要廠主決定」標題時，`question` 取 `lastOutput`，沒有就取站名註記之後第一個非空行
  - `src/web/actions/decision.test.ts`：補 design 第 9 節列的 `askedStation`、`pickSource`（#2608 的形狀）、`lastOutput` 測試
  - 可觀察完成狀態：測試裡，審查站停下來、前一輪實作站有標題的留言、審查站最新一則沒標題，`pickSource` 回審查站那一則，`parseDecision(...).question` 是那一則「下面是它最後的輸出」之後程式碼框裡的原文；實作站、上線站、分辨站與不在待裁決的任務，`pickSource` 的結果與改之前一樣
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 6.3_
  - _Boundary: B1 挑問題_

- [ ] 2. B2 三站排版
- [ ] 2.0 預覽造得出「審查站停下來、沒有標題」
  - 初始資料加 #9205、#9206、#9207：照 #9203（`stopped-cut`）的形狀，標籤是 `fac-needs-decision`，停下來的站依序是審查、驗證、規格；派工留言沒有「要廠主決定」標題，有「下面是它最後的輸出」與一個程式碼框；審查那一筆前面另有一則實作站帶標題、已答過的舊提問；審查那一筆沒有 PR、沒有風險說明，加成 `seed/issues/<編號>.json` 的新檔（#2598 把初始資料拆成一筆一檔，這一筆等它，開子任務時 `--blocked-by 2598`）
  - `.factory/contract.json` 的 `preview.scenarios` 加一條 `stopped-station-question`：`how` 寫三個編號各是哪一站，`from` 是 `specs/stopped-station-question/`
  - 可觀察完成狀態：初始資料的測試讀得到 #9205、#9206、#9207，各自的 `task.place.stopped_from` 依序是審查、驗證、規格；`preview.scenarios` 有那一條
  - _Requirements: 1.4_
  - _Boundary: B2 三站排版_

- [ ] 2.1 三站停下來時用待裁決排版
  - 等 1.1 與 2.0
  - `src/web/task/TaskPage.tsx`：`PanelBody` 在 review、verify、spec 三站，`station === waitingStation`、不是 `plain`、`decideLayout(task)`、`triageAvailable(task)` 都成立時，用 `DecideScene` 包住站自己的內容；規格站此時 `Spec` 的 `waiting` 傳 `false`、不放 `ActionDock`
  - `src/web/task/stations/Review.tsx`、`Verify.tsx`：新增選填屬性 `asking`，為真時不畫「還沒有東西可看」
  - `src/web/task/TaskPage.stoppedStation.test.tsx`：新增，三站各一個停下來的例子，加「不在待裁決」「停的是別站」兩個不變的例子
  - 可觀察完成狀態：測試裡，三站各自停下來、任務在待裁決時，那一站的中欄有問題文字與回答區，送出回答時打 `/api/tasks/<編號>/answer`；審查站沒有風險說明也沒有 PR 時，畫面上沒有「還沒有東西可看」；不在待裁決，或停下來的是別站時，那一站的畫面與改之前一樣；實作站、上線站、分辨站的待裁決畫面不變
  - 驗證站證據：情境 `stopped-station-question`，錄 #9205 審查站、#9206 驗證站、#9207 規格站各一張任務頁，再用 390 寬看手機版 #9205
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 6.1, 6.2, 6.3_
  - _Boundary: B2 三站排版_

- [ ] 3. B3 手機版
- [ ] 3.1 手機版三站停下來的測試
  - `src/web/mobile/MobileAnswer.test.tsx`：補三站停下來、有標題與沒有標題的例子；測試發現手機版有別的地方沒跟上才改 `MobileAnswer.tsx`，並在這裡寫「偏離原計畫」
  - 可觀察完成狀態：測試裡，手機版 `MobileAnswer` 在審查站、驗證站、規格站停下來、任務在待裁決時，「工人問的題目」是停下來那一站最新那一則的題目（沒有標題時是最後輸出），不是更早一輪、別的站的題目；送出回答打 `/api/tasks/<編號>/answer`
  - 驗證：沒有可操作的畫面變更（只補測試），證據指向測試
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - _Boundary: B3 手機版_

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #2774 return-bar | 不動它改的檔案，不用等 |
| #2670 article-lightbox | 只是改同一個檔案 `Verify.tsx`，加的不是同一個東西，不用等 |
| #1049 showcase-preview、#2737 task-run-log-2、#2742 triage-tags | 只是改同一個檔案 `.factory/contract.json`，各加各的情境，不用等 |
| #2598 seed-one-file-each | 它把 `seed/issues.json` 拆成 `seed/issues/<編號>.json`。這一筆加的資料放在新位置，所以等它：子任務 2.0 `--blocked-by 2598`。加的不是同一個東西 |
