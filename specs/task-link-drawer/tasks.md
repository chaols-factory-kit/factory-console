# 實作任務 — task-link-drawer

- [x] 1. 連結與抽屜骨架
- [x] 1.1 判斷任務連結
  - 新增 `src/web/taskDrawer/taskLink.ts`，匯出 `taskNumberOfHref(href, repo)`，規則照 design 第 6 節
  - 可觀察完成狀態：單元測試涵蓋 `#/task/N`、`#/m/task/N`、同 repo 的 `…/issues/N`、別的 repo、`/pull/N`、編號 `0`、`007`、十位數、`repo` 是空字串；每一種的回傳值與 design 表一致
  - _Requirements: 1.3, 1.4_
  - _Boundary: 連結與抽屜骨架_
- [x] 1.2 抽屜狀態
  - 新增 `TaskDrawerContext.tsx`：`stack`、`open`、`back`、`close`、`canBack`；沒有 Provider 時 `useTaskDrawer()` 回 `null`
  - 可觀察完成狀態：測試顯示 `open` 同一筆不重複進堆疊、`back` 一次退一步、只剩一筆時 `canBack` 為假、`close` 之後再 `open` 從新的一筆開始、沒有 Provider 時回 `null`
  - _Requirements: 1.1, 2.6, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 連結與抽屜骨架_
- [x] 1.3 抽屜外殼與內容
  - 新增 `TaskLinkDrawer.tsx`、`TaskLinkDrawer.module.css`、`DrawerTask.tsx`；標頭一列（上一筆、編號、標題、開整頁、關閉）、Esc、滑入動畫與減少動態；`DrawerTask` 先直接畫 `TaskPage`，有自己的 `ReadyRegistry`
  - 在 `App.tsx` 外層包 Provider、掛抽屜；`TaskRoute` 與 `DrawerTask` 共用的部分抽成同一個函式
  - 可觀察完成狀態：測試顯示標頭五樣都在；極長標題被截斷、`title` 是全文、關閉鈕仍在；Esc 與關閉鈕關掉抽屜；開整頁把網址換成 `#/task/N` 並關掉抽屜；底下那一頁輸入框的字，在開關抽屜之後還在；`stack` 空時整個抽屜不在 DOM 裡
  - _Requirements: 1.1, 2.1, 2.2, 2.4, 2.6, 3.2, 3.3_
  - _Boundary: 連結與抽屜骨架_
  - _偏離原計畫：design 第 6 節的 `TaskLinkDrawer` props 列了 `onReread`，這一塊沒有用到它（它是塊 2「找不到」重試才接），所以沒有傳。塊 2 補上。_
- [x] 1.4 連結接線
  - `Text.tsx` 的 `a` 元件：`taskLinks` 開著且有 Provider 時，認得任務連結就攔截；`Ship.tsx`、`StationPanel.tsx`、`MobileAnswer.tsx` 的留言與內文加 `taskLinks`
  - 可觀察完成狀態：測試顯示 `#123` 與同 repo 完整網址點了呼叫 `open`；Ctrl、Cmd、Shift、Alt、滑鼠中鍵不呼叫；別的 repo 連結仍是 `target="_blank"`；沒開 `taskLinks` 的 `Text`（規格文件、證據文章、風險說明）完全不攔截；沒有 Provider 時與現在一樣
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - _Boundary: 連結與抽屜骨架_
- [x] 1.5 請求預算測試
  - 開一筆抽屜後用假計時器走 10 秒，新增請求數是 0；開一筆的請求數不超過直接開那一筆整頁的請求數；關掉後再走 10 秒是 0；上限寫死在測試裡
  - 可觀察完成狀態：測試在 `commands.test` 裡跑；把抽屜改成每秒讀一次會讓它變紅
  - _Requirements: 1.1_
  - _Boundary: 連結與抽屜骨架_
- 驗證站證據：電腦寬度，點任務內文的 `#123` 開出右側抽屜、底下那一頁還在；錄到上一筆、關閉

- [x] 2. 抽屜裡的任務頁
- [x] 2.1 單欄與三種狀態
  - `DrawerTask` 外包 `.drawerBody`，三欄改單欄（步驟列、中欄、右欄依序）；讀取失敗寫原因與重試；找不到寫「找不到」與重試（接 `onReread`）；已關掉寫「已關掉」且不放 `ActionDock`、`SpecBar`
  - 可觀察完成狀態：測試顯示抽屜裡沒有 `InfoToggle` 的收合按鈕；`full.state` 失敗時畫出原因文字與重試鈕，按下去呼叫 `full.retry`；清單裡沒有的編號畫出「找不到 #N」與重試鈕，按下去呼叫 `onReread`；已關掉的任務畫出「已關掉」，且沒有任何動作按鈕
  - _Requirements: 2.3, 2.7, 2.8_
  - _Boundary: 抽屜裡的任務頁_
  - _偏離原計畫：App 沒有「立刻重讀任務清單」的現成函式（輪詢只有計時器，沒有對外的重讀）。「找不到」的重試的預設接 `reloadPage`（App 其他地方重試一直在用的整頁重讀），抽屜會跟著關掉；`TaskLinkDrawer` 與 `DrawerTask` 有選填的 `onReread`，App 沒傳。不新增請求路由。_
- [x] 2.2 導覽隔離
  - 新增 `TaskNavContext.ts`；`useFollow.ts` 三處與 `Spec.tsx` 一處寫網址的地方改問它；`DrawerTask` 提供抽屜版；抽屜內容區加點擊委派，攔截 `a[href^="#/task/"]`；`TaskPage` 抽屜裡加 `data-in-drawer`
  - 可觀察完成狀態：測試顯示在抽屜裡點步驟、規格分頁後 `window.location.hash` 不變；抽屜裡點別筆任務連結，抽屜內容換成那一筆、`stack` 長度加一、只有一個抽屜；按修飾鍵點同一個連結沒有被攔截；抽屜外沒有 Provider 時，`useFollow` 與 `Spec.tsx` 仍然寫網址，現有測試全綠
  - _Requirements: 1.5, 2.5, 3.1_
  - _Boundary: 抽屜裡的任務頁_
  - _偏離原計畫：(1) `TaskNav` 多了 `inDrawer`，`go` 多了選填的 `{ push }`（`Spec.tsx` 原本是 `location.hash =`，整頁要維持加一筆歷史）。(2) 除了 design 列的四處，`RunRail.tsx` 點一輪與 `RunView.tsx` 的 latest 換成 run/k 也寫網址，在抽屜裡會換掉底下那一頁，所以一併改問 `TaskNav`。(3) 抽屜裡不渲染 `InfoToggle`，右欄直接放 `<aside data-open="true">`。_
- [x] 2.3 動作按鈕
  - 不新增程式；用測試鎖住抽屜裡的 `ActionDock` 與整頁行為相同
  - 可觀察完成狀態：測試在抽屜裡渲染一筆等廠主決定的任務，動作按鈕存在、可以按，按下去送出的事件與整頁相同
  - _Requirements: 2.5_
  - _Boundary: 抽屜裡的任務頁_
- 驗證站證據：抽屜裡點步驟分頁，底下那一頁網址不變；讀不到、極長標題、已關掉三種情境各一張截圖

- [ ] 3. 手機版
- [ ] 3.1 蓋滿與返回鍵
  - `TaskLinkDrawer` 在手機版寬度 `100vw`，並呼叫 `useBackCloses(open, close, true)`；開整頁先換網址再關
  - 可觀察完成狀態：測試顯示手機寬度下抽屜寬度是整個畫面；按返回只關抽屜、網址不變；連點三筆再按一次返回整個關掉；用關閉鈕關掉後 `history.length` 與開之前相同；開整頁之後不多退一步
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 手機版_
- 驗證站證據：手機寬度，抽屜蓋滿，按返回鍵只關抽屜、停在原本那一頁

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2329 left-column-by-kind | 不是，只是改同一個檔案 `src/web/task/TaskPage.tsx` | 不用等 |
