# 實作任務 — showcase-snapshot-stable

- [ ] 1. 穩定比對
- [ ] 1.1 跳過清單與穩定雜湊
  - `snapshot.mjs`：匯出一個跳過清單常數：鍵名 `now` 或以 `as_of` 結尾且值是可解析的時間字串；`/api/usage` 頂層 `machine`
  - 寫一個函式算穩定雜湊：略過清單欄位後 `JSON.stringify` 再 sha256；一行一個事件的檔逐行處理
  - 可觀察完成狀態：只有 `now`、`as_of`、`/api/usage` 的 `machine` 不同的兩份內容，穩定雜湊相同；`now` 是數字或非時間字串時，穩定雜湊不同；`/api/usage/timeline` 的 `machine` 不同時，穩定雜湊不同
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 2.5_
  - _Boundary: 穩定比對_
- [ ] 1.2 manifest 與 sameContent
  - `writeSnapshot`：`files[path]` 多寫 `stable_sha256`，`sha256` 與寫出的檔案不動
  - `sameContent`：比檔名與 `stable_sha256`，`generated_at` 不參與；條目沒有 `stable_sha256`（舊狀態檔）視為不同
  - 可觀察完成狀態：兩輪只有被跳過的欄位不同時 `runSnapshot` 回 `unchanged`，而寫出的檔案仍帶第二輪的 `now`；任務換站、用量數字更新、任務移出窗口、跳過欄位與真資料同時變，都回 `changed`；舊格式的 `previous` 回 `changed`；沒有任何一個檔時（空的檔案集合）兩邊相同判沒變
  - _Requirements: 1.4, 2.1, 2.2, 2.3, 2.4, 3.2, 3.3_
  - _Boundary: 穩定比對_
- [ ] 1.3 其他性質不變的測試
  - `snapshot.test.mjs`：加上面各案例；沿用既有掃描、請求預算測試；沒變的輪植入機密仍回 `scan-hit`
  - 可觀察完成狀態：`npm test` 綠；`run.mjs` 連跑兩輪無事件，日誌有「沒變，不推」、發布未被呼叫、狀態檔內容不變；請求數與上一版相同
  - _Requirements: 3.1, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 穩定比對_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1186 | 不是，只是改同一個檔案。它在讀取側裁設定欄位，這一筆改 `writeSnapshot` 與 `sameContent` | 不用等 |
