# 技術設計 — errors-route-visible

## 1. Overview

`errors` 命令的程式碼已經輸出 `by_route` 與 `by_status`（#1011）。這一份不改命令，只在命令層的測試補一條：從 `runCli` 的輸出直接檢查兩格在、總和對、鍵是樣板。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 在 `cli.test.ts` 補 `errors` 的路徑與狀態碼測試 | 改 `summarize.ts`、`cli.ts` |
| | 讓主 checkout 的 `dist/` 保持新（廠主還沒決定，見 requirements） |
| | 改 `fac-monitor`、日誌欄位、`docs/known-errors.md` |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | errors 輸出測試 | 只動 `src/server/monitor-log/cli.test.ts` |

## 4. Architecture

不變。`runCli(["errors"])` 讀日誌、呼叫 `summarize`，輸出 JSON。`summarize.test.ts` 已守單元層（總和、只含 5xx）；缺的是命令輸出層。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/monitor-log/cli.test.ts` | 新增一個 `it` |

## 6. Components & Interfaces

**Boundary 1：errors 輸出測試（Summary Only）。** 用既有的 `tmpLog` 與 `run`，放入幾筆 5xx（含不同路徑與狀態碼）與一筆 200，解析輸出，檢查三件事：有 `by_route` 與 `by_status`；兩者各自的加總等於 `server_errors`；鍵是樣板（不含任務編號與查詢參數）。再檢查 `server_errors`、`exceptions`、`by_kind` 仍在。沒有畫面。

## 7. Data Models

不變。

## 8. System Flows

測試呼叫 `runCli`，沒有輪詢、計時器或路由，不增加執行時成本。

## 9. Testing Strategy

跑在 `checks.json` 的 `commands.test`。測試的資料是日誌行，路徑用已經是樣板的字串，另放一筆帶查詢參數的原始路徑，看輸出鍵不含它。

## 10. Integration & Migration Notes

只有測試，沒有上線順序。

## 11. Open Questions / Risks

- 日誌行的 `path` 是樣板還是原始路徑，由寫日誌那一側決定。實作時先讀 `summarize.ts` 怎麼分組，測試照它現有的行為寫，不改它。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 輸出兩格、加總等於 `server_errors` | Boundary 1 |
| R1.2 `by_route` 鍵是樣板 | Boundary 1 |
| R1.3 保留既有欄位 | Boundary 1 |
