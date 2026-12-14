# 實作任務 — help-plain-text

- [x] 1. 說明格式：純文字與三段並存
- [x] 1.1 解析認純文字條目
  - `src/shared/model.ts` 的 `BlockHelp` 加 `plain?: string`
  - `src/server/glossary/blockHelp.ts` 的 `parseBlocks`：條目底下沒有任何 `#####` 行，就把底下全文去頭尾空行設成 `plain`，`what` 與 `terms` 是空字串；全文是空的略過；有 `#####` 的照舊三段解析
  - `src/server/glossary/blockHelp.test.ts` 加測試
  - 可觀察完成狀態：測試餵一條沒有小標題、帶項目符號與兩段文字的條目，解析結果的 `plain` 保留項目符號與分段；餵一條沒有小標題也沒有字的條目，`blocks` 裡沒有它；餵一條有「這一區是什麼」的條目，結果與改之前逐欄相同；現有的 `blockHelp.test.ts` 全部照舊通過
  - _Requirements: 3.1, 3.2, 3.5_
  - _Boundary: 說明格式：純文字與三段並存_
- [x] 1.2 說明視窗顯示純文字
  - `src/web/help/HelpDialog.tsx`：`plain` 有值就只畫一個 `Body`，不畫任何小標題，也不畫「這一區是什麼」等標題；沒有就是現在的畫面
  - `src/web/help/HelpDialog.test.tsx` 加測試
  - 可觀察完成狀態：測試開一個 `plain` 條目的視窗，畫面有那段文字與項目符號、沒有「這一區是什麼」「名詞與筆數」「你該怎麼做」；開三段條目的視窗，畫面與改之前相同；視窗標題是問號的名字
  - _Requirements: 1.8, 3.3, 3.4, 4.1_
  - _Boundary: 說明格式：純文字與三段並存_
  - 驗證：沒有可操作的畫面，沒有條目用純文字。證據指向測試

- [x] 2. 首頁六個問號換成定稿
- [x] 2.1 `CONTEXT.md` 六條與問號名稱
  - `CONTEXT.md`「區塊說明」：`待決定卡`、`重大卡`、`進行中卡`、`待派工卡` 改名為 `待決定`、`重大與重要`、`進行中`、`待派工與等待中`；原本的 `待決定` 改名為 `待決定任務`；`重讀` 名字不變
  - 這六條內文換成任務 #1256 內文「定稿」那一節的文字，一字不改，不帶 `#####` 小標題，不帶「想了解更多」；不加「異常」
  - `src/web/standing/StatusCard.tsx` 的四個 `block` 字面值照新名字；`src/web/standing/WaitingList.tsx` 的標題與 `help` 改為「待決定任務」
  - 跟著改 `coverage.test.ts`、`blockHelp.test.ts`、`statusHelp.test.ts`、`standing.test.tsx` 裡用舊名字與舊內容的斷言
  - 可觀察完成狀態：`CONTEXT.md` 區塊說明裡沒有 `待決定卡`、`重大卡`、`進行中卡`、`待派工卡` 這四個條目名，也沒有「異常」條目；測試逐字比對六條內文與定稿相同，且不含「這一區是什麼」「卡」與位置字樣；上排四個問號的名字依序是待決定、重大與重要、進行中、待派工與等待中，右欄標題與問號是「待決定任務」；覆蓋測試拿掉任一條就失敗並指出名稱，多一條前端沒用的就失敗；`checks.json` 裡 `red_blocks_merge: true` 的檢查全過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 4.2_
  - _Boundary: 首頁六個問號換成定稿_
  - 驗證站證據：點上排四個問號、右欄問號、重讀問號（要讓重讀出現），錄到視窗顯示定稿文字

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1292 parent-waiting-children | 只是改同一個檔案 `src/shared/model.ts`，它改 `Place`，這一筆加 `BlockHelp.plain`。不用等 |
| #1305 merge-queue-visible | 只是改同一個檔案 `src/shared/model.ts`，它改 `PullRequest`，這一筆加 `BlockHelp.plain`。不用等 |

第 2 塊要等第 1 塊：它用到的純文字格式由第 1 塊加。#1223 與 #1257 都已關掉，不用掛。
