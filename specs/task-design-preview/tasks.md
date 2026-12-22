# 實作任務 — task-design-preview

- [x] 1. 讀設計稿
- [x] 1.1 路徑解析與驗證
  - 新增 `src/shared/design-paths.ts`：`parseDesignPaths`、`designKind`、`isDesignPath`，規則照 design 6.1
  - 新增 `src/shared/design-paths.test.ts`
  - 可觀察完成狀態：測試證明 (a) 「在哪」與「路徑」兩種開頭都收；(b) 「名分」那一行不收；(c) 那一節以外的路徑不收；(d) 沒有那一節回空陣列；(e) 同一個路徑出現兩次只回一個；(f) `http://` 與 `https://` 判成 link；(g) `docs/design/` 以外、含 `..`、`%`、`\`、開頭 `/` 的路徑，`isDesignPath` 回 false；(h) 副檔名不分大小寫
  - _Requirements: 1.6, 1.7, 2.4, 4.1, 4.2, 4.3_
  - _Boundary: 讀設計稿_
- [x] 1.2 讀取來源與初始資料
  - `ReadSource` 加 `readDesignFile`（`types.ts`），`github.ts`、`seed.ts` 實作，`cached.ts` 穿過、不快取
  - 新增 `seed/design/`：至少一個 `.html`（內含一個點了會變字的按鈕）、一張圖、一個 `.md`；`seed/issues.json` 加一筆任務，內文有「廠主附的設計稿」那一節，列出這三個、一個很長的路徑、一個不存在的路徑（尚未合併）、一個路徑含 `seed-fail/`（讀取失敗）、一個 `http` 連結、一個不支援的副檔名、一個 `docs/design/` 以外的路徑；兩種欄位名各出現至少一次
  - `.factory/contract.json` 的 `preview.scenarios` 加「設計稿讀取失敗」（照 design 第 10 節）
  - 可觀察完成狀態：測試證明 GitHub 實作對 404 回 `missing`、對 403、500、網路錯誤丟例外；超過 1 MB 丟例外；不過 `isDesignPath` 的路徑丟例外；seed 實作對有檔回 `found`、無檔回 `missing`、`seed-fail/` 丟例外；`npm run seed:verify` 過；`npm run check:fs-reads` 過；`contract.json` 是合法 JSON，`scenarios` 有一條 `from` 為 `specs/task-design-preview/`；PR 內文有「給其他任務」那一節
  - 任務內文要寫明「改 `contract.json` 的 `preview.scenarios`」
  - _偏離原計畫：規格寫 seed 放「一張圖」，實作放的是 `.svg`（文字檔，不用放二進位檔）。規格寫任務內文列出各情況的那一筆，實作做成已關閉、不掛父任務的 #9113：開著的任務會被別的測試算進「等廠主」與各站筆數，而那些測試是寫死數字。為此 `scripts/seed-verify.test.mjs` 的兩個編號清單加了 9113。_
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 讀設計稿_
- [x] 1.3 控制台讀取路由與方案 port 的 `.html` 路由
  - `read.ts` 加 `GET /api/design-file` 與 `GET /api/design-origin`；`plan-server.ts` 加 `GET /design/<路徑>`；型別放 `model.ts`
  - 新增 `design-file.test.ts`、`plan-server.design.test.ts`
  - 可觀察完成狀態：測試證明 (a) `/api/design-file` 對圖片回正確的 `Content-Type`、對 `.md` 回純文字、`missing` 回 404「尚未合併，看不到」、例外回 502 且內文不含本機路徑、資料夾外或種類不對回 400；(b) `/api/design-origin` 在有方案 port 時回 origin、沒有時 404；(c) 方案 port 的 `/design/…` 回 `text/html`，回應標頭含 `sandbox allow-scripts` 且不含 `allow-same-origin`、不送 `Set-Cookie`、Host 不對回 403、非 GET 回 405、不在回應裡注入腳本；(d) 不是 `.html` 的種類在 `/design/…` 得不到內容
  - 驗證：沒有可操作的畫面，證據指向測試
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.3, 3.4_
  - _Boundary: 讀設計稿_
- [x] 2. 任務頁畫面
- [x] 2.1 設計稿區
  - 新增 `src/web/task/design/DesignPreview.tsx`、`.module.css`、`.test.tsx`；`Body.tsx` 在內文下面接上它
  - 畫面上每一個欄位的來源照 design 6.5
  - 可觀察完成狀態：測試證明 (a) 內文沒有那一節時整區不出現；(b) 每一個路徑一列、預設收起，點開、再點收起；(c) 列頭有路徑與種類標籤，長路徑截斷且 `title` 是全文；(d) html 展開成 `iframe`，`sandbox` 屬性恰為 `allow-scripts`，`src` 的 origin 不是控制台的 origin；(e) 圖片展開成 `img`、`.md` 展開成文章；(f) 404 顯示「尚未合併，看不到」、502 顯示「讀取失敗」與「重試」，按重試會再讀一次；(g) link 只有連結、不發請求；(h) 不支援的副檔名顯示「不支援預覽」；(i) 資料夾外的路徑顯示「路徑不在設計稿資料夾」、不發請求；(j) **請求預算**：有 5 個路徑的任務，沒點任何列時檔案請求 0 次，點開 1 列 1 次，收起再開不增加，任務頁重畫（內文沒變）不增加。`npm test` 與 `npm run build` 綠
  - _偏離原計畫：iframe 的 src 原本帶完整的 `docs/design/…`，方案 port 的 `/design/` 會自己再補一次，所以回 404；改成只帶 `docs/design/` 後面那段。框是跨 origin，讀不到框裡有沒有失敗，所以 html 列的說明旁固定放一顆「重試」，按了框重新載入_
  - 驗證站證據：在預覽裡開 seed 那一筆任務，各錄一段：展開 `.html` 並點框裡的按鈕、展開圖片、展開 `.md`、展開「尚未合併」與「讀取失敗」兩列、長路徑那一列；亮色與暗色各一張截圖
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.2, 2.3, 2.5, 3.2_
  - _Boundary: 任務頁畫面_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與自己的情境，這一筆只在 `preview.scenarios` 加一條 | 不用等 |
