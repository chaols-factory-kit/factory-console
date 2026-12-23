# 實作任務 — seed-one-file-each

- [ ] 1. 讀取函式與讀者
- [ ] 1.1 新增 seed-data 模組，所有讀者改用它
  - 新增 `src/server/source/seed-data.ts`：`readSeedIssues`、`readSeedPulls`、`readSeedPullDetail`、`writeSeedIssues`、`writeSeedPulls`。此時仍讀、寫舊的三個大檔
  - 型別 `SeedIssue`、`SeedPull`、`SeedPullDetailEntry` 搬進模組，`seed.ts` 照舊 export
  - `seed.ts`、`scripts/seed-verify.mjs`、`scripts/seed-verify.test.mjs`、`scripts/showcase/snapshot.test.mjs` 與 design 第 5 節列的各個測試，改用模組，不再自己開 `issues.json`、`pulls.json`、`pull-details.json`
  - 寫死的任務編號清單改從模組讀
  - 查舊陣列順序（不是編號順序）有沒有畫面或測試靠它。測試靠順序的改成不靠；畫面靠順序的，停下來回報
  - 量 `listTasks()` 一次讀幾個檔，在 `seed.test.ts` 加請求預算的測試
  - 可觀察完成狀態：除了 `seed-data.ts` 與它的測試，`src`、`scripts` 底下沒有任何檔案含 `"issues.json"`、`"pulls.json"`、`"pull-details.json"` 這三個字串當成要開的檔名；`seed-data.test.ts` 涵蓋排序、壞 JSON 的訊息帶檔名、檔名與 `number` 不一致丟錯；`npm test` 與 `npm run seed:verify` 全綠，`seed:verify` 檢查項目數不比之前少
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 2.2, 5.2, 5.3_
  - _Boundary: 讀取函式與讀者_
  - 驗證：沒有可操作的畫面

- [ ] 2. 搬資料與文件
- [ ] 2.1 拆成一筆一檔、模組換位置、改文件
  - 搬之前重讀舊檔（#2602 的四筆也要一起搬），用模組讀出舊資料留著比對
  - 寫出 `seed/issues/<編號>.json`、`seed/pulls/<編號>.json`、`seed/pull-details/<編號>.json`，內容照搬；刪掉三個舊大檔
  - 模組讀與寫改成新位置；目錄不存在回空陣列
  - `docs/tech-spec.md` 第 36 行與講到舊檔的地方改成新位置；`scripts/seed-timeline.mjs` 與 `src/server/routes.actions.test.ts` 的註解、`seed-verify.mjs` 訊息裡的位置跟著改
  - PR 內文寫：排序規則（照編號由小到大）、逐筆比對的結果
  - 可觀察完成狀態：`seed/` 底下沒有 `issues.json`、`pulls.json`、`pull-details.json`；用模組讀新位置的資料，逐筆與搬之前相等；檔名都等於檔內的 `number`；在 `seed/issues/` 加一個新編號的檔，既有測試不用改仍通過；`npm test` 與 `npm run seed:verify` 全綠；`docs/tech-spec.md` 沒有舊檔名
  - 驗證站證據：用 `preview.scenarios` 現有的情境（選任務清單與 PR 各一個），錄出來與拆之前一致
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.3, 2.4, 5.1, 5.2, 5.3_
  - _Boundary: 搬資料與文件_
