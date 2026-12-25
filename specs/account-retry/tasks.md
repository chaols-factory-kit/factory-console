# 實作任務 — account-retry

順序：1 與 2 先做，可以並行。5 等 2。3 與 4 等 2 與 5（預覽要先造得出「帳號還問不到」才錄得到）。

- [x] 1. B1 帳號持有者與再問
- [x] 1.1 帳號持有者與計時
  - _偏離原計畫：規格寫持有者回 `get`、`retry`、`stop`。實際多一個 `start`，計時放在持有者裡（`main.ts` 呼叫 `start()`），`stop` 清掉它。行為一樣，測試不用碰 `main.ts`_
  - 在 `src/server/account.ts` 新增 `createAccountHolder`，回 `get`、`retry`、`stop`。起始值用既有的 `resolveAccount`，順序不變
  - `retry` 只在 `get()` 是 `null` 時再呼叫一次 `gh api user`；上一次還沒回就跳過；問不到維持 `null`，不丟錯
  - `src/server/main.ts`：帳號是 `null` 才起每 30 秒一次的計時，問到就清掉
  - `createLineContext` 與 `createEventContext` 的 `account` 取持有者現在的值（getter，型別仍是 `string | null`）；`src/server/app.ts` 的頭像路由在請求時讀
  - 驗證：沒有可操作的畫面
  - 可觀察完成狀態：假計時測試：第一次問不到、第二次問到，`get()` 先是 `null` 後是帳號，問到之後不再呼叫 `gh`；設定檔明寫 `account` 與 seed 模式不起計時；請求預算測試：問不到時 10 分鐘內 `gh` 呼叫不超過 21 次，問到之後再跑 10 分鐘次數不增加（進 `commands.test`）；頭像路由在帳號問到之後認得它
  - _Requirements: 1.1, 1.2, 1.5_
  - _Boundary: B1 帳號持有者與再問_

- [x] 2. B2 任務帶帳號未知旗標
- [x] 2.1 `account_unknown`
  - `src/shared/model.ts` 的 `Task` 加 `account_unknown?: true`
  - `src/server/routes/read.ts` 的 `toTask`：`line.account === null` 時加上這個欄位，否則不加。採信規則（`toPullRequest`）一行不動
  - 已關掉任務的瘦版保留這個欄位
  - 驗證：沒有可操作的畫面
  - 可觀察完成狀態：測試：`account` 是 `null` 時任務帶 `account_unknown: true`，每個 PR 的 `evidence` 與 `risk_note` 是 `null`，`evidence_valid` 是 `false`，`impersonated_notes` 有那幾則；`account` 有值時沒有這個欄位、證據出現；帳號已知而另一個帳號貼「## 證據」，仍在 `impersonated_notes`；`events/writer` 在帳號是 `null` 時拒絕合併；輪詢送出的開著的任務帶這個欄位
  - _Requirements: 1.3, 1.4, 2.3, 2.4, 3.1, 3.2, 3.3_
  - _Boundary: B2 任務帶帳號未知旗標_

- [x] 3. B3 桌面中欄說明
- [x] 3.1 桌面任務頁寫明原因
  - _偏離原計畫：規格寫「用它取代沒有紀錄」，但帳號問不到時伺服器給的 PR 沒有任何一輪，驗證站與審查站的 stepper 沒有證據、風險說明那一步，「沒有紀錄」根本不會畫，中欄會留白。改成：旗標成立、有 PR、而 stepper 沒有那一步時，把那一句放在 stepper 上面；原本「沒有紀錄」的兩個位置也一併換成它。_
  - 新增 `src/web/task/AccountUnknownNote.tsx`：一句「還不知道你的 GitHub 帳號，證據先不顯示」
  - `src/web/task/stations/Verify.tsx` 的證據步驟與 `Review.tsx` 的風險說明步驟：`task.account_unknown` 成立而這一輪沒有內容時用它取代「沒有紀錄」
  - 驗證站證據：用情境「帳號還問不到」（2.1 之後由 5.1 登記）錄 #258 這類帶 PR 的任務的驗證站與審查站中欄，有那一句、不留白、合併鈕不可用；再錄一個帳號已知而沒有證據的任務，沒有那一句
  - 可觀察完成狀態：元件測試：旗標成立時兩個步驟都出現那一句；旗標沒有而沒有證據時不出現；旗標成立時合併鈕不可用
  - _Requirements: 2.1, 2.3, 2.4, 3.3_
  - _Boundary: B3 桌面中欄說明_

- [ ] 4. B4 手機版說明
- [ ] 4.1 手機審查頁與驗證頁寫明原因
  - `src/web/mobile/MobileVerify.tsx` 的「沒有證據」與 `MobileReview.tsx` 的「讀不到風險說明」：旗標成立時改用同一個 `AccountUnknownNote`
  - 驗證站證據：用情境「帳號還問不到」，手機寬度錄驗證頁與審查頁，有同一句、不留白、合併鈕不可用
  - 可觀察完成狀態：元件測試：旗標成立時兩頁都出現那一句；旗標沒有而沒有證據時仍是原本的字
  - _Requirements: 2.2, 2.3, 2.4, 3.3_
  - _Boundary: B4 手機版說明_

- [x] 5. B5 預覽情境
- [x] 5.1 `?seed-fail=account`
  - `src/server/routes/read.ts` 新增 `lineFor(line, source, raw)`：只有 seed 模式且參數含 `account` 才回 `account: null` 的那份；`read.ts`、`history.ts`、`task-load.ts` 讀任務與輪詢的路徑都用它
  - `src/server/routes/load.ts` 的 `SEED_FAIL_KEYS` 與 `src/web/load/useLoad.ts` 的 `SEED_FAIL_VALUES` 都加 `account`
  - 改 `contract.json` 的 `preview.scenarios`：登記「帳號還問不到」，`how` 寫 seed 模式網址加 `?seed-fail=account`，開有 PR 的任務的審查站與驗證站；`from` 寫 `specs/account-retry/`（任務內文寫明這句）
  - 驗證：沒有可操作的畫面
  - 可觀察完成狀態：測試：seed 模式帶參數時任務帶 `account_unknown`，github 模式忽略它；`SEED_FAIL_KEYS` 與 `SEED_FAIL_VALUES` 同一組；`contract.json` 是合法 JSON 且有一條 `from` 為 `specs/account-retry/`，三個欄位都有值
  - _Requirements: 2.1, 2.2_
  - _Boundary: B5 預覽情境_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`Verify.tsx`、`MobileVerify.tsx`、`contract.json`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2816 | 不是，只是改同一個檔案（`read.ts`、`Verify.tsx`、`Review.tsx`、`MobileReview.tsx`、`contract.json`） | 不用等 |
