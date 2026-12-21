# 實作任務 — rerun-dispatch

- [x] 1. A. 重新派工的後端
- [x] 1.1 撕狀態標籤與 rerun 路由
  - `writer.ts` 加 `removeStatusLabel`：只撕指定的那一個狀態標籤，不貼任何標籤，不動別的標籤與內文
  - `actions.ts` 加 `POST /api/tasks/:number/rerun`，body 帶 `seen`；順序：憑證、讀最新任務與過期檢查、確認是 `fac-triage` 且 `worker-failed` 且沒在跑、撕標籤
  - `app.ts` 把 `/api/tasks/:number/rerun` 登記進寫入權限清單
  - 可觀察完成狀態：測試看得到——成功時只撕掉 `fac-triage`，其他標籤與內文沒動；`seen` 過期、不是 `fac-triage`、不是 `worker-failed`、有工人在跑、已關掉各自被拒絕且不撕任何東西，訊息寫現在的狀態；沒有憑證回「沒有憑證，按鈕不會送出」；GitHub 失敗回失敗原因、不回成功；連按第二次被擋下；路由不碰 `.factory/dispatch.py` 與派工的狀態檔
  - _Requirements: 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.1_
  - _Boundary: A. 重新派工的後端_

- [ ] 2. B. 中欄按鈕
- [ ] 2.1 失敗那一格的「重新派工」
  - `TriageButtons.tsx` 的 `failed` 清單改成「重新派工（主要）、判定不做」，一樣大、並排
  - 按下去呼叫 `rerun`，送出中停用，失敗顯示原因，成功之後重讀任務
  - `Triage.tsx` 失敗那一格拿掉「要你動手」
  - `icons/index.ts` 加重新整理圖示
  - 請求預算測試：按一次只打一次 rerun 與一次重讀，不新增輪詢
  - 可觀察完成狀態：元件測試看得到——`failed` 情境有兩顆按鈕且順序是「重新派工」「判定不做」；其他八種情境沒有「重新派工」；畫面沒有「要你動手」；送出中按鈕停用；失敗時畫面顯示失敗原因而不是成功；請求預算測試超過上限就紅
  - 驗證站證據：預覽裡工人失敗那一格的兩顆按鈕與沒有憑證時的提示。預覽沒有權杖，事件真的送出的那一半靠 1.1 的測試
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.9, 2.2_
  - _Boundary: B. 中欄按鈕_
