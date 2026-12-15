# 實作任務 — task-page-tabs

來源任務：#1392。需求見 `requirements.md`，設計見 `design.md`。

順序：1 → 2、3（互不依賴）→ 4。

- [x] 1. 外框
- [x] 1.1 `TaskPage`、分頁列、預設規則
  - 新增 `src/web/task/TaskPage.tsx`、`TaskTabs.tsx`、`defaultTab.ts`。頂端用 `decide/Header.tsx`，拿掉裡面的 `Walked` 與「任務詳情」連結
  - 選中的分頁是元件內 state，不進網址。預設只在掛載與換任務時算一次
  - 沒開的分頁不掛載
  - 可觀察完成狀態：`defaultTab` 的測試涵蓋「路由是 decide」「在待決定清單」「沒在等」「已關」四種；`TaskTabs` 測試看得到三個 `role="tab"`、`aria-selected` 只有一個是 true、左右方向鍵與 Home、End 能切；`TaskPage` 測試在重讀（換一份 `tasks`）之後選中的分頁不變
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 外框_
  - _偏離原計畫：design 6.1 說頂端用 `decide/Header.tsx` 照搬，但舊任務頁頂端 `Top` 有兩樣 Header 沒有：等派工任務的「等待中／待派工」判斷（queued-and-holding-card），與等級旁的範圍、可撤銷說明字（task-severity）。照搬會讓這兩樣從任務頁消失，所以改成 Header 吃進來（新增選用的 `tasks`、`relations`，並多一行等級說明），`Top` 刪掉，它的測試改測 Header。另外 `CacheNote`（快取標示與「更新」）原本在 `Top` 裡，design 沒提，放在 Header 下面、分頁列上面，三個分頁共用。選了這個而不是照 design 字面：字面做法會少掉兩項已上線的行為，而且沒有新增任何按鈕。_
  - _偏離原計畫：design 6.1 說 `place` 不是 `waiting` 時不畫「已等多久」，`place` 是 `null` 寫「已關掉」。Header 原本在 `place` 是 `null` 時寫「還沒有資料」且一律畫等待標籤，已照 design 改。_
  - _偏離原計畫：`TaskPage` 多一個選用的 `initialTab`，蓋過預設規則。靜態渲染的舊測試點不了分頁，需要指定看哪一頁；App 不傳。_
- [x] 1.2 「決定」分頁與舊頁面搬家
  - 新增 `src/web/task/DecideTab.tsx`，把 `DecidePage.tsx` 的 `Decision`、`Material`、`Related` 與 `Pager` 原樣搬入；刪 `DecidePage.tsx`
  - 「經過」暫放 `DetailPage` 主欄原樣，「任務」暫放側欄原樣（第 2、3 塊再整理）。刪 `DetailPage` 與 `Top` 的「決定 →」連結
  - `App.tsx` 的 `TaskRoute` 與 `DecideRoute` 合一，`decide` 路由帶 `fromDecide`；`#/decide` 不帶編號照舊換網址
  - 可觀察完成狀態：`#/decide/<編號>` 與 `#/task/<編號>` 都渲染 `TaskPage`；`#/decide` 有人在等時換成 `#/decide/<等最久那一筆>`、沒人在等時寫「沒有任務待決定」與回產線連結；編號找不到寫「找不到 #<編號>」；`Pager` 只在任務在待決定清單時出現；沒在等而選了「決定」寫「現在沒有要你決定的事」；`grep` 全 repo 沒有 `DecidePage` 的引用；`src/web/mobile/` 不在 diff 裡
  - _Requirements: 1.5, 2.6, 3.1, 3.6, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 5.5, 7.1, 7.2, 7.3_
  - _Boundary: 外框_
  - _偏離原計畫：`DetailPage.tsx` 整檔刪（`Top` 已併進 Header，沒有東西留下）。「經過」「任務」暫放的內容寫在 `TaskPage.tsx` 裡的 `TraceTemp`、`TaskTemp`，沒有先建 `TraceTab.tsx`、`TaskTab.tsx`，免得與第 2、3 塊「新增」那兩個檔案衝突；第 2、3 塊把它們換掉。暫放的「經過」連同 `JumpBar`，「任務」不含「退回上一個標籤」（按鈕只在「決定」）。_
  - _偏離原計畫：舊決定頁的測試檔改名為 `task/DecideTab.test.tsx`、`task/TaskPage.refresh.test.tsx`，讓全 repo 的程式與測試沒有 `DecidePage` 的字（`specs/` 底下舊規格文件裡的歷史引用沒動）。_
- [x] 1.3 草稿存放
  - 新增 `src/web/task/DraftStore.tsx`（`DraftProvider`、`useDraft`）。`Review.tsx`、`Triage.tsx`、`WontDo.tsx` 的輸入字改用 `useDraft`。沒有 provider 時退回 `useState`
  - `TaskPage` 以編號當 `key` 包一層 `DraftProvider`
  - 可觀察完成狀態：測試在「決定」的評論框打字、切到「經過」再切回，字還在；換到另一筆任務字清空；沒有 provider 時三個元件的既有測試照舊綠；沒有任何 `localStorage` 寫入
  - _Requirements: 6.4, 7.2_
  - _Boundary: 外框_
  - _偏離原計畫：`DraftProvider` 的 context 值要隨每次寫入換一個新物件，否則 children 沒變、React 跳過重畫，受控欄位打字看不到字（測試抓到）。副作用：任務從在等變成沒在等再變回來，打到一半的字會還在（舊決定頁會清掉）。這與 Requirement 6.4 同方向，舊測試「變回來時先前的字不還原」改成「還在」。_

- [x] 2. 經過分頁
- [x] 2.1 `TraceTab`
  - 新增 `src/web/task/TraceTab.tsx`：`BlockedNow`、`MovingNow`、`QueueTrail`（同一次 `useQueueTrail`）、`Walked`、`Timeline`、`StationTabs`、`ContainerSlot`
  - `StationPanel.tsx` 加 `traceOnly`，`StationTabs.tsx` 傳它：開著時只畫 `Notes` 與動作紀錄，不畫風險說明與證據
  - queue 的讀取結果存在 `TaskPage` 的 `useRef`（key 是編號），`TraceTab` 重掛先拿 ref 裡的；換任務清掉
  - 可觀察完成狀態：「經過」裡查不到 `[data-block="risk-note"]`、證據、任何按鈕；各站面板只有動作紀錄；切到「經過」`/queue` 讀 1 次、切走再切回仍是 1 次、換任務才再讀；「決定」開著時 `/queue` 與 `/containers` 都是 0 次
  - _Requirements: 3.2, 3.4, 3.5, 6.1, 6.2, 6.3, 6.6_
  - _Boundary: 經過分頁_
  - _偏離原計畫：design 6.4 寫 `traceOnly` 開著時「只畫 `Notes` 與動作紀錄」，但 `Notes` 就是風險說明與證據，與同一句的「不畫風險說明與證據」自相矛盾。照 Requirement 3.5「各站只留動作紀錄」，`traceOnly` 只畫站名與動作紀錄；另留「沒走過」的說明（它在解釋動作紀錄為什麼是空的，舊測試也守它）。_
  - _偏離原計畫：舊「經過」暫放內容裡的 `PullCard` 與 `TaskBody` 不在 TraceTab 清單裡，搬到 `TaskPage.tsx` 的 `TaskTemp`（「任務」暫放），第 3 塊再整理，免得這兩塊從任務頁消失。`JumpBar` 少了「PR」那顆（目標不在「經過」了）。因此 `detail.test.tsx`、`JumpBar.test.tsx`、`CacheNote.test.tsx`、`useFullTask.test.tsx` 裡指望 PR 與內文在「經過」的斷言改成指向「任務」。_
  - _偏離原計畫：queue 快取用 `useQueueTrail(number, cache)` 的第二個參數（`TaskPageBody` 的 `useRef`），`TaskPageBody` 以編號當 key，換任務時 ref 跟著重建。_

- [x] 3. 任務分頁
- [x] 3.1 `TaskTab`
  - 新增 `src/web/task/TaskTab.tsx`：`TaskSummary`、`TaskBody`、`Relations`（從 `DetailPage` 搬來）、`PullCard`、`GateCard`、`FactoryPanel`
  - 不搬舊側欄的「退回上一個標籤」，按鈕只在「決定」
  - 可觀察完成狀態：「任務」裡有內文、相關任務、PR 清單；PR 只列 PR 本身，查不到風險說明與證據；查不到任何按鈕；`DetailPage` 的舊側欄與暫放內容已刪光
  - _Requirements: 3.3, 3.4, 6.1_
  - _Boundary: 任務分頁_
  - _偏離原計畫：`DetailPage.tsx` 在第 1 塊已整檔刪，這一塊刪的是 `TaskPage.tsx` 裡暫放的 `TaskTemp` 與 `Relations`。`GateContainerAlert` 原本在暫放的側欄裡，design 6.5 沒列，但拿掉會少一項已上線的行為（容器警示），所以留在「任務」。`TaskBody` 與 `PullCard` 在第 1 塊暫放的「經過」裡也有，第 2 塊拿掉。「任務」的按鈕只剩說明的問號、專有名詞與內文的展開收起，不會動任務。_

- [x] 4. 讀取預算
- [x] 4.1 請求預算測試
  - 新增 `src/web/task/taskPage.budget.test.tsx`，照 `home-request-budget.test.tsx`：30 秒內數每支 API 的次數
  - 可觀察完成狀態：「決定」開著 `/api/tasks/:n/queue` 與 `/containers` 為 0；切到「經過」`/queue` 恰好 1 次、切回再切去仍是 1 次；全頁 `/api/poll` 只有一支且不超過預算；沒有其他新請求；超過上限測試就紅
  - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 6.7_
  - _Boundary: 讀取預算_
  - _偏離原計畫：完成狀態寫「決定」開著 `/containers` 為 0，但 `GateContainerAlert`（#173 加的，舊決定頁就有）在「決定」輪詢 `/containers`，design 8.1 與第 9 節寫錯。廠主在 #1421 回答照建議：「決定」留警示、間隔不動；「任務」拿掉警示（完整容器區塊在「經過」）。Requirement 6.2、6.6 跟著改。預算測試：「決定」queue 0、containers 不超過 30 秒除以 `CONTAINER_LIST_POLL_MS` 再加 1 次；「任務」兩支都 0。外框本來就打的 `/api/dispatch`、`/api/settings`、`/api/version`、`/api/relations` 列進已知清單。_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1402 banner-severity | 不是，只是改同一個檔案 `src/web/App.tsx`。對方改首頁，這一筆合併 `TaskRoute` 與 `DecideRoute` | 不用等 |
