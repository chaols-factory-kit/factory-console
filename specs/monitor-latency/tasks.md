# 實作任務 — monitor-latency

依序做：先改不變量的字，再讓日誌記毫秒，最後讓監控站拿到數字。三個子任務都沒有改畫面，預覽也不寫日誌，所以驗收全部靠測試。

- [x] 1. A. 不變量字句
  - _Depends: none_
- [x] 1.1 改 `SPEC.md` 不變量 12，准日誌記花幾毫秒
  - `SPEC.md` 不變量表第 12 列改成「控制台寫的本機日誌只含時間、路徑樣板、狀態碼、錯誤種類、花幾毫秒。」
  - 其他不變量的字與編號不動
  - `src/shared/specInvariants.test.ts` 裡逐字比對第 12 條的那一句一起改
  - 可觀察完成狀態：`SPEC.md` 第 12 列就是上面那一句，其他列沒有變動，`npm test` 通過
  - _Requirements: 4.1, 4.2_
  - _Boundary: A. 不變量字句_

- [x] 2. B. 日誌記毫秒
  - _Depends: 1_
- [x] 2.1 一行的格式認得 `ms`
  - 改 `src/server/monitor-log/record.ts`：一般行加選填的 `ms`，`checkLine` 照 `design.md` 第 6 節 B 那張表認
  - 舊的四個欄位的一般行照舊合格。用時行的形狀不改，不帶 `ms`
  - 可觀察完成狀態：`record.test.ts` 裡，四個欄位與帶 `ms` 的五個欄位都合格，`ms` 是負數、小數、字串的不合格，用時行的測試照舊通過
  - _Requirements: 1.1, 2.8_
  - _Boundary: B. 日誌記毫秒_
- [x] 2.2 中介層量時間，送完或中斷才寫那一行
  - 改 `src/server/monitor-log/middleware.ts`，照 `design.md` 第 6 節 B 的兩張表：掛 `close` 監聽要在呼叫下一層之前，用 `performance.now()`，寫入丟例外要吞掉，一個請求只寫一行
  - `middleware.test.ts` 測：送完、中斷、寫入失敗、量時間失敗、拿不到 `outgoing`
  - 一條測試用 `@hono/node-server` 起在隨機埠，打一條分段送的路由
  - `src/server/monitor-log/wiring.test.ts` 與 `src/server/wiring.test.ts` 裡一般行的欄位清單多 `ms`
  - `docs/tech-spec.md` 目錄結構表 `monitor-log/` 那一列寫明記花幾毫秒
  - `#3204` 如果已經先合併：它的測試照樣要過，寫死「四個欄位」的比對改成含 `ms`
  - 可觀察完成狀態：測試看得到，`close` 之前日誌沒有那一行，之後剛好一行；分段送的那一條，`ms` 大於等於分段的間隔；帶編號與查詢參數的請求，日誌裡找不到編號與查詢參數；寫入器丟例外時回應照舊，沒有未接住的例外；預覽（`seed` 模式）照舊不寫日誌
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - _Boundary: B. 日誌記毫秒_

- [ ] 3. C. 指令與帳本
  - _Depends: 2_
- [ ] 3.1 `traffic` 指令輸出中位數、最慢、次數
  - 改 `src/server/monitor-log/summarize.ts`：`trafficReport` 多 `latency_by_route` 與 `load_timing`，規則照 `design.md` 第 6 節 C 那張表
  - `by_route` 與 `errors` 指令的輸出不改
  - 這支檔案由 `node` 直接跑原始碼，不能引用外部套件
  - `summarize.test.ts` 測：時間窗、舊行、新行、用時行、中位數（奇數筆、偶數筆、一筆、零筆）
  - `scripts/monitor-sources.test.mjs` 直接跑原始碼指令，看得到兩個新欄位
  - 可觀察完成狀態：直接跑 `traffic` 指令，有帶 `ms` 的行的路徑有 `median_ms`、`max_ms`、`count`；沒有帶 `ms` 的行的路徑不出現在 `latency_by_route`；只有改動之前寫的用時行時，`load_timing` 照樣有數字；窗內沒有用時行時是 `null`；沒有日誌檔時 `latency_by_route` 是空物件、`load_timing` 是 `null`；舊行不算進略過的行數
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9_
  - _Boundary: C. 指令與帳本_
- [ ] 3.2 在 `CLAUDE.md` 寫明帳本怎麼記這些數字
  - 在「這個產品」那一節加一小節，內容照 `design.md` 第 6 節 C 的「帳本記法」那張表
  - 寫明這一小節蓋過 `fac-monitor` 3.1 的「回應時間明顯變慢就開任務」：門檻定出來之前只記數字，不開任務，不提醒
  - 不改 `fac-monitor`、`factory.json`、`run-worker.sh`
  - 可觀察完成狀態：`CLAUDE.md`「這個產品」底下讀得到放哪裡、表的欄位、第一欄一定是路徑、沒有數字時寫哪一句、變慢不開任務；「廠主的習慣」那一區沒有變動
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: C. 指令與帳本_

## 跟別的規格重疊

| 編號 | 對方要加的 | 怎麼辦 |
|---|---|---|
| #3204 | 中介層認路由指定的路徑樣板 | 不用等。改同一個檔案，加的不是同一個東西 |
