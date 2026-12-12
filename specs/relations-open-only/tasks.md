# 實作任務 — relations-open-only

- [x] 1. 伺服器只讀開著的
- [x] 1.1 `relate` 加 `partial` 模式
  - `relate(tasks, results, opts?)` 多收 `opts.partial`；`readRelations` 多收 `opts.partial` 並交給它。不給時行為與現在完全一樣
  - 可觀察完成狀態：測試中，清單只有 A，A 的 `blocked_by` 指到不在清單的 B：`partial` 時 A 的 `blocked_by` 含 B、`blocked_by_unlisted` 是空的；不給 `partial` 時 B 在 `blocked_by_unlisted`、不在 `blocked_by`。`blocks` 只出現在清單內的任務之間
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 伺服器只讀開著的_
- [x] 1.2 `/api/relations` 加 `numbers` 路徑
  - `?numbers=1,2,3`：去重、只收 `Number.isSafeInteger` 且大於 0 的編號、最多 200 個，不讀任何清單，對每個編號 `getRelations`，用 `partial`。解析後是空的回 `{ status: "ok", relations: {} }`
  - 不帶參數的路徑照舊（這一塊不動它，由第 2 塊切換）
  - 可觀察完成狀態：路由測試中，帶 `numbers=5,5,abc,-1,7` 只讀 5 與 7 各一次，且 `listTasks`、`listOpenTasks` 都零次；一筆 `getRelations` 丟例外時只那一筆是 `unreadable`；對已關且已快取的編號第二次請求，內層來源的 `getRelations` 零次
  - _Requirements: 1.5, 3.7_
  - _Boundary: 伺服器只讀開著的_

- [x] 2. 畫面合併與頁面打開時讀
- [x] 2.1 輪詢那一條改用 `listOpenTasks`，畫面改成合併
  - `/api/relations` 不帶參數：`reader.listOpenTasks()` 取清單，失敗整個 502；`readRelations` 用 `partial`
  - `useRelationsFollowPoll` 收到新的一份時，新的有的編號換掉手上那一筆，手上有、新的沒有的留著；手上是 `loading` 或 `failed`、最上層 `no-credential`、整個請求失敗，行為照 design 6.2 那張表
  - 可觀察完成狀態：測試中，手上有開著的 A 與已關的 B，輪詢回來只有 A：合併後 `relationOf` 對 A 是新的、對 B 是原來的；輪詢失敗時 B 與 A 都留著並標 `refreshFailed`；路由測試中不帶參數的請求 `listTasks` 零次、`listOpenTasks` 一次，`listOpenTasks` 失敗時回 502
  - _Requirements: 1.1, 1.2, 1.4, 3.6_
  - _Boundary: 畫面合併與頁面打開時讀_
- [x] 2.2 三個頁面打開時讀已關任務的關係
  - 新增 `useClosedRelations`，`loadRelations` 可帶編號；任務頁與決定頁讀路由的那一筆、已完成頁（含手機 `m-done`）讀全部已關、規格頁讀 `feature.issue` 那一筆（各自限已關的）。每 200 個一批，依序發。一個頁面只在打開時讀一次，輪詢不觸發。成功換進手上那幾筆，`blocks` 保留手上原本的
  - 失敗時手上沒有那一筆就是讀不到，接上既有的 `RelationsRetry`；手上有就留著。讀取中手上沒有就是 `loading`
  - 可觀察完成狀態：畫面測試中，打開已完成頁，請求網址是 `/api/relations?numbers=…` 且帶全部已關編號（496 個分 3 批）；打開已關任務的任務頁，請求只含那一筆；輪詢一輪之後沒有新的 `numbers` 請求；請求未回時 `relationOf` 是 `loading`，回 502 時是 `unreadable` 且重試按鈕在；已關任務原本有 `blocks` 時，換進新的之後 `blocks` 不變
  - 驗證站證據：已完成頁打開後脈絡串照舊（沒有退成平面清單），任務頁開一筆已關任務看得到它的關係
  - _偏離原計畫：畫面測試寫成 hook 層級（`useRelations.test.tsx`），沒有掛整個 App 數請求；「輪詢不觸發」由鍵沒變就不再讀的案例守住_
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: 畫面合併與頁面打開時讀_

- [ ] 3. 請求預算測試
- [ ] 3.1 數輪詢那一條的請求，守住上限
  - 新增 `src/server/relations/relations-budget.test.ts`，跑在 `commands.test` 裡。夾具：開著 10 筆，已關 496 筆與 2000 筆兩組
  - 可觀察完成狀態：測試數輪詢那一條對來源層的 `getRelations` 與 GitHub 請求數，超過寫死的上限就紅並印出實際與上限；已關從 496 到 2000，兩個數字不增加；`listTasks` 呼叫零次；`numbers` 路徑對已關且已快取的編號不再讀內層來源
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 請求預算測試_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 showcase-snapshot | 不是，只是改同一個檔案 `src/web/App.tsx` | 不用等 |
