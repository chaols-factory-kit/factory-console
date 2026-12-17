# 實作任務 — mobile-actions

- [ ] 1. 路由與入口
- [ ] 1.1 兩條手機路由與頁面外殼
  - `route.ts` 加 `m-new-task`、`m-dispatch` 與 `#/m/new-task`、`#/m/dispatch`（結尾斜線可有可無）
  - `pageNeeds.ts`、`navModel.ts`、`MobileShell.tsx` 的 `tabOf` 各補兩條新路由
  - 新增 `MobileActionPage.tsx`：內容區最上面一行返回連結「更多」，指向 `#/m/more`，沿用 `.m-back`
  - `App.tsx` 手機的 `switch` 加兩個 case，各放外殼加空內容，不接重讀
  - 可觀察完成狀態：`parseRoute` 對兩個網址回對的 `Route`；`neededKeys` 回 `[]`；`tabOf` 回 `more`；兩頁渲染出一個指向 `#/m/more` 的返回連結；電腦寬度下兩個網址仍落在首頁
  - _Requirements: 1.2, 1.4, 1.5, 1.6, 1.7_
  - _Boundary: 路由與入口_
- [ ] 1.2 更多頁的兩列入口
  - `MobileMore.tsx` 最上面依序加「新任務」「跑派工」兩列，連到上面兩個網址，沿用 `.m-more-item`
  - 頂端與底部分頁列不動
  - 可觀察完成狀態：更多頁的第一列是「新任務」、第二列是「跑派工」，各自的 `href` 對；分頁列仍是五格、頂端沒有新連結；既有的更多頁列數測試改成多兩列後綠
  - _Requirements: 1.1, 1.3_
  - _Boundary: 路由與入口_

- [ ] 2. 手機新任務頁
- [ ] 2.1 新任務頁
  - 新增 `MobileNewTask.tsx`，換掉塊 1 的空內容：標題欄、內文欄、開任務按鈕、送出狀態，沒有說明文字與關卡模式
  - 送出用 `sendAction("/api/tasks", { title, body })`，只有這兩個欄位；成功清空欄位、顯示已開出、回應有 `url` 才附連結；失敗顯示原因、欄位維持；不整頁重讀
  - `mobile.css` 加這一頁的樣式：欄位與按鈕 `min-height: 44px`，長字折行
  - 可觀察完成狀態：標題空白時按鈕停用；送出的請求本文只有 `title` 與 `body`；成功後兩欄為空、畫面有「已開出」，有 `url` 時有連結、沒有時沒有連結；失敗後欄位原樣、有「送出失敗」與原因、沒有「已開出」；送出中顯示「送出中」且按鈕停用；`mobile.css` 讀得到 44px 與折行規則；新任務頁閒置推進 60 秒零次請求
  - 驗證站證據：手機寬度下開任務成功與失敗各一段
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_
  - _Boundary: 手機新任務頁_

- [ ] 3. 手機跑派工頁
- [ ] 3.1 跑派工頁
  - 新增 `MobileDispatch.tsx`，換掉塊 1 的空內容：自己持有一份 `useDispatch()`，跑派工按鈕、確認、進行中、結果（重用 `DispatchResult`），沒有說明文字
  - 按跑派工只開確認，不送出；「跑」才呼叫一次 `dispatch.onRun()`；「取消」收起不送出；進行中按鈕停用並收起確認
  - `mobile.css` 加這一頁的樣式：每個按鈕 `min-height: 44px`，確認兩顆並排，長清單折行
  - 可觀察完成狀態：按跑派工後送出函式零次呼叫、出現「跑」與「取消」；按「跑」後恰一次；按「取消」後零次且確認消失；`running: true` 時按鈕停用並顯示「派工進行中」；掛載時讀到 `running: true` 就是進行中；`jobs` 為空時寫「沒有派任何任務」；失敗時顯示原因、沒有結果清單；`mobile.css` 讀得到 44px 與折行規則；閒置推進 60 秒 `GET /api/dispatch` 不超過 1 次，進行中不超過 21 次
  - 驗證站證據：手機寬度下確認出現、取消、跑、結果各一段
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11_
  - _Boundary: 手機跑派工頁_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1615 | 不是，只是改同一個檔案（`MobileMore.tsx`、`App.tsx`、`mobile.css`）。這一筆加入口、兩個 case 與兩頁樣式；#1615 加用量區 | 不用等 |
| #1616 | 不是，只是改同一個檔案（`route.ts`、`pageNeeds.ts`、`navModel.ts`、`MobileShell.tsx`、`App.tsx`、`mobile.css`）。同一個 `Route` 聯集裡各加不同的值：這一筆是 `m-new-task`、`m-dispatch`，#1616 是 `m-task` | 不用等 |
| #1613 | 不是，只是改同一個檔案（`App.tsx`、`mobile.css`）。這一筆在手機 `switch` 加兩個 case、加兩頁樣式；#1613 改 `onMobileLive` 與卡片、規格頁樣式 | 不用等 |
