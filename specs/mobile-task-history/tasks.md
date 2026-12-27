# 實作任務 — mobile-task-history

- [ ] 1. 手機歷史頁
- [x] 1.1 手機的歷史網址與歷史頁
  - `src/web/route.ts` 認 `#/m/task/<編號>/history`，`m-task` 多回傳 `history: true`
  - `src/web/task/stepHref.ts` 加 `mobileHistoryHref`
  - `useTaskHistory` 與 `useHistoryOf` 多一個 `enabled`，預設 true
  - `MobileTask` 的 `TaskBody` 呼叫 `useHistoryOf`，這一步的 `enabled` 是「`history` 在，而且完整版不在讀」
  - `history` 在時畫新的 `MobileHistory`，它掛上時把視窗捲回最上面，回去的連結連到 `#/m/task/<編號>`
  - `src/web/App.tsx` 把 `history` 傳給 `MobileTask`
  - 可觀察完成狀態：測試看得到 `#/m/task/12/history` 解析出 `history: true`、`#/m/task/12` 沒有那個欄位、`#/m/task/12/history/3` 落到手機首頁；掛上歷史頁有「‹ 回到任務」且連到 `#/m/task/12`、有標題「完整歷史」；找不到的編號寫「找不到 #<編號>」；假時鐘走 60 秒 `/history` 剛好 1 次；任務頁（沒有 `history`）的請求次數跟現在一樣
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.12_
  - _Boundary: 手機歷史頁_
- [x] 1.2 手機的排版與拿掉的兩樣
  - `HistoryPage`、`HistoryRow`、`Source` 加 `mobile` 開關，只有手機傳
  - `history.module.css` 的手機規則全部放在 `.mobile` 底下：列換成兩行、白話最多兩行、時間與編號不換行、「原始資料」的 label 不低於 44 像素
  - 手機不畫「看這一輪」；本機紀錄只寫「本機紀錄」與行號
  - 手機標題下那一行的編號、筆數、兩個時間各自不換行，文字不變
  - 可觀察完成狀態：測試看得到手機版沒有「看這一輪」、本機紀錄沒有複製鈕而有行號（有沒有 `runsDir` 都一樣）、篩選與「原始資料」照作用且不改網址、沒有紀錄與篩完沒有的兩句、部分與全部讀不到加重試；讀樣式表看得到 `.mobile` 底下有兩行截斷、`nowrap`、44 像素、`overflow-wrap: anywhere`；既有的 `HistoryPage.test.tsx` 與 `Source.test.tsx` 原有案例不改就過
  - _Requirements: 2.7, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.13, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2_
  - _Boundary: 手機歷史頁_
- [ ] 1.3 預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條：`name`「手機完整歷史頁」，`how`「seed 模式，寬 390 與 360。開 `#/m/task/2381/history`，亮色與暗色各看一次；展開一列、勾「原始資料」各看一次。`#/m/task/999999/history` 是找不到」，`from`「specs/mobile-task-history/」
  - 可觀察完成狀態：`contract.json` 是合法 JSON，有那一條，三個欄位都不空；`npm test` 全綠
  - _Requirements: 8.2, 8.3_
  - _Boundary: 手機歷史頁_
- 驗證站證據：情境「手機完整歷史頁」。390 寬的歷史頁亮色與暗色各一張；文字最長的那一列；來源最多的那一天；360 寬一張看得出沒有橫向捲軸；展開一列一張。電腦版 `#/task/2381/history` 一張，看得出沒變

- [ ] 2. 任務頁入口
- [ ] 2.1 任務頁最下面的「完整歷史」
  - 新增 `MobileHistoryEntry` 與它的樣式，放在 `MobileTaskLists` 之後
  - `TaskBody` 的 `useHistoryOf` 改成完整版不在讀就讀，入口與歷史頁共用
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條：`name`「手機任務頁：完整歷史入口」，`how`「seed 模式，寬 390 與 360。開 `#/m/task/2381`，捲到最下面；按入口到歷史頁，再按「‹ 回到任務」」，`from`「specs/mobile-task-history/」
  - 數手機任務頁請求次數的既有測試跟著改
  - 可觀察完成狀態：測試看得到入口在「決定」之後、連到 `#/m/task/<編號>/history`；讀取中只有「完整歷史」；0 筆寫「0 件事」與「還沒有紀錄」；有資料寫件數、最近一筆的時間與一句；讀不到寫原因而連結仍在；任務頁掛上走 60 秒 `/history` 剛好 1 次，切到歷史頁再回來仍是 1 次；標籤數變了才再讀一次；已關任務只讀 1 次歷史；樣式表的入口不低於 44 像素；`contract.json` 有那一條
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 5.2, 5.6, 6.1, 6.3, 6.4, 6.5_
  - _Boundary: 任務頁入口_
- [ ] 2.2 拿掉「回電腦看歷史」的字
  - `src/web/mobile/MobileAnswer.tsx` 拿掉「歷史與關係，請在電腦版看。」整句
  - `CONTEXT.md` 的「手機答覆」區塊說明拿掉「歷史與關係要回電腦看。」
  - `src/web/mobile/MobileAnswer.test.tsx` 與 `src/shared/blockHelpParse.test.ts` 跟著改
  - 可觀察完成狀態：測試看得到手機答覆頁沒有那一句；`CONTEXT.md` 與區塊說明的測試都沒有「歷史與關係」；`npm test` 全綠
  - _Requirements: 7.1, 7.2_
  - _Boundary: 任務頁入口_
- 驗證站證據：情境「手機任務頁：完整歷史入口」。入口 390 寬與 360 寬各一張；按入口到歷史頁、再回任務頁的一段錄影。情境「文章裡的圖：任務內文與留言」的 `#/m/answer/9782` 一張，捲到最下面，看得出那一句不在
  - _Requirements: 8.1_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2826 | 不是，只是改同一個檔案（`src/web/App.tsx`、`src/web/mobile/MobileTask.tsx`、`src/web/mobile/MobileAnswer.tsx`、`.factory/contract.json`） | 不用等 |
| #2887 | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2918 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2949 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2957 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
