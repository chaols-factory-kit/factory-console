# 實作任務 — task-queued-step

- [x] 1. B1 等待內容
- [x] 1.1 等待內容的純函式
  - 新增 `src/web/task/stations/waitLine.ts` 與測試：`waitLine(task, view)` 回 `title`、`numbers`、`more`、`text`
  - `view.kind === "waiting"` 才是「等待中」，其他（含 null）是「待派工」
  - 沒有編號時 `text` 取 `waitReason(task)`
  - 驗證：沒有可操作的畫面
  - 可觀察完成狀態：測試斷言 design 第 6 節 B1 邊界條件表每一列：擋住者 1 筆回 `等待中`、`numbers=[2602]`、`more=0`；5 筆回前 3 筆、`more=2`；`children` 回 `待派工` 與還開著的子任務編號；`spawning`、`merging`、`unknown`、`pending`、`free`、null 回 `待派工`、沒有編號、`text` 是 `waitReason`；代號不認得時 `text` 是 null。`npm test` 綠
  - _Requirements: 3.1, 3.3, 3.4, 4.1, 5.1, 5.2_
  - _Boundary: B1 等待內容_

- [x] 2. B2 等了多久
- [x] 2.1 六站做完的「待派工」不排，等了多久放進執行紀錄的時間
  - 改 `stepTime.ts`：`StepTime` 多 `waited?: number`，匯出 `WAIT_NOTE_MIN_MS`（10 分鐘）
  - 改 `stepClock.ts`：新增 `waitedTime`，開始或第一次起工人的時間讀不到、或差小於門檻，原樣回；否則多帶 `waited`
  - 改 `triageSteps.ts`、`implementSteps.ts`、`specSteps.ts`、`reviewSteps.ts`、`verifySteps.ts`、`shipSteps.ts`：`gap` 時不再排做完的「待派工」，改用 `waitedTime` 包「執行紀錄」的 `time`；目前這一步的「待派工」（含跑過又在等）照舊
  - 同一筆改這六支的測試與 `Stepper.test.tsx` 以外用到做完的「待派工」的測試（`stations.test.tsx` 等）
  - 可觀察完成狀態：每一站各一個測試斷言：等 10 分鐘整時「執行紀錄」的 `time.waited` 是 600000、9 分 59 秒時沒有 `waited`、第 1 輪（開頭 `-Infinity`）沒有 `waited`、步驟清單裡沒有 `done` 的「待派工」；跑過又在等時最後一步仍是 `current` 的「待派工」。#2636 的形狀（分辨站做完、任務已不在分辨站）整張步驟清單沒有「待派工」。`npm test` 綠
  - 改 `.factory/contract.json` 的 `preview.scenarios`：「stepper 2：需求兩輪…」那一條的 `how` 寫「待派工 18 秒」，那一步不畫了，照新的樣子改寫（任務內文寫明「改 `contract.json` 的 `preview.scenarios`」，實作站才准改那一份）
  - 驗證站證據：驗證站用 `preview.scenarios` 的「stepper 2：需求兩輪，第 1 輪退回，第 2 輪對話裡核准」（開 #/task/9130/spec/requirements），第 2 輪沒有「待派工」那一步（畫不出「等了 N」要等 B3；這一筆只錄那一步消失）
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3_
  - _Boundary: B2 等了多久_

- [x] 3. B5 預覽情境
- [x] 3.1 初始資料造出要錄的情境，登記進合約
  - _偏離原計畫：現有的初始資料沒有一種剛好對得上（擋住者沒有剛好 1 筆與 5 筆的實作站任務、母任務還開著的子任務是 3 筆、沒有做完的一輪等了多久的資料），所以全部新增。初始資料放在 `seed/issues.json`（#9711 到 #9720）、`seed/run-logs/index.json`、`seed/dispatch-waiting.json` 與 `seed/specs/queued-step-demo/`，不在 `seed.ts`（它只讀檔）。母任務 #9715 也加進 `seed/poll/clear.json`，`routes.specs.test.ts` 的功能清單多了 `queued-step-demo`。七條情境裡「在等別的任務」的 1 筆與 5 筆合成一條_
  - 動手前先讀 `seed/dispatch-waiting.json`、`src/server/line/place.ts` 的 `blockerStation` 與 `awaitingChildren`、`src/server/source/seed.ts` 的關係與任務，查下面每一種現在造不造得出來；造得出的只登記，造不出的才補初始資料。#2598 若已把任務資料搬進模組，改搬過去的位置
  - 要有的情境：做完的一輪等超過 10 分鐘（一筆）、等 10 分鐘以內（一筆）、在等別的任務的任務（擋住者 1 筆、5 筆）、在等子任務的母任務（還開著 2 筆）、沒有編號的原因（位子滿了）、讀不到原因（代號不認得）、跑過又在等
  - 改 `.factory/contract.json` 的 `preview.scenarios`：每一種各登記一條，`name`、`how`、`from` 寫 `specs/task-queued-step/`（任務內文寫明「改 `contract.json` 的 `preview.scenarios`」，實作站才准改那一份）
  - 驗證：沒有可操作的畫面
  - 可觀察完成狀態：seed 測試斷言上面七種任務各存在，且各自的 `place`、`waiting_note.code` 與關係合起來，用 `waitingOn` 判出的 `kind` 分別是 `free`（做完的一輪）、`waiting`（1 筆與 5 筆）、`children`、`free`（位子滿了）、`free`（代號不認得）；做完的一輪在標籤事件與輪列之間差超過 10 分鐘，另一筆在 10 分鐘以內；`contract.json` 是合法 JSON，`preview.scenarios` 有 7 條 `from` 為 `specs/task-queued-step/`。`npm test` 與 `npm run seed:verify` 綠
  - _Requirements: 2.1, 2.2, 3.1, 3.3, 4.1, 5.1, 5.2_
  - _Boundary: B5 預覽情境_

- [x] 4. B3 畫面
- [x] 4.1 時間格的「等了 N」與等待內容元件
  - 改 `Stepper.tsx`：`time.waited` 有值就多畫 `data-stepper-wait`，「等了 」加 `formatElapsed`
  - 新增 `WaitBody.tsx` 與測試：吃 `WaitLine`，畫「在等 #編號」或「在等子任務 #編號」，編號是連結，`more > 0` 寫「另 N 筆」，沒有編號寫短句，短句也沒有就不畫
  - 改 `src/web/styles.css`：「等了 N」橘色，窄畫面換到標題下面，沿用 `docs/design/task-stepper-2/README.md` 的時間規則
  - 可觀察完成狀態：測試斷言 `waited` 是 9300000 時畫「等了 2 小時 35 分」、沒有 `waited` 時沒有 `data-stepper-wait`；`WaitBody` 的編號是連結且 `href` 指到那一筆任務、`more=2` 時寫「另 2 筆」、沒有編號而有短句時寫短句、兩者都沒有時不畫任何東西。`npm test` 綠
  - 驗證站證據：預覽開 B5 的「做完的一輪等了很久」，中欄「執行紀錄」那一列有「等了 N」，10 分鐘以內那一筆沒有；390 寬看窄畫面的位置
  - _Requirements: 2.1, 2.2, 3.2, 3.3, 4.1, 5.1, 5.2_
  - _Boundary: B3 畫面_

- [x] 5. B4 接線
- [x] 5.1 各站目前這一步換成「等待中」或「待派工」，寫在等誰
  - 新增 `WaitViewContext.ts`（值是 `BlockView | null`，預設 null）
  - 改 `TaskPage.tsx`、`MobileStepper.tsx`：任務 `open` 且 `place.state === "queued"` 才 `useMemo` 呼叫 `waitingOn`，放進 context；其他放 null
  - 改 `Triage.tsx`、`Implement.tsx`、`Review.tsx`、`Verify.tsx`、`Ship.tsx`、`Spec.tsx`：「待派工」那一步讀 context，用 `waitLine` 的 `title`，內容用 `WaitBody`
  - 改 `SpecSteps.tsx`：拿掉舊的 `WaitBody`
  - 改 `TriageScene.tsx`：手機分辨站的 `waiting` 情境用 `WaitBody`
  - 改 `stations.test.tsx`、`triage.budget.test.tsx`；`triage.budget.test.tsx` 加請求預算那一條（design 第 9 節）
  - 可觀察完成狀態：測試斷言 context 給 `waiting` 時步驟標題是「等待中」、內容有「在等 #2602」且編號是連結；給 `children` 時標題是「待派工」、內容有「在等子任務」與子任務編號；給 null 時畫「待派工」加 `waitReason`（與改動前相同）；手機的分辨站 `waiting` 情境一樣；請求預算測試：走 10 次輪詢更新，`waitingOn` 最多被叫 10 次、`fetch` 次數不多於改動前。`npm test` 綠
  - 驗證站證據：預覽開 B5 的「在等別的任務」（1 筆與 5 筆）、「在等子任務」、「位子滿了」、「讀不到原因」各一張，電腦與 390 寬手機各一次；「等待中」寫「在等 #編號」並可點、5 筆列 3 筆加「另 2 筆」、子任務那一筆照舊叫「待派工」、讀不到原因只寫名稱
  - _Requirements: 1.2, 3.1, 3.4, 4.1, 5.1, 5.2, 6.1_
  - _Boundary: B4 接線_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`，各加自己的情境） | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`src/server/source/seed.ts`）。B5 動手時以預設分支上的位置為準 | 不用等 |
| #2656 stopped-label-unchanged | 不是，只是改同一個檔案（`TaskPage.tsx`、`seed/dispatch-waiting.json`、`.factory/contract.json`）。它在 `Panel` 加分支、在等待檔加自己的一筆，這一筆在 `TaskPage.tsx` 只包一層 context、在等待檔加自己的情境。B5 動手時先看等待檔裡有沒有已經夠用的，有就沿用、只登記 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案（`src/web/styles.css`、`Verify.tsx`、`contract.json`），改的是不同的段落 | 不用等 |
| #2675 decide-bar-unify | 不是，只是改同一個檔案（`src/web/styles.css`），改的是不同的選擇器 | 不用等 |
| #2676 task-run-log | 不是，只是改同一個檔案（`src/web/styles.css`、`Triage.tsx`、`SpecSteps.tsx`、`contract.json`）。它改「執行紀錄」那一步裡的動作清單，這一筆改「待派工」那一步與時間格 | 不用等 |
