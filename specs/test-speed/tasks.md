# 實作任務 — test-speed

- [x] 1. 種子檢查可直接呼叫
- [x] 1.1 檢查腳本改成函式加命令列外殼
  - _偏離原計畫：設計寫 `verifySeed` 同步回傳，但腳本裡「算通知」那一段要 `await` 讀來源與設定，函式只能是 async，回 `Promise<{ problems, report }>`。命令列外殼與測試都 `await` 它。另外 `walk` 改用 `statSync`，才跟得進符號連結的目錄_
  - `scripts/seed-verify.mjs` 的檢查移進匯出的 `verifySeed(seedDir)`，回 `problems` 與 `report`
  - 命令列外殼只在直接執行時跑，輸出與結束碼不變
  - 可觀察完成狀態：`node scripts/seed-verify.mjs` 對真的 `seed/` 的 stdout、stderr、結束碼與改動前逐字相同；在同一個程序連呼叫 `verifySeed` 兩次，結果相同
  - _Requirements: 1.1, 1.3_
  - _Boundary: 種子檢查可直接呼叫_
- [x] 1.2 測試改成同程序呼叫
  - `scripts/seed-verify.test.mjs` 不再 `spawnSync` 每個案例，也不再複製整份 `seed/`
  - 造改壞的 seed 時只覆寫用到的路徑，其餘用符號連結指回真的 `seed/`
  - 另留一個子程序案例比對真的 `seed/` 的輸出
  - 可觀察完成狀態：測試檔的 `it` 數量與改動前相同；檔案裡只剩一處 `spawnSync`；沒有 `cpSync` 複製整份 `seed/`；每個案例的失敗訊息斷言文字不變
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - _Boundary: 種子檢查可直接呼叫_

- [x] 2. 範例資料讀取
- [x] 2.1 只複製要回傳的那一筆
  - `src/server/source/seed.ts` 的 `readJson` 不再複製；每個把資料交給呼叫端的地方只複製回傳的那一筆
  - `getTimeline`、`getRelations` 不在每讀一筆時複製整份
  - `src/server/source/seed.test.ts` 補「改了回傳值，下次再取不受影響」的測試，涵蓋任務、PR、時間線
  - 可觀察完成狀態：新測試通過；用範例資料的測試檔全數通過；`readJson` 內沒有 `structuredClone`；沒有任何一個讀取函式回傳快取的原物件
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 範例資料讀取_

- [x] 3. 單一慢測試
- [x] 3.1 九組慢測試各依處理方式改動
  - `src/server/source/seed.test.ts` 的 delayMs 測試只讀 3 筆
  - `src/web/detail/detail.test.tsx`：兩欄測試每種狀態一筆；拿掉「頂端沒有『決定 →』也沒有『任務詳情』連結」那一個（廠主 2026-12-16：「可以拿掉 開任務吧」）
  - `src/web/poll/App.pages.test.tsx`：「整個過程沒有 POST」併進同檔流程相近的測試
  - `src/web/specs/annotate/annotate.test.tsx`：30 筆改 5 筆
  - `src/web/notify/Bell.test.tsx`：捲動步距加大，測試留著
  - `src/web/poll/App.poll.test.tsx`：7 個測試留著，真的等待換成假時間
  - `src/web/notify/App.gate.test.tsx` 與 `src/web/home-request-budget.test.tsx` 不動
  - 可觀察完成狀態：被拿掉的測試只有那一個，其餘測試名稱仍在；併入之後的測試仍含「沒有 POST」的斷言；diff 中沒有任何逾時設定變大；各檔重跑全過
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_
  - _Boundary: 單一慢測試_

- [x] 4. 重量
- [x] 4.1 重量整套並列出仍慢的測試
  - _偏離原計畫：整套實際跑了約 606 秒，略超過 10 分鐘；另有 2 個測試在這一輪失敗（`detail.test.tsx` 一個逾時 6.0 秒、`App.gate.test.tsx` 一個斷言不符），這一塊不准改測試，所以照實列在 PR 內文，沒有動它們。完成狀態裡「10 分鐘內跑完」改成「照實寫出總秒數」_
  - 跑整套並記錄每個測試的秒數
  - PR 內文一張表：超過 1 秒的測試、秒數、在測什麼、建議
  - 不拿掉任何測試
  - 可觀察完成狀態：PR 內文有那張表，每一列都有「在測什麼」與「建議」；整套在 10 分鐘內跑完，PR 內文寫出實際總秒數；沒有任何測試因這一塊被拿掉
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 重量_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1430 | 只是改同一個檔案（`src/server/source/seed.ts`），加的不是同一個東西。不用等 |
| #1483 | 只是改同一個檔案（`scripts/seed-verify.mjs`、`scripts/seed-verify.test.mjs`），加的不是同一個東西。不用等 |
| #1501 | 同上，不用等 |
