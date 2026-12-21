# 實作任務 — question-layout

- [ ] 1. 單選題寬度置中
- [ ] 1.1 單選題跟文章同寬、水平置中（電腦與手機）
  - `src/web/styles.css` 的 `.choice-question`：撐滿文章那一欄，選項文字在欄裡換行，不設最大寬度
  - `src/web/mobile/mobile.css` 的 `.m-shell .choice-question`：同樣的寬度與置中，保留現有的 44px 點擊高度
  - 加一條讀 CSS 的測試，寫法照 `src/web/task/gatePanels.test.tsx`
  - 可觀察完成狀態：測試讀兩份 CSS，`.choice-question` 沒有寫死的 `max-width`，而且有撐滿欄寬的寬度宣告；`.m-shell .choice-question label` 仍有 `overflow-wrap: anywhere`
  - 驗證站證據：電腦與手機各一份，單選題左右邊緣跟文章的字對齊；縮放視窗兩邊同步；長選項換行不超出
  - _Requirements: 1.1, 1.2, 1.3, 4.1_
  - _Boundary: 1. 單選題寬度置中_

- [x] 2. 底部列與補充說明收合
- [x] 2.1 新增 `AnswerBar` 元件與樣式
  - 新增 `src/web/actions/AnswerBar.tsx`，介面照 design 6.1
  - `src/web/styles.css` 加 `.answer-bar`：`position: sticky`、`bottom: 0`，背景與上框線跟 `.action-dock` 一樣
  - `src/web/mobile/mobile.css` 加 `.m-shell .answer-bar`：`position: fixed`，`bottom` 含 `56px` 與 `env(safe-area-inset-bottom)`，`max-height: 50vh`、`overflow-y: auto`；回答頁的 `.m-main` 底部留白加大
  - 新增 `src/web/actions/AnswerBar.test.tsx`
  - 可觀察完成狀態：測試顯示 — 有選項沒字時只有「補充說明」連結、沒有輸入框；點連結後輸入框出現且是 `document.activeElement`；一開始有字就展開；展開後清空仍展開；沒有選項時沒有連結、輸入框直接在、placeholder 是「回答」；展開的輸入框 placeholder 是「補充說明」、沒有另外的標題。CSS 測試顯示 `.answer-bar` 有 `position: sticky` 與 `bottom: 0`，`.m-shell .answer-bar` 有 `position: fixed` 且 `bottom` 含 `56px`
  - _Requirements: 2.1, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.2_
  - _Boundary: 2. 底部列與補充說明收合_

- [x] 2.2 電腦與手機的回答畫面改用 `AnswerBar`
  - `src/web/actions/Triage.tsx` 的 `Answer`、`DecideAnswer`：把 `Textarea`、送出鈕、提示換成 `AnswerBar`，`AnswerBar` 是回答容器的最後一個孩子
  - `src/web/mobile/MobileAnswer.tsx` 的 `answerBox` 換成 `AnswerBar`；改判狀態、「送回分辨」「不做」留在底部列外面
  - `questionsBody`、`decisionBody` 與送出的 payload 一個字都不改
  - 更新 `src/web/actions/actions.test.tsx`、`src/web/mobile/MobileAnswer.test.tsx`
  - 可觀察完成狀態：測試顯示待補充與待裁決、電腦與手機，`AnswerBar` 在回答容器的最後、提問全文與單選題不在它裡面；沒填補充說明時送出的字與改版前相同；填了補充說明（展開後）送出的字與改版前相同；`ChoiceQuestions.test.tsx` 原有的組字測試不用改就過
  - 驗證站證據：電腦與手機各一份，提問很長時送出鈕與「補充說明」連結貼在畫面底部；捲到提問最後回到原位；手機的固定列不被分頁列蓋住；點連結展開，游標在輸入框
  - _偏離原計畫：jsdom 沒有 `document.fonts`，自動長高的輸入框一畫出來就丟錯。加 `src/web/testSetup.ts` 補一個空的，在 `vitest.config.ts` 掛成 `setupFiles`。另外手機回答頁的 `.m-main` 底部留白用 `:has(.answer-bar)` 加大到固定值 200px，沒有量底部列實際高度。_
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 2. 底部列與補充說明收合_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176（`specs/mobile-diff-gate/`） | 不是，只是改同一個檔案 `src/web/mobile/mobile.css`。對方加讀 diff 的樣式，這一筆加底部列與單選題的樣式 | 不用等 |
