# 實作任務 — update-log-shipped

- [x] 1. 父任務與判斷
- [x] 1.1 讀取來源帶出父任務編號
  - `src/server/source/types.ts` 的 `IssueRef` 加 `parent?: number`
  - `src/server/source/github.ts` 的 `toIssueRef` 從 `parent_issue_url` 帶出 `parent`，與 `getRelations` 共用同一段解析
  - `src/server/source/seed.ts` 的 `toRef` 把 `relations.parent` 帶進 `IssueRef.parent`
  - 可觀察完成狀態：`github.test.ts` 斷言同 repo 的 `parent_issue_url` 帶出編號、別的 repo 與沒有欄位都不帶 `parent`；`seed.test.ts` 斷言 `listTasks` 的結果帶 `parent`，沒有 `relations.parent` 的不帶；`getRelations` 的既有測試照樣綠
  - _Requirements: 2.4, 3.1, 3.3_
  - _Boundary: 父任務與判斷_
- [x] 1.2 合成函式改兩條判斷
  - `src/server/update-log/update-log.ts` 的 `composeUpdateLog`：有 `parent` 就不放；有規格的看 `phase === "done"`，不查 PR；沒有規格的照舊要已合併的 PR；拿掉 `SUBTASK_TITLE`
  - `src/server/update-log/update-log.test.ts` 拿掉替有規格主任務配 `task/<編號>` PR 的前提，補下面斷言
  - 可觀察完成狀態：測試斷言（一）有規格、`done`、`pulls` 裡完全沒有它的 PR → 列出；（二）有 `parent`、標題不是「第 K 塊：」→ 不列；（三）沒有 `parent`、標題有「第 2 塊：」、有已合併的 PR → 列出；（四）有規格、已關、`phase` 不是 `done` → 不列；（五）有規格、主任務開著 → 不列；（六）沒有規格、沒有已合併 PR → 不列；（七）`fac-kind-chore` 與沒有類型標籤 → 不列。`SUBTASK_TITLE` 在 `src` 底下搜不到
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 4.1, 4.2, 4.3, 4.5_
  - _Boundary: 父任務與判斷_
- [x] 2. 初始資料
- [x] 2.1 預覽初始資料補三種情況，路由測試走一次
  - `seed/issues.json` 補：一筆有規格、已關、沒有自己 PR 的任務；一筆 `relations.parent` 指向它、標題不是「第 K 塊：」的子任務；一筆沒有父任務、標題有「第 2 塊：」、有已合併 PR 的沒有規格的任務
  - `seed/specs/` 補對應那一筆的 `spec.json`（`phase` 是 `done`、`issue` 指向它）與 `update.json`；`seed/pulls.json` 不放有規格那一筆的 PR
  - `src/server/routes/update-log.test.ts` 用上面三種走一次 `GET /api/update-log`，並數請求：對 GitHub 的呼叫只有 `listTasks`、`listPulls`、`listSpecFiles` 各一次，沒有 `getRelations` 與單筆 `getTask`，超過就紅
  - 可觀察完成狀態：路由測試斷言回應的 `items` 含有規格那一筆與「第 2 塊：」那一筆，不含子任務那一筆；請求預算測試在多打一次時變紅；預覽的更新日誌頁錄得到前兩種出現、子任務不出現。驗證站證據：預覽更新日誌頁錄到有規格沒有 PR 的那一則、「第 2 塊：」那一筆在小事裡、子任務不在
  - _Requirements: 3.2, 3.3, 4.4_
  - _Boundary: 初始資料_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1430 `update-log`（已 `done`） | 不是，只是改同一批檔案，它已經做完 | 不用等 |
| #1521 `waiting-reason-line` | 不是，只是改同一個檔案 `seed/issues.json`，加的是不同的任務 | 不用等，不掛 blocked-by |
