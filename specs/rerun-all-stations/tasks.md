# 實作任務 — rerun-all-stations

- [x] 1. A. 貼標籤事件與路由
- [x] 1.1 新事件：貼 rerun 標籤
  - 在 `src/server/events/writer.ts` 新增一個事件：從預設分支的 `.factory/gates.json` 讀 `rerun_label`，在這一筆任務上貼它。不寫死名稱
  - 送出前重讀任務：已關掉、狀態標籤跟 `seen` 不同、已經帶著 rerun 標籤，都回失敗不貼
  - 拿掉 `removeStatusLabel`（只有舊的 rerun 路由用它），檔頭的事件數註解跟著改
  - 可觀察完成狀態：`writer.test.ts` 看得到：貼的標籤名稱是 `gates.json` 的 `rerun_label`；`gates.json` 讀不到或沒有這個欄位時失敗且沒有任何寫入；已關掉、`seen` 過期、已帶標籤各自失敗且沒有寫入；成功時只有一次貼標籤的請求，沒有撕標籤、沒有改內文；GitHub 失敗時不回成功；`removeStatusLabel` 已不在 writer 裡
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.3, 3.5_
  - _Boundary: A. 貼標籤事件與路由_
- [x] 1.2 路由改認四種情況
  - `src/server/routes/actions.ts` 的 `rerun` 路由：任務是 `stoppedKind` 的四種之一，或是分辨站單一 `fac-triage` 加 `worker-failed`，而且沒有工人在跑，才呼叫 1.1 的事件，否則拒絕並寫現在的狀態
  - 沒有憑證回「沒有憑證，按鈕不會送出」
  - 可觀察完成狀態：`actions.rerun.test.ts` 看得到：failed、stopped、stuck、cut 與分辨站失敗各成功一次且送出的只有貼標籤；不是這四種、有工人在跑、`seen` 過期、已關掉各自被拒絕且沒有寫入；沒有憑證的訊息正確；重複按第二次被擋；`app.ts` 的路由表沒有新增路徑；請求預算測試：按一次只讀一次任務、一次 `gates.json`、貼一次標籤，超過上限就紅，跑在 `commands.test`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.5_
  - _Boundary: A. 貼標籤事件與路由_

- [x] 2. B. 中欄按鈕
- [x] 2.1 重新派工按鈕放進「要你做什麼」後面
  - _偏離原計畫：`useSend` 失敗時不留原因（只交給右上角的紀錄），所以按鈕用它的 `transport` 參數接住路由回的 `error`，寫在按鈕下面。_
  - 新增 `src/web/task/stopped/RerunButton.tsx`：實心、重新整理圖示、寬 9em，樣子照 `ui/rerun-button.html`；站名用 `StationName`；打 `/api/tasks/:number/rerun`，帶 `seen: task.status_labels`
  - `StoppedScene.tsx` 在 `Todo` 後面放它；有工人在跑（`runningTasks`）不畫
  - 送出中停用；失敗與沒有憑證在按鈕下面一行紅字，寫路由回的原因
  - 可觀察完成狀態：元件測試看得到：四種 `kind` 都有按鈕且樣子相同、`被砍掉` 可按；有工人在跑時沒有按鈕；送出中按鈕停用；送出失敗與沒有憑證各自顯示原因；`TriageButtons` 的分辨站按鈕沒被改動且仍打同一條路由
  - 驗證站證據：用情境 `stopped-failed`、`stopped-quiet`、`stopped-stuck`、`stopped-cut` 各錄到按鈕出現，`stopped-still-waiting` 沒有按鈕；用 `預覽造動作結果`（`?seed-action=ok｜fail`）錄按下去之後成功與失敗的畫面
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.5, 2.6, 3.3, 3.4_
  - _Boundary: B. 中欄按鈕_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| `specs/rerun-dispatch/`（已合併） | 不用等，它已經在 code 裡 |
| `specs/stopped-label-unchanged/`（#2656，已合併） | 不用等，它已經在 code 裡 |
