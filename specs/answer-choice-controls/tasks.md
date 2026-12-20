# 實作任務 — answer-choice-controls

- [x] 1. 拆題
- [x] 1.1 提問留言拆成多題
  - 在 `src/web/actions/decision.ts` 新增 `parseQuestions`，每題內重用既有的選項與推薦辨認
  - 在 `src/web/actions/decision.test.ts` 補測試
  - 可觀察完成狀態：測試顯示兩題各有 A、B 時互不干擾；各題推薦各自標出；認不出選項的題 `options` 為空；沒有題目標題時整則當一題；空字串回空陣列；既有 `parseDecision` 的測試照舊全過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 拆題_

- [ ] 2. 多題單選元件與電腦版待補充
- [ ] 2.1 多題單選元件與組字
  - 新增 `src/web/actions/ChoiceQuestions.tsx`：元件與 `questionsBody`
  - 新增 `src/web/actions/ChoiceQuestions.test.tsx`
  - 可觀察完成狀態：測試顯示推薦的選項有標記且沒有預先選取；有選項的題少選一題時 `questionsBody` 回空字串；全選時每題一行「第 N 題：選 A：<文字>」；選「自己寫」的題寫「第 N 題：自己寫」；只有一題有選項時內文是「選 A：<文字>」；全部題都沒有選項時只回補充說明
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 多題單選元件與電腦版待補充_
- [ ] 2.2 電腦版待補充改用元件
  - 改 `src/web/actions/Triage.tsx` 的 `Answer`
  - 可觀察完成狀態：測試顯示提問有選項時畫出每題單選，沒有選項時保留原本的輸入框；`DecideAnswer` 的既有測試不變且全過
  - _Requirements: 3.1, 3.2_
  - _Boundary: 多題單選元件與電腦版待補充_

- [ ] 3. 手機回答頁
- [ ] 3.1 手機回答頁用單選與 Markdown
  - 改 `src/web/mobile/MobileAnswer.tsx`：待補充畫多題單選；任務內文與提問改用 `Text`
  - 補 `src/web/mobile/mobile.css` 卡片樣式
  - 可觀察完成狀態：測試顯示有選項的題畫成單選加「自己寫」、少選時送出關著並寫出「每一題都要選一個」、送出打 `/answer` 且內文每題一行；沒有選項的題只有輸入框；提問裡的表格畫成 `table`，內文裡的 `<script>` 不進 DOM
  - 驗證站證據：手機寬度下點選每題並送出的畫面
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 5.1, 5.2_
  - _Boundary: 手機回答頁_
- [ ] 3.2 手機回答待裁決與清單連結
  - 改 `MobileAnswer.tsx`：待裁決畫題目、單選、「送回分辨」「不做」；先放著不畫回答
  - 改 `src/web/mobile/MobileHome.tsx` 的 `resolve` 與 `kindText`，必要時 `src/web/App.tsx` 傳資料
  - 可觀察完成狀態：測試顯示待裁決任務在清單的連結是 `#/m/answer/<編號>`；回答頁待裁決畫出題目與兩個動作，兩個動作各打 `/status` 的 `fac-triage` 與 `fac-wont-do`；標示先放著的任務不畫回答並寫出先放著
  - 驗證站證據：手機清單點進待裁決任務的畫面
  - _Requirements: 4.1, 4.2, 4.3_
  - _Boundary: 手機回答頁_

## 跟別的規格重疊

沒有 `push-spec.sh` 印出的重疊時不用處理。
