# 實作任務 — spec-branch-fast

順序：1 先，2 等 1（用 1 定義的介面），3 等 1 與 2。

- [x] 1. 找規格分支
- [x] 1.1 只問 `spec/` 開頭的分支，已合併的不重問，要問的同時問
  - `github.ts` 的 `overlaySpecBranches` 改用一次 GraphQL 查詢取 `spec/` 分支與預設分支 head，超過 100 條照 `pageInfo` 翻頁，頁數上限同 `MAX_PAGES`
  - 分支名接回 `spec/` 之後照舊過 `isSpecBranchName`
  - 查詢失敗、回應帶 `errors`、有規格分支但讀不到預設分支 head 或某一條沒有 `oid`，整次讀取失敗
  - `types.ts` 加 `MergedStore` 介面，`createGithubSource` 選填接受 `mergedStore`，不給時只記在記憶體
  - 已合併只用分支 head 記。未合併用分支 head 加預設分支 head，只記在記憶體
  - compare 的 `basehead` 用分支 head 的 sha。兩份記憶都沒有的才問，同一個 head 只問一次，走 `limited` 同時問
  - 全部結束後先記成功的並 `save`，再丟出第一個錯誤。`save` 排成一條鏈，失敗吞掉，下一次讀取再寫，不寫日誌
  - `github.test.ts`、`spec-light.test.ts`、`poll-budget.test.ts`、`poll.route.test.ts`、`open-fixture.ts` 的假分支清單改成 GraphQL
  - `budget.ts` 只改註解，數字不動
  - 可觀察完成狀態：測試通過，而且看得到下面每一件事
    - 假用戶端沒有收到任何 `GET /repos/{owner}/{repo}/branches` 清單請求；清單裡的 `spec/abc` 不疊、不 compare
    - 清單有一百條以上時翻頁；沒有任何 `spec/` 分支時只發查詢，不發 compare
    - 預設分支 head 換了之後，compare 只問未合併的；分支 head 換了就重問那一條
    - 給假的 `MergedStore`，建第二個 source，200 條已合併的分支發 0 次 compare
    - 沒有記憶、200 條、每個請求延遲 0.4 秒（假時鐘），找分支在 5 秒內；同時在飛的最大值大於 1、不超過 50
    - 一條 compare 失敗時讀取失敗，下一次只重問那一條；`load` 或 `save` 失敗時照常回規格
    - 既有的疊分支測試照過；`poll-budget.test.ts` 冷與暖的上限沒有升
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.8, 2.9, 2.11, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 找規格分支_
  - 驗證：沒有可操作的畫面

- [x] 2. 磁碟存放
- [x] 2.1 新增 `merged-store.ts`，依 repo 讀寫已合併的分支 head
  - `src/server/source/merged-store.ts` 匯出 `mergedPath` 與 `createMergedStore`，實作 `MergedStore`
  - 路徑是 `<home>/.local/share/factory-console/cache/<owner>__<repo>.merged-branches.json`
  - 寫法照 `disk-store.ts`：目錄 `0700`、檔案 `0600`、先寫暫存檔再 `rename`
  - 只用非同步的 `fs`。`check:fs-reads` 擋同步讀檔
  - 檔案內容只有 `version`、`repo`、`heads`
  - 可觀察完成狀態：`merged-store.test.ts` 用暫存目錄通過：寫完讀得回；沒有檔、不是 JSON、`version` 不是 1、`repo` 不符、`heads` 不是字串陣列都回空清單；寫不了時 `save` reject；檔案只有三個欄位、權限 `0600`；`npm run check:fs-reads` 通過
  - _Requirements: 2.3, 2.6, 2.7, 2.8, 4.1_
  - _Boundary: 磁碟存放_
  - 驗證：沒有可操作的畫面

- [ ] 3. 接線
- [ ] 3.1 github 模式建磁碟存放，交給找規格分支
  - `main.ts` 在 github 模式而且拿得到 `octokit` 時建存放，跟現有磁碟快取同一個條件
  - `buildReader` 多一個選項，往下傳給 `createGithubSource`
  - seed 模式不讀也不寫
  - 可觀察完成狀態：`main.test.ts` 通過：github 模式下用暫存目錄的存放讀一次，再建第二個 reader，已合併的分支發 0 次 compare；seed 模式給了存放，`load` 與 `save` 都沒有被叫
  - _Requirements: 2.3, 2.10, 4.1_
  - _Boundary: 接線_
  - 驗證：沒有可操作的畫面
