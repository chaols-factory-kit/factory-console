# 實作任務 — task-three-columns

- [x] 1. 步驟與網址
- [x] 1.1 步驟的狀態判定
  - 新增 `src/web/task/steps.ts`：`StepKey`、`StepStatus`、`Step`、`taskSteps`；把 `clickable` 的規則搬進來
  - 七種狀態、第 N 輪、要重走、子任務 K／N、規格沒有 `ui/` 時畫面標「不用走」，各有單元測試
  - 先查 `task.line.stations` 有沒有工人失敗的欄位；沒有就在 PR 內文「給其他任務」那一節寫明這一種暫時歸成哪一種
  - 可觀察完成狀態：單元測試涵蓋七種狀態各一個案例；同一時間最多一步是 `running`；規格尚未讀到時畫面那一步能點。沒有畫面，驗證寫「沒有可操作的畫面」
  - _Requirements: 2.1, 2.3, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_
  - _Boundary: 步驟與網址_
- [x] 1.2 網址對照
  - 新增 `src/web/task/stepHref.ts`；改 `src/web/route.ts`，認得 `body` 與 `spec/<份>`，舊網址與 `intake` 別名照舊，認不得的仍是 `"unknown"`
  - 可觀察完成狀態：`route.test.ts` 有 `#/task/12/body`、`#/task/12/spec/requirements`、`/spec/ui`、`/spec/design`、`/spec/tasks`、`#/task/12/spec`、`#/task/12/intake`、`#/task/12/trace` 的案例，既有案例照樣綠；`stepHref` 與 `parseRoute` 互轉測過
  - _Requirements: 4.1, 4.2, 4.4_
  - _Boundary: 步驟與網址_

- [ ] 2. 外框、header、左欄
- [ ] 2.1 三欄外框與 header
  - 新增 `ThreeColHead.tsx`，改 `TaskPage.tsx` 換外框為 header 加三欄；拿掉「你當初要什麼」，`TaskHead.tsx` 同步改
  - 右欄先放一個佔位區，裡面是現有的 `Relations`，不讓現有資訊消失
  - 左右欄固定、只有中間捲
  - 可觀察完成狀態：元件測試看到 header 只有編號、標題、一個狀態、GitHub 連結，子任務多主任務連結，沒有「你當初要什麼」；點狀態會跳到現在的站；`loading` 與 `full` 的早退分支原樣。驗證站證據：寬視窗只有中間捲
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 6.1, 6.4, 7.6_
  - _Boundary: 外框、header、左欄_
- [ ] 2.2 左欄
  - 新增 `StepRail.tsx` 取代 `LineTabs`；選中不只靠顏色；上下鍵只在能選的步驟之間移動；不能選的寫原因並照現在做法提示；網址換步驟用 replace
  - `Spec.tsx` 加指定開哪一份文件的參數，不動載入分支；選到內文顯示 `Task.body`
  - 可觀察完成狀態：元件測試涵蓋換步驟左右欄不變、上下鍵略過不能選的、輪詢帶來新的站時不跳走只出提示、換步驟再換回來草稿還在、沒開的步驟不掛載；請求預算測試換七次步驟的 `fetch` 次數不超過寫死的上限；`/api/poll` 仍只有一個；現有 `TaskPage` 測試照樣綠。驗證站證據：七種狀態的長相與「正在跑」在看別處時仍標出
  - _Requirements: 2.2, 2.4, 2.5, 2.6, 3.1, 3.10, 4.3, 4.5, 4.6, 7.1, 7.2, 7.3, 7.4, 7.5, 7.7, 8.1, 8.2, 8.3_
  - _Boundary: 外框、header、左欄_

- [ ] 3. 右欄
- [ ] 3.1 右欄各區
  - 新增 `InfoRail.tsx` 取代佔位區：這筆任務（等級、類型、誰處理、PR、CI、commit、擋住它的）、子任務、決定、標籤經過、其他動作；新增 `kindName()`，類型寫中文
  - 某一區讀取失敗寫出失敗；沒有子任務寫「沒有子任務」
  - 可觀察完成狀態：元件測試看到五區各自的內容、類型是中文不是標籤代號、沒有子任務的字、一區失敗其他區照常；換步驟右欄不變；右欄不新增 `fetch`
  - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 8.1, 8.3_
  - _Boundary: 右欄_
- [ ] 3.2 合併佇列的經過
  - 放在「這筆任務」的 PR 那一行下面，只在卡住時展開；展開才掛載 `useQueueTrail`，沿用 `queueCache`
  - 可觀察完成狀態：元件測試看到沒卡住時不掛載、不發請求；卡住展開才請求一次；切走再回來不重讀
  - _Requirements: 5.4, 7.3, 7.5_
  - _Boundary: 右欄_

- [ ] 4. 窄視窗
- [ ] 4.1 資訊按鈕
  - 新增 `InfoToggle.tsx`：視窗寬度不夠放三欄時，右欄收成「資訊」按鈕，點了顯示同一個 `InfoRail`
  - 可觀察完成狀態：元件測試看到窄時右欄不佔欄、有「資訊」按鈕，點了顯示右欄內容，按鈕只改畫面不發請求。驗證站證據：窄視窗錄一次
  - _Requirements: 6.2, 6.3, 8.3_
  - _Boundary: 窄視窗_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1772 loading-skeleton-all | 不是，只是改同一個檔案（`TaskPage.tsx`、`task/stations/Spec.tsx`），它改載入分支的占位塊，這一筆不碰那幾處 | 不用等 |
