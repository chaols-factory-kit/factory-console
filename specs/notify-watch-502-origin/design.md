# 設計文件 — notify-watch-502-origin

## 1. Overview

`/api/notify-watch` 的行為本來就對：非預覽模式下，502 只來自讀開著的任務、開著的 PR 或時間線失敗。這一筆不改行為，只補測試，把它鎖住。做法跟 `specs/relations-502-origin/` 一樣。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 補測試鎖住 requirements 的三條驗收條件 | 改 `src/server/routes/notify-watch.ts` 或任何 code |
| | 改 `docs/known-errors.md`、監控來源（requirements 的「不包含」） |

## 3. Boundary Commitments

只有一塊：**通知監看路由的 502 來源測試**。

## 4. Architecture

不變。`/api/notify-watch`（`src/server/routes/notify-watch.ts`）的回應：

| 情況 | 狀態碼 |
|---|---|
| 沒有讀取來源 | 404 |
| 查詢字串超過上限 | 414 |
| 讀取成功，或讀取失敗而暫存有舊的 | 200 |
| 讀取失敗而暫存沒有舊的 | 502，內文經 `scrub`，不含路徑 |
| seed 模式的模擬參數失敗 | 當沒帶，走 200 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/routes/notify-watch.test.ts` | 加測試。既有的「讀失敗：沒舊的回 502 且訊息不含路徑；有舊的回舊的」已涵蓋第 1、2 條的清單失敗那一半，不重寫 |

## 6. Components & Interfaces

**通知監看路由 502 來源測試**（Summary Only）：在 `GET /api/notify-watch` 的測試區塊加一組，用既有的 `countingReader` 與 `make`，不加新的輔助程式。

## 7. Data Models

無。

## 8. System Flows

測試用的請求：

| 情境 | 預期 |
|---|---|
| 開著的 PR 清單讀失敗，暫存沒有舊的 | 502，內文不含路徑 |
| 時間線讀失敗，暫存沒有舊的 | 502，內文不含路徑 |
| 讀取丟的例外不是 `Error`（丟字串），暫存沒有舊的 | 502 |
| 時間線讀失敗，暫存有舊的且已過期 | 200，回舊的 |
| seed 模式帶會讓模擬失敗的參數 | 200，不是 502 |
| 沒有 reader、查詢字串太長 | 404、414（既有） |
| 開著的任務清單讀失敗 | 502（既有） |

這一塊沒有新增輪詢、計時器或路由，不需要請求預算（同檔的「請求預算」已有）。

## 9. Testing Strategy

測試就是產出。跑 `.factory/checks.json` 的 `commands.test`。

## 10. Integration & Migration Notes

無上線順序。只加測試。

## 11. Open Questions / Risks

| | |
|---|---|
| 這 7 筆 502 是否集中在幾分鐘內 | 查不到，沒有時間資料。已在 requirements 推出去 |
| PR 清單或時間線讀失敗是否一定讓路由丟例外 | 依 `light-read.ts` 的 `Promise.all` 應該會。實作時先跑一次確認；若不丟，是測試前提錯了，停下來回報，不改 code |

## 跟別的規格重疊

`src/server/routes/notify-watch.test.ts` 若與別的未完成規格重疊，加的是不同的測試，不用等。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1 | 通知監看路由 502 來源測試（既有「讀失敗」鎖住任務清單；新測試補 PR 清單、時間線、非 `Error` 例外） |
| Requirement 1.2 | 通知監看路由 502 來源測試（既有「有舊的回舊的」；新測試補時間線失敗而有舊的） |
| Requirement 1.3 | 通知監看路由 502 來源測試（既有 404、414；新測試補模擬失敗不回 502） |
