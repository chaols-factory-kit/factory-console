# 實作任務 — showcase-snapshot-slim

順序：1 快照讀取改版 → 2 展示版前端對照。第 2 塊要用第 1 塊改過的快照格式驗，所以掛在第 1 塊後面。

- [x] 1. 快照讀取改版
- [x] 1.1 拆檔取代逐筆讀，拿掉容器、通知、版本
  - 第一步：用本機控制台實際回應，比對 `/api/tasks` 的一筆與 `/api/tasks/<編號>` 是否相同；不同就停下來回報，不要自己補欄位
  - `allowlist.mjs` 的 `FIXED_PATHS` 拿掉 `/api/version` 與 `/api/notifications?tab=all`，用量與額度那幾支保留
  - `snapshot.mjs` 拿掉逐筆 `/api/tasks/<n>` 讀取、容器讀取、`REQUEST_SLACK` 預算與 `skippedContainers`；從 `/api/tasks` 的 `tasks` 陣列每一筆放進 `/api/tasks/<n>`，過濾照舊
  - 缺編號的那一筆照舊丟 `SnapshotError`
  - 對齊 `seed-snapshot.mjs`、`seed-verify.mjs` 中依賴逐筆讀或容器的部分
    - _偏離原計畫：兩支都沒有依賴快照的逐筆讀或容器（`seed-verify.mjs` 的容器是控制台種子資料，不是快照），所以沒改_
  - 改寫 `snapshot.test.mjs` 依賴逐筆讀、容器預算的案例
  - 可觀察完成狀態：測試的假 `fetch` 看到 `/api/tasks` 恰一次、沒有符合 `/api/tasks/<數字>` 或 `/containers`、`/api/notifications`、`/api/version` 的請求；任務數為 3 與 300 時一輪的請求數相同且不超過測試裡寫死的上限（超過就紅）；`manifest.files` 有每筆任務的 `/api/tasks/<n>` 鍵、檔名同 `fileNameFor`，沒有容器、通知、版本的鍵；有一筆缺 `number` 時丟錯且輸出目錄沒被寫；已關掉的任務與一般任務的檔都含 `line.stations`、`line.edges`，沒有 `line` 的任務不報錯；六支用量與額度都被讀，其中一支回 500 時整輪中止；拆出的任務檔與用量檔塞 `ghp_` 字串會被欄位級掃描換成 `Removed`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 3.1, 3.2, 3.3, 3.5, 4.1, 4.2, 4.3, 5.1_
  - _Boundary: 快照讀取改版_
- [x] 2. 展示版前端對照
- [x] 2.1 展示版對不放的資料與路線圖的行為
  - _偏離原計畫：規格預期不改前端，但鈴鐺打開會寫「讀取失敗（404）」、版本列寫「版本未知」，沒有顯示「展示版不提供」；補在 `Bell.tsx`、`RepoChip.tsx`，缺 `line` 的詳情頁補在 `DetailPage.tsx`_
  - _偏離原計畫：「產線頁、詳細頁、決定頁載入時不發出任何網路請求」沒有新寫測試。`usePoll` 與 `useBellFeed` 本來就在展示版不輪詢，詳情頁只讀拆出的任務檔，這一條照既有行為成立_
  - 確認 `shim.ts` 對容器、通知、版本的 GET 回 404 與 `Removed`，畫面顯示「展示版不提供」；缺的才補（補在對應元件，用 `Removed.tsx`）
  - 確認任務詳情頁以拆出的 `tasks~<n>.json` 畫出路線圖（含已關掉的任務）；沒有路線圖時顯示「展示版不提供」
  - 在 `shim.test.ts` 加容器、通知、版本找不到檔的案例
  - 可觀察完成狀態：`shim.test.ts` 對三類路徑的 GET 斷言 404 與 `Removed` 形狀；用拆出的任務檔渲染詳情頁，斷言已關掉的任務有走過的站與退回次數；缺 `line` 的任務渲染出「展示版不提供」而不是空白；產線頁、詳細頁、決定頁載入時不發出任何網路請求
  - 驗證站證據：展示版打開一筆已關掉的任務，錄到走過的站與退回次數；頂端列的鈴鐺與版本顯示「展示版不提供」
  - _Requirements: 2.3, 2.4, 3.4, 4.4, 5.2_
  - _Boundary: 展示版前端對照_

- 要有人補（不是完成狀態，實作站做不到）：`factory-console-snapshot.timer` 在這一筆上線之前不要啟用，上線後由廠主決定。第 1 塊的 PR 內文「給其他任務」那一節寫明這件事。
- 要有人補：Requirement 4.4 說用量與額度畫面可瀏覽，實作站只能用測試確認；實際一輪要幾分鐘要在正式環境量，不是完成狀態。

## 跟別的規格重疊

實作前由 `push-spec.sh` 比對；有重疊的編號寫在這裡。
