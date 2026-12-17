# 實作任務 — task-spec-always

- [x] 1. 讀規格
- [x] 1.1 `useSpec` 對任何任務讀規格，沒有規格時回 `none`
  - `SpecState` 加 `{ phase: "none" }`；`useSpec` 的 `wanted` 改成任務編號（有任務就讀）
  - 在規格關卡：重讀依賴 `stamp`，列表找不到仍是 `failed`；不在規格關卡：只讀打開那一次，列表找不到是 `none`
  - `App.tsx` 的 `specPending` 把 `none` 算完成
  - 加 design 第 9 節列的 `useSpec` 測試與請求預算測試
  - 可觀察完成狀態：測試顯示不在規格關卡、有規格的任務讀到 `loaded`；已關掉的 #113 讀到 `loaded`；列表沒有這一筆且不在規格關卡讀到 `none`；規格關卡找不到仍是 `failed`；輪詢時間戳換 5 次，不在規格關卡的任務對規格的 fetch 合計不超過 2 次
  - _偏離原計畫：`App.tsx` 的 `specPending` 本來就只把 `loading` 與規格關卡的 `idle` 算未完成，`none` 已算完成，不用改；`SpecGate` 為了型別補了 `none` 的一行字。_
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3_
  - _Boundary: 讀規格_

- [x] 2. 初始資料
- [x] 2.1 補一筆開著、在規格關卡以外、有規格的任務
  - `seed/issues.json` 加一筆開著、標籤 `fac-in-pr` 的任務，編號取 9100 以後沒用過的
  - `seed/specs/<新名稱>/` 加 `spec.json`（`issue` 指向它）、`requirements.md`、`design.md`、`tasks.md`
  - 別處因多一筆任務而變的期望值一起改
  - 可觀察完成狀態：初始資料裡有一筆開著、不在規格關卡、四份文件都寫了的任務；已關有規格（#113、#9100）與沒有規格（#112）的原本就有，仍在；全部測試仍綠
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: 初始資料_

- [x] 3. 規格站顯示
- [x] 3.1 規格站在任何狀態畫文件區
  - `Spec.tsx`：非 `waiting` 時也畫 `SpecDocs`；非 `waiting` 寫讀取中、讀不到與原因、「這筆任務沒有規格。」
  - 移除「規格文件沒有讀（任務不在規格關卡）」
  - 非 `waiting` 不畫 `AnnotateEntry`、不畫 `SpecBar`
  - `waiting` 的路徑不動
  - 加 design 第 9 節列的 `Spec` 元件測試
  - 可觀察完成狀態：元件測試顯示非 `waiting` 時四種狀態各自的字、沒有核准與退回按鈕、沒有「規格文件沒有讀」；`waiting` 時預設分頁與 `SpecBar` 同改動之前；未寫的文件不能點
  - 驗證站證據：開新增那一筆（開著、有規格）、已關的 #113、沒有規格的 #112，規格站各錄一張，前兩筆看得到文件、第三筆寫沒有規格
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 3.1, 3.2_
  - _Boundary: 規格站顯示_

## 跟別的規格重疊

push-spec 若列出重疊的規格，在這裡逐一寫怎麼處理。目前沒有被列出的編號。
