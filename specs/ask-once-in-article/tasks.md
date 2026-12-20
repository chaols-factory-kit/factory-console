# 實作任務 — ask-once-in-article

- [x] 1. 提問分類與文章切片
- [x] 1.1 加 `classifyComment` 與 `articleSegments`
  - 在 `src/web/actions/decision.ts` 加兩個純函式；`Question` 多 `optionLines`
  - 在 `decision.test.ts` 加測試
  - 可觀察完成狀態：測試證明有選項、有「要廠主決定」標題的留言分類為提問；只有「路線：」行的分類為路線說明；認不出的分類為提問；表格與清單的選項段被切成選項段，前後的字原樣留在文字段，把所有段接回去等於原文；選項不連續時只換第一段；空字串回空陣列
  - _Requirements: 4.1, 4.2, 1.2, 1.4_
  - _Boundary: 提問分類與文章切片_

- [x] 2. 文章內單選與自己寫
- [x] 2.1 新增 `ArticleQuestion` 並改送出組字
  - 新增 `src/web/actions/ArticleQuestion.tsx`，選項段換成單選，自己寫打開輸入框並 focus
  - `ChoiceQuestions.tsx` 加 `Owns`，`questionsBody` 帶自己寫的字，拿掉「工人推薦」標記與沒人用的 `ChoiceQuestions` 元件
  - 在 `ArticleQuestion.test.tsx`、`ChoiceQuestions.test.tsx` 加測試
  - 可觀察完成狀態：測試證明提問的字在畫面上只出現一次；單選出現在原本表格的位置；沒有「工人推薦」；選自己寫後輸入框出現且是 `document.activeElement`；改選別的後輸入框不在 DOM，再選回來字還在；組字：好幾題寫「第 N 題：自己寫」接字，一題直接是字，自己寫而字是空的回空字串，補充說明接在最後
  - _偏離原計畫：規格寫 `ChoiceQuestions` 元件沒人用就刪，但電腦的 `Answer` 與手機的 `MobileAnswer` 還在用它，刪了建置會壞，而接上是第 3 塊的事。改成：元件留著（只拿掉「工人推薦」標記），另加過渡用的 `legacyQuestionsBody` 讓兩處舊畫面照舊送出；第 3 塊接上 `ArticleQuestion` 時一起刪。_
  - _Requirements: 1.2, 1.4, 2.1, 3.1, 3.2, 3.3, 3.4, 3.5_
  - _Boundary: 文章內單選與自己寫_

- [ ] 3. 接上電腦與手機的回答畫面
- [ ] 3.1 `Answer`、`DecideAnswer`、`MobileAnswer` 改用 `ArticleQuestion`
  - 桌面待補充、待裁決與手機都只畫一份提問；`triageQuestion`、`lastQuestion` 取最新的提問
  - 輸入框改成淡字「補充說明」，沒選項時是「回答」，不放「（可以不填）」
  - 可觀察完成狀態：測試證明待補充、待裁決、手機三處提問的字各只出現一次；認不出選項時是全文加「回答」輸入框，沒有「補充說明」淡字；送出的 payload 格式與改之前一致；三欄版面的元件與樣式沒有被改
  - 驗證站證據：電腦與手機各錄一段，開 #2166 形狀的待補充任務，點自己寫打開輸入框、送出前沒寫不能送
  - _Requirements: 1.1, 1.3, 2.2, 2.3, 5.1, 5.2, 5.3_
  - _Boundary: 接上電腦與手機的回答畫面_

- [ ] 4. 分辨站結果頁
- [ ] 4.1 結果頁分「結果」「問過的問題」「以前的結果」
  - 改 `src/web/task/stations/Triage.tsx`，用 `classifyComment` 分類
  - 在 `stations.test.tsx` 加測試
  - 可觀察完成狀態：測試證明結果只放最新一則路線說明，沒有路線說明時是「還沒有結果」；waiting 時問過的問題不含最新那一則提問；沒有以前的提問不出現「問過的問題」；舊路線說明收合在「以前的結果」，沒有就不出現；提問不會出現在結果裡
  - _Requirements: 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_
  - _Boundary: 分辨站結果頁_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176（`specs/mobile-diff-gate/`） | 不是，只是改同一個檔案 `src/web/mobile/mobile.css` | 不用等 |
