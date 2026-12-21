# 實作任務 — task-spec-steps-live

- [x] 1. 左欄狀態規則
- [x] 1.1 `SpecState` 加 `"none"`，新增 `specStationActive`
  - `steps.ts` 的 `SpecState` 加 `"none"`；`specStep.ts` 新增 `specStationActive(task)`：規格是現在站，而且 `task.place.state` 是跑或待派工才回 `true`
  - `TaskPage.tsx` 的 `specFiles` 把 `none` 與 `failed` 分開傳
  - 可觀察完成狀態：`specStationActive` 的測試涵蓋跑、待派工、規格站以外、`place` 為 null 四種；`specFiles` 對 idle、loading、none、failed、loaded 各傳出不同的值
  - _Requirements: 1.1, 1.4, 3.1_
  - _Boundary: 左欄狀態規則_
- [x] 1.2 四格照設計 6.1 的兩張表算
  - 規格站在跑或待派工而規格讀不到：需求進行中或待派工，其餘三份還沒走到、不能點
  - 規格讀不到而規格站不在跑：四格「讀不到」，不打勾、不能點
  - 規格讀到了：核准才打勾、寫好等核准、第一份沒寫好的是進行中或待派工、其餘還沒走到
  - 畫面那一格：有 `ui/*.html` 才可點，不知道時還沒走到
  - 「規格」本身維持不能點
  - 可觀察完成狀態：`steps.test.ts` 對 6.1 每一列各有一條測試；沒有任何一種「讀不到」的輸入會產生走過的規格格；規格站在跑、三份都 `generated` 時沒有進行中的格
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3_
  - _Boundary: 左欄狀態規則_
- [x] 1.3 跟隨在讀不到規格時選到需求
  - `writingStep` 在規格為 null 而規格站在跑時回 `spec-requirements`
  - 可觀察完成狀態：測試中規格站在跑、規格 none，跟隨選到 `spec-requirements`
  - _Requirements: 5.1_
  - _Boundary: 左欄狀態規則_
- 驗證站證據：規格站在跑時任務頁左欄，需求進行中帶跑了多久，其餘三份不能點。

- [x] 2. 規格重讀
- [x] 2.1 `useSpec` 在規格站跑或待派工時跟輪詢重讀
  - `follows = inGate || active`；「已讀過就不重讀」那一行改成「不 follows 且已讀過」
  - `active` 時列表找不到是 none，不是 failed
  - 可觀察完成狀態：測試中 `active` 時 stamp 換了會重讀；`active` 結束且不在規格關卡後不再重讀；重讀失敗不蓋掉已讀到的；none 之後讀到會變 loaded
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 規格重讀_
- [x] 2.2 請求預算的測試
  - 模擬 10 次輪詢：找到名字之前每次一次列表，找到之後每次只讀一個功能的全文，不再讀列表
  - 可觀察完成狀態：測試數請求次數，超過寫死的上限就紅，跑在 `checks.json` 的 `commands.test`
  - _Requirements: 4.1_
  - _Boundary: 規格重讀_

- [x] 3. 正在寫的那一份的執行紀錄
- [x] 3.1 `pickLog` 與 `FULL_LOG_MAX_CALLS`
  - 新增 `src/web/task/run/liveLog.ts`：動作數不超過上限回整份，超過回最近動作並帶說明
  - 可觀察完成狀態：測試涵蓋 0 個、200 個、201 個、`live` 沒有、`live` 失敗；200 個動作整份重畫的時間有一條寬鬆的上限測試，量到的數字寫進「偏離原計畫」
  - _Requirements: 5.4, 5.5_
  - _Boundary: 正在寫的那一份的執行紀錄_
- [x] 3.2 `Spec` 在正在寫的那一份放執行紀錄
  - 正在寫：取自 `share.live`，沒有時寫「讀取中」，失敗時寫原因，框一定畫出來，不另外發請求
  - 寫好了：照舊放規格內容，不放執行紀錄
  - 可觀察完成狀態：`Spec.test.tsx` 對正在寫、寫好了、`live` 沒有、`live` 失敗各有一條；測試中的請求數與沒有這個功能時相同
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: 正在寫的那一份的執行紀錄_
- 驗證站證據：規格站在跑時中欄看得到執行紀錄一行一行接上來；一份寫好之後那一份改放規格內容。

## 偏離原計畫

- 1.2：四格的新規則只套在任務頁（`specTitle`）。手機版沒有傳 `specTitle`，照舊四份都能點，沒動。
- 1.2：現有 `TaskPage.test.tsx` 有四條測試沒給規格就預期規格格能點，現在讀不到不能點，所以那四條改成傳讀到的規格。
- 1.3：`writingStep` 多收一個選填的 `task`，規格讀不到而規格站在跑時回需求。
- 3.1：200 個動作整份重畫量到約 17 毫秒（測試環境、`Spec.live.test.tsx`），上限寫死 1000 毫秒，只擋數量級的退步。`FULL_LOG_MAX_CALLS` 維持 200，不調。
- 3.1：退回時放的最近動作數 `RECENT_CALLS` 設 5，與分辨站一致，但在 `liveLog.ts` 另外定義一份，沒有動 `runningLog.ts`。
- 3.2：`Spec` 多收 `writing` 與 `share`。`writing` 由 `TaskPage` 算：選中的那一份就是 `writingStep` 且規格站在跑或待派工。

## 跟別的規格重疊

待 `push-spec.sh` 列出後補上。
