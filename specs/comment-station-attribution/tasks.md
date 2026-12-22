# 實作任務 — comment-station-attribution

- [x] 1. B1 歸站規則
- [x] 1.1 `attributeComments` 加註記、期間、內文 skill 三種判斷
  - 在 `comments.ts` 加 `StationPeriod`、`PERIOD_GRACE_MS`（30 秒），`attributeComments` 加第五個參數 `periods`，預設 `[]`
  - 判斷順序：PR 標題規則、註記、期間、內文 skill、標籤時間
  - 只認設定帳號寫的留言；`account` 為 null 時第 1、2 層全跳過
  - 可觀察完成狀態：`comments.test.ts` 對 R1.1–R1.5、R2.1、R2.2、R2.4–R2.7、R3.1–R3.3 各有一個通過的案例，包括：註記不在第一行不算、值是 `dispatch` 不算、`fac-intake` 歸分辨、結束後 30 秒剛好歸入而多 1 毫秒不歸入、兩站期間重疊回推定、內文 `fac-review-clean` 不算 `fac-review`、傳 `[]` 時結果與改動前相同
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3_
  - _Boundary: B1 歸站規則_

- [x] 2. B2 接線
- [x] 2.1 `deriveLine` 由動作紀錄組期間並傳入
  - 對七站的 `input.traces.get` 結果組 `StationPeriod`，`duration_ms` 為 null 的輪不產出期間
  - 七次查詢的結果留住，`stations` 那段重用，不再查第二次
  - 可觀察完成狀態：`derive.test.ts` 有案例：分辨站有一輪、標籤先換、留言 3 秒後貼，該留言歸分辨站且 `presumed` 為 false；沒有輪次時結果與改動前相同；有一輪 `duration_ms` 為 null 時不為它開期間（R2.3）；沒有任何留言時回空陣列
  - 驗證：沒有可操作的畫面
  - _Requirements: 2.1, 2.3, 5.1, 5.2_
  - _Boundary: B2 接線_

- [ ] 3. B3 對帳與預算測試
- [ ] 3.1 對帳測試與樣本
  - 新增 `comment-timeline-2327.json`、`comment-timeline-2329.json`，內容取自 #2327、#2329 的真實時間線（標籤事件、留言時間、各站每一輪的開始與長度、工具呼叫是否成功）；時間不改，帳號與內文可以去識別
  - 新增 `comment-reconcile.test.ts`：每一站有成功的 `gh issue comment`，該站至少一則留言；被擋或失敗的不計
  - 取不到動作紀錄的真實時間時停下來在任務上問，不要猜時間
  - 可觀察完成狀態：`comment-reconcile.test.ts` 在 `commands.test` 下通過；另有一個案例把期間傳空陣列時 #2327 的分辨站對帳失敗
  - 驗證：沒有可操作的畫面
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: B3 對帳與預算測試_
- [ ] 3.2 請求預算測試
  - 新增 `comment-budget.test.ts`，用注入的 `ReadTraceFile` 數讀檔次數
  - 可觀察完成狀態：跑一次 `deriveLine`（含期間組裝）前後，讀檔次數相同，超過就紅；`attributeComments` 的簽名沒有任何讀檔或網路參數
  - 驗證：沒有可操作的畫面
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: B3 對帳與預算測試_

## 跟別的規格重疊

沒有。這一份改的檔案，沒有別的還沒做完的規格也在改；若 `push-spec.sh` 印出重疊，下一輪再補。
