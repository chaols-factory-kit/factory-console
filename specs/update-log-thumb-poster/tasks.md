# 實作任務 — update-log-thumb-poster

- [x] 1. 找截圖
- [x] 1.1 `posterFor`：找出一段錄影同資料夾的截圖
  - 在 `src/server/evidence/layout.ts` 加 `posterFor(rel, round)`，規則照 `design.md` 6.1
  - 單元測試涵蓋：一張、多張取檔名排序最前、只有比對圖（`diff`、`expected`、`actual`）回 `null`、沒有截圖回 `null`、不同資料夾的不算、跳過的資料夾不算、副檔名大小寫
  - 可觀察完成狀態：同一資料夾有 `b.png` 與 `a.png` 時回 `a.png` 的 `file.name`；只有 `x-diff.png` 時回 `null`；錄影在 `run1/` 而截圖在 `run1/情境/` 時回 `null`
  - _Requirements: 1.1, 1.5_
  - _Boundary: 找截圖_
- [x] 1.2 兩條路把 `poster` 帶出去
  - `src/shared/update-log.ts` 的 `EvidenceRef` 加選填 `poster`；`src/shared/model.ts` 的 `EvidenceIndexResponse` 的 `files` 項目加選填 `poster`
  - `src/server/update-log/pick-evidence.ts` 與 `src/server/routes/read.ts` 的 `toEvidenceIndex`，只對錄影項目呼叫 `posterFor` 並帶 `poster`（有才帶，沒有就不寫這個欄位）
  - 測試：同一份檔案清單餵給兩條路，同一段錄影的 `poster` 相同；圖片項目沒有 `poster`；清單裡原有的項目、順序、挑選規則不變
  - 可觀察完成狀態：`toEvidenceIndex` 對有同資料夾截圖的錄影回 `{ name, kind: "video", poster }`，對沒有的回 `{ name, kind: "video" }`；`pickEvidence` 同樣；既有的 `pick-evidence` 與 evidence-index 測試不改動斷言仍綠
  - _Requirements: 1.1, 1.4, 3.2_
  - _Boundary: 找截圖_

- [x] 2. 縮圖畫法
- [x] 2.1 縮圖用截圖或灰底，不載入錄影
  - `src/web/updatelog/Thumbs.tsx` 的 `Thumb`：錄影有 `poster` 畫 `<img loading="lazy" alt="">`，沒有就不畫任何媒體元素；不再產生 `<video>`
  - `src/web/task/stations/VerifyThumbs.tsx` 把清單項目的 `poster` 帶進 `EvidenceRef`
  - 更新既有測試：`UpdateLog.test.tsx` 裡「錄影有 `preload="none"`」的斷言改成新規則；`VerifyThumbs` 測試加 `poster` 的案例
  - 可觀察完成狀態：元件測試裡，錄影帶 `poster` 時格子裡有指向 `/api/pulls/<n>/evidence/<poster 路徑>` 的 `<img>`；沒有 `poster` 時格子裡沒有 `<img>` 也沒有 `<video>`；整個縮圖列（更新日誌、任務頁驗證那一步、燈箱下方小格）的 DOM 裡沒有任何 `<video>`；格子數、`+N`、點下去開燈箱的既有測試仍綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 3.1, 3.3_
  - _Boundary: 縮圖畫法_
- [x] 2.2 播放記號的三角形用樣式畫
  - `src/web/updatelog/updatelog.css`：`.ul-thumb.play::after` 保留圓底，拿掉內嵌的 `data:` 圖片；用 `::before` 加 `clip-path` 畫白色三角形，置中；小事那一列的小格同一組樣式
  - 樣式檔測試：`.ul-thumb.play` 相關規則不含 `data:` 與 `url(`；有三角形的規則；小格沒有另寫一份三角形
  - 不改 `src/server/guard.ts`
  - 可觀察完成狀態：樣式檔測試讀 `updatelog.css`，`.ul-thumb.play` 的規則裡找不到 `data:image` 與 `url(`，且 `.ul-thumb.play::before` 有 `clip-path` 與白色背景；既有的 `console-csp.test.ts`、`app.test.ts` 的 `default-src 'self'` 斷言不改動仍綠
  - _Requirements: 2.1, 2.2, 2.3, 3.1_
  - _Boundary: 縮圖畫法_
- 驗證站證據：預覽裡更新日誌那兩段錄影（初始資料沒有同資料夾截圖）的縮圖是灰底加完整的圓底白三角形，不是黑點；任務頁驗證那一步同樣；點縮圖仍開燈箱
- 要有人補：初始資料裡一段錄影加一張同資料夾的截圖（二進位檔，實作站寫不出來），補了預覽才看得到「有截圖」那一種。沒補的話那一種只靠 2.1 的測試驗

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2199 media-annotate | 不是，只是改同一個檔案（`VerifyThumbs.tsx`、`updatelog.css`）。它加的是 `annotate` 與標註版面樣式，這一份加的是 `poster` 與播放記號樣式 | 不用等 |
