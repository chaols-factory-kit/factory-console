# 實作任務 — showcase-live-blank-guard

- [x] 1. 線上檢查
- [x] 1.1 新增 `live-check.mjs` 與它的測試
  - `liveUrl(remote)`：由 `SHOWCASE_REMOTE` 推出 `https://<owner>.github.io/factory-console-snapshot/`，推不出回 `null`
  - `checkLive`：一次 GET、寫死逾時 `LIVE_TIMEOUT_MS = 15000`、0 位元組判 `blank`、有內容判 `ok`、連不上／逾時／非 2xx 判 `check-failed` 並帶種類
  - 讀寫狀態目錄的 `live.json`（`{ "state": "blank" | "ok" }`）；檢查失敗不改它；讀不到或壞掉當成沒有上一次
  - 日誌只寫種類與狀態碼，不寫回應內容與權杖
  - 可觀察完成狀態：`live-check.test.mjs` 涵蓋 https／ssh／`.git`／不合形狀的網址推導、0 位元組、有內容、連不上、逾時、404、500、`blank`→`ok` 寫恢復、`check-failed` 後 `live.json` 不變，全部通過；沒有上一次而線上是空的時只寫空的，不寫恢復
  - _Requirements: 1.1, 1.3, 1.5, 2.1, 2.4, 2.5, 3.1_
  - _Boundary: 線上檢查_
- [x] 1.2 `run.mjs` 每輪呼叫檢查並帶進結束碼
  - 原本的流程不動；每一條 return 的路（含 `unchanged`、`rate-limited`、`push-failed`、`no-site`）結束後都走同一個檢查，`busy` 不檢查
  - 檢查包 try/catch，任何例外轉成 `check-failed`，不改原回傳的 `status`
  - 回傳值加 `live`；`main()` 在 `live.state === "blank"` 時以非零結束，判斷抽成可測的小函式；檢查失敗與 `ok` 不影響結束碼
  - 空白時不呼叫 `publish`
  - 可觀察完成狀態：`run.test.mjs` 看得到：`unchanged` 那一輪發出恰好 1 次檢查請求，網址就是推出的那一個；`published` 那一輪同樣 1 次；`busy` 0 次；空白時回傳 `live.state === "blank"`、`publish` 沒有因此被呼叫；檢查失敗時 `status` 與沒加檢查時相同；`snapshot` 的請求數與沒加檢查時相同；請求次數超過上限測試就紅；`last.json` 的內容不因檢查結果而變
  - _Requirements: 1.2, 1.4, 2.2, 2.3, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 線上檢查_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1176 `showcase-snapshot` | 對方已完成，只是改同一支 `run.mjs`，加的不是同一個東西。不用等 |
