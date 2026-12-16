# 實作任務 — remove-intake

拆法的說明：站的清單縮成七個之後，型別、前端用到入口的地方、檢查腳本會一起報錯。要讓每一塊合併後 `tsc`、測試與 `npm run seed:verify` 都是綠的，第一塊必須把這些「不改就編譯不過或檢查變紅」的地方一起改掉。後兩塊只做不影響綠燈的部分。這是對 `design.md` 第 5 節檔案歸屬的調整，只動歸屬，不動內容。

- [x] 1. 站的清單與歸站
- [x] 1.1 站清單、歸站、舊紀錄與前端、檢查腳本的連動修改
  - `src/shared/model.ts`：`STATIONS`、`Station` 聯集拿掉入口，`DecisionStation` 拿掉 `intake`
  - `src/shared/task-stations.ts`：`STATION_KEYS`、`NAMES` 拿掉 intake；`keyOfSegment("intake")` 回 `triage`；`lastWalked` 起點與 `stationStates` 的預設改 `triage`
  - `src/server/line/table.ts`：`SKILL_STATION` 與 `STATION_SKILL` 拿掉入口；新增 skill 對站的函式，`fac-intake` 與 `fac-triage` 都回分辨
  - `src/server/local/traces.ts`、`runs.ts`、`where-rounds.ts` 改用那個函式
  - `src/server/line/place.ts`：沒有狀態標籤回分辨框
  - `src/server/line/derive.ts`：站說明表拿掉入口，`walk`、`visited` 起點與沒有標籤時的現在的站改分辨
  - `src/server/line/paths.ts`：拿掉入口到分辨；回頭線改監控到分辨
  - `src/server/line/comments.ts`：第一個狀態標籤之前的留言歸分辨
  - `src/server/notify/derive.ts`：`ENTRY` 改成分辨框
  - 為了編譯與檢查不紅的最小前端改動：`src/web/map/layout.ts` 的 `CELLS` 拿掉入口項目（欄位先不動）、`src/web/icons/index.ts` 的 `BoxIcon` 拿掉入口、`src/web/detail/StationTabs.tsx` 與 `Walked.tsx` 與 `factoryRows.ts` 的入口預設與 `ORDER` 改分辨、`src/web/Trial.tsx` 的節點文字、`src/web/task/TaskPage.tsx` 把 `Intake` 的內容（任務內文與相關任務）放進分辨分頁，放在原內容之前，刪掉 `src/web/task/stations/Intake.tsx`
  - `scripts/seed-verify.mjs` 與 `scripts/seed-verify.test.mjs`：站、路、框的清單改七站，`fac-intake` 不再要求每站有紀錄，舊的 `fac-intake` 紀錄保留
  - 相關測試跟著改，並補：沒標籤與只有 `ui-branch` 的任務落分辨、通知的來源與去向是分辨框、`fac-intake` 紀錄歸分辨、`#/task/<編號>/intake` 顯示分辨分頁
  - `docs/tech-spec.md` 的資料模型表「八個 `StationView`」改成七個
  - 可觀察完成狀態：`STATIONS` 恰好是七個，不含入口；對沒有狀態標籤的任務，`place.box` 是分辨；用 `fac-intake` 當 skill 的紀錄讀出來的站是分辨；`keyOfSegment("intake")` 回 `triage`；任務頁開 `#/task/<編號>/intake` 顯示分辨分頁，且分頁裡有任務內文與相關任務；全文搜 `src/` 非測試檔，「入口」只剩註解裡「進入點」的意思；`npm test`、`npm run build`、`npm run seed:verify` 全過
  - 驗證站證據：任務頁六個分頁、第一個是分辨，分辨分頁有內文與相關任務
  - _偏離原計畫：`seed/poll/move-three.json` 原本把沒標籤與 fac-ready 的任務換到 fac-triage 當「換框」，沒標籤改落分辨之後，那幾筆換不了框、`seed:verify` 變紅。改成換到審查、驗證與規格，仍是三筆換框、仍有一筆長標題。_
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.5_
  - _Boundary: 站的清單與歸站_

- [ ] 2. 產線圖與任務頁
- [ ] 2.1 產線圖版面改七框
  - `src/web/map/layout.ts` 的 `CELLS`：分辨 `col: 1`，規格到監控依序 `col: 2` 到 `col: 7`；規格關卡 `col: 2`、審查關卡 `col: 4`、驗證關卡 `col: 5`；下排的暫停框位置不動
  - 空帶欄數由八改七，連同 `mapLayoutStyles.test.ts` 與 `styles.css` 用到欄數的地方一起改，讓兩邊的數字仍然一致
  - 產線圖上監控到分辨的回頭線說明文字仍是「新任務」
  - `src/web/map/` 與 `src/web/line/` 的測試跟著改
  - 可觀察完成狀態：`CELLS` 中排恰好七框，分辨在最左，沒有入口；三個關卡框的欄等於對應站的欄；空帶排版用七欄；`mapLayoutStyles.test.ts` 通過；`npm test` 與 `npm run build` 全過
  - 驗證站證據：產線圖七個站框，沒有入口框，監控有回頭到分辨的線，說明是「新任務」，三個關卡框在對應站的正上方
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 產線圖與任務頁_

- [x] 3. 初始資料、檢查腳本與說明文字
- [x] 3.1 說明文字與名詞對照的收尾
  - `src/web/actions/NewTask.tsx` 與其他畫面、說明文字、週報、用量頁的圖例與欄，不再把入口當成一站
  - `src/server/routes/actions.ts` 的註解改成沒有入口站
  - 名詞對照「入口 | 不是詞」那一列保留，`src/server/glossary/glossary.test.ts` 仍通過
  - 「新任務」仍只帶標題、內文與可選的模式標籤，不帶狀態標籤
  - 可觀察完成狀態：週報、用量頁與任務頁的畫面程式碼裡，沒有以入口為名的列、欄或圖例；`NewTask` 的測試仍斷言開出的任務不帶狀態標籤；`glossary.test.ts` 通過；`npm test` 與 `npm run build` 全過
  - _Requirements: 4.4, 5.1, 5.2, 5.3_
  - _Boundary: 初始資料、檢查腳本與說明文字_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1521 | 不是，只是改同一個檔案。#1521 在 `src/shared/model.ts` 加 `WaitingNote` 與 `Task.waiting_note?`，這一筆只拿掉入口；在 `scripts/seed-verify.mjs`，#1521 加等待檔的檢查，這一筆改站與路的清單 | 不用等 |
