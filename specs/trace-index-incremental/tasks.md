# 實作任務 — trace-index-incremental

- [ ] 1. 任務頁索引按檔記住
- [ ] 1.1 按檔解析與索引快取
  - 在 `src/server/local/traces.ts` 加按檔解析：每檔存 span 的小記錄（spanId、根／子／其他、一輪除了工具以外的欄位、工具、出錯旗標），不存原始 span
  - 加按目錄的快取：簽名沒變回上次的索引；變了只重讀大小或 mtime 變了的檔；簽名裡沒有的檔從記錄拿掉
  - 讀單一檔可注入，測試才數得到次數
  - `readTraceIndex(dir)` 對外介面不變，改用模組層共用的快取；目錄讀不到回空索引、不記
  - 合併：依檔名排序，同 spanId 取先出現的，子與根只看沒被去重的，工具依檔內順序
  - 可觀察完成狀態：同一個目錄連叫兩次 `readTraceIndex`，第二次讀檔 0 次；新增一個檔後只多讀 1 次；改一個、刪一個之後的索引與全新建立（全部重讀）的結果逐輪相等；壞檔、超過 5 MB、指到目錄外的檔被略過且簽名沒變時不重讀
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - _Boundary: 1. 任務頁索引按檔記住_
- [ ] 1.2 讀檔次數測試
  - 在 `src/server/local/traces.test.ts` 加測試：總量超過讀檔快取上限的測試資料，數連續讀取之間讀檔次數
  - 約 4600 個檔、新增一個檔後呼叫，1 秒內回（寬鬆上限）
  - 連叫 N 次沒變，讀檔總數等於第一次的檔數，不隨 N 增加
  - 可觀察完成狀態：把 `readTraceIndex` 改回每次全讀，這組測試會紅；測試在 `.factory/checks.json` 的 `commands.test` 跑得到
  - _Requirements: 1.3, 1.4, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 1. 任務頁索引按檔記住_
- [x] 2. 用量頁讀取按檔記住
- [x] 2.1 先量用量頁重讀幾個檔
  - 在 `src/server/local/usage-rounds.test.ts` 與 `src/server/local/where-rounds.test.ts` 先寫測試：總量超過讀檔快取上限，目錄簽名變了之後數重讀幾個檔
  - 把量到的數字寫進 PR 內文
  - 可觀察完成狀態：PR 內文有兩個讀法各自量到的重讀檔數；量到只讀變動的檔，就不改程式，只留測試並寫出數字；量到隨總量變多，進 2.2
  - _Requirements: 3.1, 3.3_
  - _Boundary: 2. 用量頁讀取按檔記住_
- [x] 2.2 按檔記住（只在 2.1 量到問題時做）
  - 在 `src/server/local/usage-rounds.ts`、`src/server/local/where-rounds.ts` 加按檔的記住，合併規則同 1.1：依檔名、同 spanId 取先出現的；`readWhereRounds` 的記住含目錄
  - 對外介面與回傳形狀不變，包括 `readWhereRoundsSigned` 的 `signature`
  - 可觀察完成狀態：簽名沒變時重讀 0 個檔；新增一個檔只多讀 1 個；每一輪的欄位值與全部重讀的結果相同
  - _Requirements: 3.2, 3.4, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 2. 用量頁讀取按檔記住_

## 跟別的規格重疊

沒有列出重疊的規格。兩塊可並行，互不等：第二塊只用 `traces.ts` 既有的 `readableFile`、`spansOf`，不用第一塊新增的東西。
