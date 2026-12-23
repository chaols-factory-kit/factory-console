# 技術設計 — relations-502-origin

## 1. Overview

`/api/relations` 的行為本來就對：非預覽模式下，502 只來自讀開著的任務清單失敗。這一筆不改行為，只補測試，把它鎖住。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 補測試鎖住 requirements 的三條驗收條件 | 改 `src/server/routes/read.ts` 或任何 code |
| | 改 `docs/known-errors.md`、監控來源（requirements 的「不包含」） |

## 3. Boundary Commitments

只有一塊：**關係路由的 502 來源測試**。

## 4. Architecture

不變。`/api/relations`（`src/server/routes/read.ts`）有兩條讀取路徑：

| 路徑 | 讀什麼 | 回 502 的條件 |
|---|---|---|
| 不帶參數（輪詢） | `reader.listOpenTasks()`，再每筆各讀關係 | 只有清單讀失敗 |
| `?numbers=` | 指定的幾筆，不讀清單 | 沒有（每筆各自成敗） |

另有預覽專用的 `seed-fail=relations` 會回 502，只在 seed 模式；非預覽模式不受影響。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/routes.relations.test.ts` | 加測試。既有的「列任務失敗：502 帶原文」與「某一筆失敗：200」已涵蓋第 1、2 條，不重寫 |

## 6. Components & Interfaces

**關係路由 502 來源測試**（Summary Only）：在 `GET /api/relations` 的測試區塊加一組，用既有的 `fakeReader` 與 `make`，不加新的輔助程式。

## 7. Data Models

無。

## 8. System Flows

測試用的請求：

| 情境 | 預期 |
|---|---|
| 清單讀成功，每一筆的關係都讀失敗 | 200，每一筆 `unreadable` |
| 清單讀成功，關係讀的例外不是 `Error`（丟字串） | 200，那一筆 `unreadable` |
| `?numbers=` 且關係讀失敗 | 200，不是 502 |
| 沒有 reader | 200，`no-credential` |
| 清單讀失敗 | 502（既有） |

這一塊沒有新增輪詢、計時器或路由，不需要請求預算（`relations-budget.test.ts` 已有）。

## 9. Testing Strategy

測試就是產出。跑 `.factory/checks.json` 的 `commands.test`。

## 10. Integration & Migration Notes

無上線順序。只加測試。

## 11. Open Questions / Risks

| | |
|---|---|
| 12-22 到 12-23 那 4 筆 `/api/poll` 是否集中 | 查不到，沒有時間資料。已在 requirements 推出去 |

## 跟別的規格重疊

`src/server/routes.relations.test.ts` 若與別的未完成規格重疊，加的是不同的測試，不用等。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1 | 關係路由 502 來源測試（既有「列任務失敗」鎖住，新測試確認清單失敗仍是唯一來源） |
| Requirement 1.2 | 關係路由 502 來源測試（既有「某一筆失敗」，加每一筆都失敗與非 `Error` 例外） |
| Requirement 1.3 | 關係路由 502 來源測試（`?numbers=` 失敗、沒有 reader、每筆失敗都不回 502） |
