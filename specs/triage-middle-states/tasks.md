# 實作任務 — triage-middle-states

- [x] 1. 標籤樣式與圖示
- [x] 1.1 加待開工、待派工兩個圖示
  - 在 `src/web/icons/index.ts` 加兩個圖示，照設計稿用暫停與時鐘
  - 可觀察完成狀態：從圖示模組取得這兩個圖示的測試通過，而且既有的圖示測試（`Icon.test.tsx`）照樣綠
  - _Requirements: 1.3_
  - _Boundary: 標籤樣式與圖示_
- [x] 1.2 做帶圖示的標籤元件
  - 新增 `src/web/task/Chip.tsx`：圓角框、底色、圖示在字前面，字大小與行高用 `inherit`
  - 可觀察完成狀態：元件測試看得到圖示在字前面、樣式沒有設自己的字大小與行高；傳入站名、格名、狀態標籤各一個都畫得出來
  - _Requirements: 1.3, 1.4_
  - _Boundary: 標籤樣式與圖示_
  - 驗證：沒有可操作的畫面（元件還沒接上任何頁面），證據指向測試

- [x] 2. 「開始」的後端
- [x] 2.1 加改內文的寫入
  - 在 `src/server/events/writer.ts` 加 `stripParkedLine`：只拿掉內文第一行與它後面的一個空行，其他內文不動
  - _偏離原計畫：規格只寫 `stripParkedLine`，但寫回內文要一個送 PATCH 的事件函式，寫入層本來沒有。多加 `setTaskBody`（只送 body），事件函式從十三個變十四個，writer 測試的匯出清單跟著改。_
  - 可觀察完成狀態：測試覆蓋三種輸入：第一行加其餘內文、只有那一行（結果是空字串）、第一行不是「先放著」（回失敗、不送 PATCH）；已關掉的任務回失敗
  - _Requirements: 2.3_
  - _Boundary: 「開始」的後端_
- [x] 2.2 加 `start` 路由
  - 在 `src/server/routes/actions.ts` 加 `POST /api/tasks/:number/start`，並在 `src/server/app.ts` 登記；順序固定先改內文、再把 `fac-needs-decision` 換成 `fac-triage`
  - 可觀察完成狀態：測試記下的呼叫順序是先 PATCH 內文、後換標籤；改內文失敗時沒有任何換標籤的呼叫，回應是失敗；`seen` 對不上、狀態標籤不是剛好一個 `fac-needs-decision` 時回失敗而且沒有任何寫入
  - _Requirements: 2.3, 2.4_
  - _Boundary: 「開始」的後端_
  - 驗證：沒有可操作的畫面（還沒接上按鈕），證據指向測試

- [x] 3. 中欄情境與按鈕
- [x] 3.1 情境判斷
  - 新增 `src/web/task/stations/triageScene.ts`：依 design 6.3 的表，由上往下第一個成立的為準
  - 可觀察完成狀態：單元測試每一種情境至少一筆輸入；狀態標籤是 0 個或兩個以上回 `abnormal`；第二輪以上的輸入回 `waiting`、`running` 或 `failed`，並帶出上一輪的路線說明
  - _Requirements: 2.1, 3.1, 4.1, 5.1, 6.1, 8.1, 8.2, 8.3_
  - _Boundary: 中欄情境與按鈕_
- [x] 3.2 按鈕列
  - 新增 `src/web/task/stations/TriageButtons.tsx`：三顆一樣大、並排、隔一點空間，主要實心、其他框線；「開始」打 `start` 路由，「送回分辨」「判定不做」打既有的 status 路由
  - _偏離原計畫：規格寫待補充的「送回分辨」走既有的 status 路由、不新增，但那條路由只准待補充改成五個判斷標籤，不准改成 `fac-triage`，按下去會被拒。照建議改 `src/server/routes/actions.ts`：現在是 `fac-needs-info` 時多准一個 `fac-triage`，其他狀態不變，並補一條 server 測試。_
  - 可觀察完成狀態：元件測試看得到每一種情境的按鈕數量與文字（先放著 2 顆、工人失敗 1 顆、待補充與待裁決 3 顆、其餘 0 顆）；按鈕文字是「判定不做」，找不到「不做（fac-wont-do）」；按「開始」失敗時畫面顯示失敗
  - _Requirements: 1.7, 2.2, 2.4, 3.4, 4.6, 5.3, 5.4, 6.4, 7.3, 7.4, 7.5, 8.4_
  - _Boundary: 中欄情境與按鈕_
- [x] 3.3 重寫中欄
  - 重寫 `src/web/task/stations/Triage.tsx`、改 `src/web/actions/Triage.tsx` 與 `src/web/task/TaskPage.tsx`：各情境的文字、標籤、動作列表、結果收合、待補充補兩顆按鈕；拿掉「類型：」與「還沒有結果」
  - 可觀察完成狀態：元件測試每一種情境的畫面文字照 README 的表；站名、格名、狀態標籤是標籤元件，工人寫的路線說明與問題不是；畫面上找不到「還沒有結果」「類型：」「要你動手」；先放著那一句沒有「開始」按下後的步驟說明；token 與平常跑多久缺資料時，各自那半句不出現
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 2.1, 2.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 6.1, 6.2, 6.3, 7.1, 7.2, 8.1, 8.2, 8.3_
  - _Boundary: 中欄情境與按鈕_
- [x] 3.4 請求預算
  - 新增 `src/web/task/triage.budget.test.tsx`
  - 可觀察完成狀態：測試數出非 `running`、`failed` 的情境，一段時間內打紀錄路由 0 次；`running` 每次輪詢最多 1 次；超過寫死的上限測試就紅
  - _Requirements: 4.5_
  - _Boundary: 中欄情境與按鈕_
  - 驗證站證據：先放著、待派工、正在跑、工人失敗、待補充、待裁決、有結果各一張截圖，先放著按「開始」後的畫面一張

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2199 media-annotate | 不是，只是改同一組檔案（`writer.ts`、`actions.ts`、`writer.test.ts`）。它加 `commitEvidenceMarks` 與 `step-back` 的 `images`，這一份加 `stripParkedLine` 與 `start` 路由 | 不用等 |
