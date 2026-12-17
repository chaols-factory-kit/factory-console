# 實作任務 — implement-pr-body-files

- [x] 1. P1 PR 細節的讀取
- [x] 1.1 型別與 reader
  - 新增 `src/shared/pull-detail.ts`：`PullDetail`、`PullFile`、`ChangeRequest`、`PullDetailError`、`kind` 分類、`pullFileAnchor`（路徑的 SHA-256 十六進位）
  - reader 介面加 `getPullDetail(pull)`；`github.ts` 實作（讀 PR 說明、檔案清單分頁、review 清單分頁取最新一則要求修改）；`cached.ts` 直通；`seed.ts` 讀固定資料
  - 可觀察完成狀態：單元測試用假的 GitHub 回應，證明說明 null 回空字串、檔案跨頁讀完、多則 review 取最新一則要求修改、沒有要求修改回 null、要求修改而內文空仍回一則、三讀任一失敗整個 PR 回 `unreadable` 並帶正確的 `kind`、`anchor` 等於路徑的 SHA-256。`npm test` 綠
  - _Requirements: 1.1, 1.3, 2.1, 2.4, 2.5, 3.2, 3.3, 3.4, 5.3_
  - _Boundary: P1 PR 細節的讀取_
- [x] 1.2 路由與前端讀取
  - `read.ts` 加 `GET /api/tasks/:number/pull-detail`：所有配得上的 PR 各讀一次，編號新到舊，一個失敗不拖累另一個
  - `api.ts` 加 `fetchPullDetail`；新增 `usePullDetail(number, cache)`，cache ref 形狀同 `useQueueTrail`
  - 可觀察完成狀態：路由測試證明不合法編號 400、找不到任務 404、兩個 PR 新的在上、一個 PR 失敗另一個仍是 `ok`、沒有 PR 回 `{ pulls: [] }`、回應有 `Cache-Control: no-store`、不送 GitHub 事件；處理一筆有內文的 PR 之後，本機日誌輸出不含說明與檔名。hook 測試證明換任務才重讀、卸載後晚到的回應丟掉、帶 cache 重掛不重讀。`npm test` 綠
  - _Requirements: 1.2, 1.4, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: P1 PR 細節的讀取_
- [x] 1.3 固定資料與預覽情境
  - `seed/` 造：長說明含表格與程式碼區塊、說明空、沒改檔案、檔案 100 個以上與長路徑、被要求修改有內文、被要求修改沒內文、一筆任務兩個 PR、一個 PR 讀不到（`?seed-fail=pull-detail`）
  - `.factory/contract.json` 的 `preview.scenarios` 加一條 `?seed-fail=pull-detail`，`from` 為 `specs/implement-pr-body-files/`。**任務內文要寫明「改 `contract.json` 的 `preview.scenarios`」**，實作站才准改那一份
  - 可觀察完成狀態：`contract.json` 是合法 JSON，`scenarios` 有一條 `from` 為 `specs/implement-pr-body-files/` 而 how 含 `seed-fail=pull-detail`；用 seed 讀路由，上面八種情況各有一筆；請求預算測試：不點開實作站，任務頁開著跑一段時間，`pull-detail` 打 0 次；點開後重新繪製與切走再切回來，每個任務只打 1 次，兩個 PR 的任務 `getPullDetail` 各 1 次。`npm test` 綠
  - 驗證：沒有可操作的畫面，證據指向測試
  - _偏離原計畫：規格寫「請求預算測試點開實作站」，但實作站在第 2 塊才接上 hook。這一塊的預算測試改成：任務頁不點開時 `pull-detail` 打 0 次；hook 掛上、重新繪製、切走再切回來打 1 次；server 端兩個 PR 的任務 `getPullDetail` 各 1 次。第 2 塊接上畫面後再補畫面層的那一條。固定資料不新增 PR，借用既有的 201、202、203、205、206、207、209、210，`seed/pull-details.json` 以 PR 編號為鍵；檔案很多的那筆用 `files_generated` 由 seed 來源產生。_
  - _Requirements: 5.1, 5.2_
  - _Boundary: P1 PR 細節的讀取_

- [x] 2. P2 實作站畫面（等 P1）
- [x] 2.1 重寫實作站
  - 重寫 `Implement.tsx`：最上面退回原因（有才畫）、每個 PR 一張卡新到舊、卡裡說明全文（用 `Text`）、可收合的檔案清單；拿掉 `earlierRounds`、`sameCommit` 與「上一輪為什麼被退回」區塊
  - `TaskPage.tsx` 擁有 hook 的 cache ref 並傳給 `Implement`；`styles.css` 補樣式
  - 可觀察完成狀態：從 `seed/` 讀的畫面測試證明：整頁不含「上一輪為什麼被退回」與「沒有紀錄」；有被退回才有退回區塊，內文空寫「被退回過，沒有寫原因」；說明空寫「沒有說明」；沒改檔案寫「沒有改檔案」且沒有 `<details>`；清單預設收合且標題是「改了 N 個檔案」；每個檔名的 `href` 是 `https://github.com/<repo>/pull/<n>/files#diff-<anchor>`、`target="_blank"`、`rel` 含 `noopener`；讀取中寫「讀取中」；讀不到寫「讀不到」加原因種類，不畫空白；沒有 PR 只寫「還沒有 PR」；畫面不含任何 diff 內容。`npm test` 綠
  - 驗證站證據：實作站點開後，錄到說明用 Markdown 顯示、清單收合再展開、點檔名開新分頁；`?seed-fail=pull-detail` 錄到讀不到
  - _偏離原計畫：畫面測試的資料不從 `seed/` 讀，而是在測試裡用假的 `pull-detail` 回應，形狀同 seed。檔案清單用 Mantine 的 `List`，因為 `<ul>` 被「沒有預設控件」的掃描擋掉。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 5.3_
  - _Boundary: P2 實作站畫面_

- [x] 3. P3 審查站提醒
- [x] 3.1 逐行讀 diff 的提醒
  - `Review.tsx` 多收 `repo`；`TaskPage.tsx` 把它傳進去。`task.severity.level === "major"` 時，風險說明之上畫「這一筆要逐行讀 diff」，連到編號最新那個 PR 的 `/files`，新分頁、`rel` 含 `noopener`
  - 可觀察完成狀態：畫面測試證明 `major` 有提醒且連結指向編號最大的 PR；`normal`、`notice`、`important`、`level: null`（含標籤矛盾）都沒有提醒；`major` 而沒有 PR 時只有字、沒有連結；這一塊不打任何新的 fetch。`npm test` 綠
  - 驗證站證據：用 seed 裡一筆重大的任務，錄到審查站最上面的提醒與連結
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - _Boundary: P3 審查站提醒_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `up_command` 並加 `4871` 的情境；這一筆只加 `?seed-fail=pull-detail` 一條 | 不用等 |
