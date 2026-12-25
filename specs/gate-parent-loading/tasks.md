# 實作任務 — gate-parent-loading

- [x] 1. 預覽情境
- [x] 1.1 預覽造得出「關聯慢」與停在驗證關卡的子任務
  - `/api/relations` 加 `seed-relations-slow=<毫秒>`：只有 seed 模式讀，整數夾在 0 到 5000，不是整數當沒有
  - 初始資料加一筆停在驗證關卡的子任務（帶 `fac-evidence`、有證據、不帶模式標籤），它的主任務帶 `fac-gate-engineer`
  - 改 `contract.json` 的 `preview.scenarios`：登記「驗證站：主任務還沒讀到」，`from` 寫 `specs/gate-parent-loading/`
  - 可觀察完成狀態：測試斷言帶 `seed-relations-slow=300` 時 `/api/relations` 晚於 300 毫秒才回、不帶時不等、github 模式忽略它；初始資料測試斷言那筆子任務的主任務在任務清單裡；`contract.json` 是合法 JSON 且有那一條，三個欄位都有值；`npm run seed:verify` 綠
  - _Requirements: 1.3, 2.1_
  - _Boundary: B1 預覽情境_

- [x] 2. 判斷與步驟
- [x] 2.1 主任務三態與兩站的決定那一步
  - 新增 `src/web/task/parentGate.ts`：`ParentGate` 與 `parentGateOf`，規則照 design 第 6 節 B2 的表
  - `verifySteps`、`reviewSteps` 多收第五個參數 `parentGate`，預設已知
  - 驗證站的 `unknown` 欄位、審查站的 `unknown` 欄位，不是已知時不算自動核准、不給等你決定
  - 可觀察完成狀態：`parentGate.test.ts` 對表的每一列有一個案例；`verifySteps.test.ts` 與 `reviewSteps.test.ts` 斷言 loading 與 failed 時決定那一步有 `unknown`、沒有 `auto`、沒有 `awaiting`，known 時與舊測試結果相同；不帶第五個參數的舊測試不改也綠；`npm test` 綠
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 4.1, 4.2, 4.3, 5.1_
  - _Boundary: B2 判斷與步驟_

- [x] 3. 桌面畫面
- [x] 3.1 桌面審查站與驗證站畫讀取中與讀不到
  - `TaskPage` 用 `parentGateOf` 算三態，傳給 `Review`、`Verify`
  - `Verify`、`Review` 收 `parentGate`，傳給 steps
  - `VerifyDecided`、`ReviewDecided` 多收 `unknown`，寫「讀取中」或「讀不到主任務的資料」，不寫「自動核准」
  - 可觀察完成狀態：畫面測試斷言 loading 時沒有「自動核准」、沒有合併／看過了／退回的按鈕、有「讀取中」；換成 known 且設定是停之後出現按鈕、「讀取中」消失；failed 時寫讀不到、沒有按鈕；沒有主任務且整座自動時寫「自動核准」；審查站同樣一組；`parentStations.budget.test.tsx` 的請求數不增加；`npm test` 綠
  - 驗證站證據：用情境「驗證站：主任務還沒讀到」，開子任務網址，每半秒看一次決定那一步，錄到從讀取中換成按鈕、全程沒有「自動核准」；再用「關聯讀取失敗而有憑證」錄讀不到
  - _偏離原計畫：直接開子任務網址時，主任務先只有卡片（沒有 gate_labels），`parentGateOf` 把它當成已知，畫面寫「自動核准」。改成沒有 gate_labels 的主任務算讀取中。情境的 `seed-relations-slow` 在任務頁沒有作用，這一筆沒有改情境_
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 4.1, 4.2, 4.3, 5.1_
  - _Boundary: B3 桌面畫面_

- [ ] 4. 手機畫面
- [ ] 4.1 手機審查與驗證拿到主任務並畫讀取中與讀不到
  - `StepContent` 用 `parentGateOf` 算三態與 parent，傳給 `Review`、`Verify`
  - `MobileGatePage`、`MobileReview` 收三態；不是已知時不畫「看過了」，寫讀取中或讀不到；`App` 多傳三態
  - 可觀察完成狀態：手機畫面測試斷言子任務在手機上用主任務的模式標籤算關卡設定（主任務工程師模式、子任務沒標籤時停）；loading 時沒有「自動核准」、沒有按鈕；failed 寫讀不到；`MobileVerify` 沒有用關卡設定判自動核准則維持不動；`npm test` 綠
  - 驗證站證據：同一組情境，視窗寬 390，錄手機任務頁的審查與驗證那一步
  - _Requirements: 6.1, 6.2, 1.1, 1.2, 2.1, 4.1_
  - _Boundary: B4 手機畫面_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/stations/Verify.tsx`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/App.tsx`） | 不用等 |
