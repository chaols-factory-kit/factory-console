# 實作任務 — mobile-task-page

- [x] 1. A. 路由與外殼
- [x] 1.1 新路由 `m-task` 與解析
  - `src/web/route.ts` 的 `Route` 加 `{ page: "m-task"; number: number | null; raw: string }`，`parseMobile` 加 `#/m/task/<編號>`，整段比對，寫法同 `m-answer`
  - `src/web/nav/navModel.ts`、`src/web/load/pageNeeds.ts` 各加 `m-task` 的 case（`current: "home"` 與 `[]`）
  - 可觀察完成狀態：`parseRoute("#/m/task/5")` 回 `{page:"m-task", number:5, raw:"5"}`；`#/m/task/abc`、`#/m/task/0`、`#/m/task/` 的 `number` 是 `null` 且 `raw` 是網址原字；壞的百分比編碼不丟例外；`#/m/tasks` 與 `#/m/task/5` 不互相誤判。以上都有單元測試
  - _Requirements: 5.4_
  - _Boundary: A. 路由與外殼_
- [x] 1.2 屬哪一格與空殼頁
  - `src/web/mobile/MobileShell.tsx` 的 `tabOf(route, closedTask = false)`：`m-task` 時 `closedTask` 為真回 `done`，否則 `line`
  - `src/web/mobile/MobileTask.tsx`（新）：先只畫「建置中」
  - `src/web/App.tsx` 手機分支分派 `m-task` 到 `MobileTask`，並算 `closedTask`（找到那一筆且 `state` 是 `closed`）傳給外殼
  - `src/web/App.tsx` 的 `closedToRead` 加：`m-task` 且那一筆是已關的，讀那一筆，key `task:<n>`
  - 入口**不改**：`GithubLinks` 照舊開 GitHub
  - 可觀察完成狀態：`tabOf` 對開著的任務回 `line`、已關的回 `done`、找不到時回 `line`；`#/m/task/<n>` 在手機寬度畫出分頁列並標出對的那一格；寬度大於等於 640 時不畫分頁列；`closedToRead` 對已關任務的 `m-task` 回那一筆編號與 key `task:<n>`、對開著的回空。以上都有測試。產線頁與已完成頁按一筆任務仍開 GitHub，現有測試不改仍全過
  - _Requirements: 4.3, 4.4_
  - _Boundary: A. 路由與外殼_
- [x] 2. B. 任務頁與入口
- [x] 2.1 任務頁本體
  - `src/web/mobile/MobileTask.tsx` 照 design 第 6 節 B 做：返回連結、第一屏五樣與 GitHub 連結、三個預設收起的 `details`、讀取中／失敗／找不到
  - 已關任務用 `useFullTask` 讀完整版；開著的不讀
  - 內文與留言純文字畫，不當 Markdown 或 HTML
  - `src/web/mobile/mobile.css` 加任務頁樣式：可按的東西高度不低於 44px、標題與內文折行、不出現橫向捲軸、編號用 Code 樣式
  - 不 import 動作紀錄、container log、`ActionDock`、`Ask`、`StationTabs`
  - `src/web/mobile/MobileTask.test.tsx`（新）
  - 可觀察完成狀態：design 第 9 節除「入口」「桌面不動」兩列之外的每一列都有對應的測試，且全過；請求預算測試證明開著的任務進頁後 `fetch` 為 0 次、已關任務為 1 次，偽造計時器推進 60 秒不增加
  - 驗證站證據：視窗 390×844，從產線頁按一筆進來、展開三塊、很長的標題、已關任務、`#/m/task/99999` 找不到、關聯讀不到。證據裡量可按的東西高度
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 4.2, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: B. 任務頁與入口_
  - _偏離原計畫：design 第 6 節 B 寫 `MobileTask` 收 `task`、`loading`。實際收 `tasks`（整份清單，或 null 表示還沒讀完）與 `number`，自己找那一筆，因為「在等 #N」與關聯的標題連結都要整份清單。重試在 App 接 `window.location.reload()`，因為 `useLoad` 沒有可呼叫的重試。三處不能直接寫 `<button>`、`<ul>` 的設計系統規則，改用 Mantine 的 `Button` 與帶 role 的 `div`。`mergeSlim.test.tsx` 的讀取點清單加了一列。_
- [x] 2.2 入口改成進任務頁
  - `src/web/mobile/GithubLinks.tsx`：攔下 `#/task/<n>` 後改成導到 `#/m/task/<n>`，不再 `window.open`；`#/done` 照舊導 `#/m/done`
  - `src/web/mobile/mobile.test.tsx` 與其他手機測試檔裡原本斷言「開 GitHub」的測試改斷言網址換成 `#/m/task/<n>`
  - 可觀察完成狀態：在產線頁與已完成頁各按一筆任務，`location.hash` 變成 `#/m/task/<n>` 且沒有呼叫 `window.open`；框的展開與其他連結行為不變；現有桌面測試全過。以上都有測試
  - _Requirements: 4.1_
  - _Boundary: B. 任務頁與入口_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1613 mobile-cards-refresh | 不是，只是改同一個檔案（`App.tsx`、`mobile.css`） | 不用等 |
| #1614 mobile-actions | 不是，只是改同一個檔案。它加 `m-new-task`、`m-dispatch`，這一筆加 `m-task` | 不用等 |
| #1615 mobile-usage | 不是，只是改同一個檔案（`App.tsx`、`mobile.css`） | 不用等 |
