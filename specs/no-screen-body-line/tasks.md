# 實作任務 — no-screen-body-line

只有一個 Boundary。

- [x] 1. 判法多看內文那一行
- [x] 1.1 控制台認子任務內文那一行
  - `src/server/line/no-screen.ts` 照 `design.md` A1 加 `SPEC_NO_SCREEN`，`nothingToSee` 多收任務內文
  - `src/server/routes/read.ts` 的 `toTask` 把 `issue.body` 交給它
  - `src/shared/model.ts` 只改 `nothing_to_see` 的註解
  - 可觀察完成狀態：測試裡 A1 那張表六種寫法的結果跟表一樣；內文是空字串或 `undefined` 回 `false`；同一筆任務內文加上那一行才有 `nothing_to_see`，拿掉就沒有
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.1_
  - _Boundary: 判法多看內文那一行_
- [x] 1.2 過時的等待紀錄與跟派工對字
  - `src/shared/handling.ts` 照 `design.md` A2 把 `isCiWait` 改成 `isOutdatedWait`，多認一句
  - `src/shared/handling.dispatch.test.ts` 從 `.factory/dispatch.py` 取出認那一行的字串與「規格沒說這一筆沒有畫面」那一句來對
  - 可觀察完成狀態：測試裡有 `nothing_to_see` 時 A2 的兩句回 `auto`，沒有時回 `owner`；「讀不到任務內文」那一句回 `owner`；不在驗證關卡例外裡的任務，判法跟改之前一樣
  - 可觀察完成狀態：派工原始碼那一個字串或那一句改掉，對字的測試就失敗
  - _Requirements: 1.6, 3.2_
  - _Boundary: 判法多看內文那一行_
- [x] 1.3 預覽的初始資料與情境
  - `seed/issues/9861.json` 到 `seed/issues/9865.json` 的內文各加單獨一行「驗證：沒有可操作的畫面」
  - 新增 `seed/issues/9866.json` 與 `seed/pulls/9876.json`，照 `design.md` A4。`seed/issues/9860.json` 的子任務清單與 `seed/poll/clear.json` 加 #9866
  - `scripts/seed-verify.mjs` 的放行條件多看內文那一行，多檢查一種情況「其餘條件都成立、內文沒有那一行」
  - 跟著改 `scripts/seed-verify.test.mjs`、`src/server/seed-no-screen.test.ts`、`src/server/routes.tasks.test.ts`
  - 改 `contract.json` 的 `preview.scenarios`：「沒有畫面的子任務：自動與親自」那一條的 `how`，改成看 #9861 到 #9866，再開 #/task/9861 與 #/task/9866 看「誰處理」
  - 可觀察完成狀態：`npm run seed:verify` 通過，拿掉 #9866 就失敗；預覽六筆算出 3 筆自動、3 筆親自決定，分頁標題、鈴鐺、桌面通知是同一個數字
  - _Requirements: 1.1, 1.2, 1.5, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 判法多看內文那一行_
- [x] 1.4 名詞表補上內文那一行
  - `CONTEXT.md` 的「親自決定」「自動決定」與「區塊說明」的「待決定」三處，照 `design.md` A5 寫明證據與子任務內文都寫沒有可操作的畫面
  - `src/shared/blockHelpParse.test.ts` 逐字比對的那一段改成一樣的字
  - 可觀察完成狀態：三處都寫到子任務內文；`checks.json` 擋合併的檢查全部通過
  - _Requirements: 3.3_
  - _Boundary: 判法多看內文那一行_
  - 驗證站證據：情境「沒有畫面的子任務：自動與親自」，電腦與 390 寬手機，#9861 到 #9866 六張卡的標記、三個筆數、#9861 與 #9866 任務頁的「誰處理」

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。這一份只改現有一條情境的 `how` | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定（`queue_check`），這一份不加欄位 | 不用等 |
| #2918 merged-awaiting-ship | 不是，只是改同一批檔案。它加合併之後到哪（`Place.ship`）與它自己的情境 | 不用等 |
| #2957 lightbox-rework | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
