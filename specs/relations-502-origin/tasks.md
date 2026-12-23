# 實作任務 — relations-502-origin

- [x] 1. 關係路由 502 來源測試
- [x] 1.1 在 `GET /api/relations` 的測試區塊補 502 來源的測試
  - 加測試：清單讀成功、每一筆關係讀都失敗，回 200，每一筆 `unreadable`
  - 加測試：關係讀丟的不是 `Error`（字串），回 200，那一筆 `unreadable`
  - 加測試：`?numbers=` 且關係讀失敗，回 200
  - 不改任何非測試的檔案
  - 可觀察完成狀態：`src/server/routes.relations.test.ts` 多了上面三個測試，`commands.test` 全綠；把 `read.ts` 清單失敗以外的路徑改成回 502 時，這幾個測試會紅。驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: 關係路由 502 來源測試_
