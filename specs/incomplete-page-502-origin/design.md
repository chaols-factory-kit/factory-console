# 設計文件 — incomplete-page-502-origin

## 1. Overview

只加測試，不改產品行為。用測試鎖住一件事：任務清單某一頁回了不完整的 JSON 之後，`/api/notifications` 與 `/api/tasks` 下一次讀取自己恢復。

## 2. Goals / Non-Goals

**做：**
- 兩條路徑各測「壞掉那一次回 502」與「下一次回 200」。

**不做：**
- 改不完整回應的處理。#3136 已經修好上線。
- 改兩條路徑的 502 行為。
- 其他不包含的項目見 requirements 的「範圍界定」。

## 3. Boundary Commitments

| Boundary | 做什麼 | 對外的改變 |
|---|---|---|
| 兩條路徑的恢復測試 | 在現有的不完整回應測試上，加兩條路徑的四個測試 | 沒有。只改測試檔 |

## 4. Architecture

架構不變。現有的保護在三個地方，測試從路由打進去，三個一起鎖住。

| 地方 | 現在做什麼 |
|---|---|
| `src/server/source/conditional.ts` | 不完整的回應當作讀取失敗，不存 |
| `src/server/notify/cache.ts` | 沒有暫存時讀取失敗，不留下失敗的結果，下一次再讀 |
| `src/server/routes/notifications.ts`、`src/server/routes/read.ts` | 讀取失敗回 502，內文是「讀取失敗：」加原因 |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/source/incomplete-response.test.ts` | 改。加四個測試，補假的 GitHub 缺的回應 | 兩條路徑的恢復測試 |

## 6. Components & Interfaces

### 兩條路徑的恢復測試（Summary Only）

沿用這個檔案裡假的 GitHub：真的 Octokit 加假的 `fetch`，任務清單第 5 頁第一次回傳被截斷的內容。每一個測試起一個新的控制台（`createApp`），等於剛啟動、沒有通知暫存。同一個控制台對同一條路徑打兩次。

`/api/tasks` 還要讀規格，讀不到整條就回 502。假的 GitHub 現在對 `POST /graphql` 回空陣列，規格分支清單會讀失敗。要補一個「沒有任何規格分支」的回應，恢復那一次才回得了 200。其他讀取照現狀回空陣列就夠。

## 7. Data Models

不變。

## 8. System Flows

一個測試的順序：

1. 起一個新的控制台。
2. 第一次請求。任務清單第 5 頁不完整，回 502。
3. 第二次請求。其他頁回 304，第 5 頁重新給完整內容，回 200。

讀取的頻率與次數不變，產品沒有新增讀取。

## 9. Testing Strategy

| 測試 | 看什麼 | 驗收條件 |
|---|---|---|
| 通知，第一次 | 502，內文含「GitHub 的回應不完整」 | 1.1 |
| 通知，第二次 | 200 | 1.2 |
| 任務清單，第一次 | 502，內文含「GitHub 的回應不完整」 | 1.3 |
| 任務清單，第二次 | 200，任務筆數等於假的 GitHub 給的總數，編號不重複 | 1.4 |

確認測試守得住：暫時拿掉 `conditional.ts` 的不完整判斷，四個測試要紅。看完改回去。

## 10. Integration & Migration Notes

沒有上線順序。沒有資料要搬。

## 11. Open Questions / Risks

| 風險 | 影響 |
|---|---|
| 21 筆 502 是 #3136 那一次，這是推論，沒有用時間核對過 | 猜錯的話，502 再出現時監控站會再開任務 |
| 只測剛啟動的那一種。已經讀成功過之後的增量讀取不在這一筆 | 有通知暫存時回舊的內容，不回 502。不完整的回應一樣不存 |
| 假的 GitHub 有五百多筆任務，`/api/tasks` 的測試每一次都讀全部時間線 | 測試比較慢。超過預設時限就只放寬那幾個測試 |

沒有要廠主回答的題目。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | 兩條路徑的恢復測試 |
| 1.2 | 兩條路徑的恢復測試 |
| 1.3 | 兩條路徑的恢復測試 |
| 1.4 | 兩條路徑的恢復測試 |
