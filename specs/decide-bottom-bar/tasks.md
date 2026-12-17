# 實作任務 — decide-bottom-bar

- [x] 1. 右欄其他動作
- [x] 1.1 新增 OtherActions，放進右欄「其他動作」
  - 新增 `src/web/task/OtherActions.tsx`，照 design 6.1 的表依 `task.place.box` 畫 `Triage part="other"`、`WontDoActions`、`StepBack`
  - `Triage`（`src/web/actions/Triage.tsx`）加 `part` 參數，不帶時行為不變
  - `InfoRail` 的「其他動作」那一區放 `OtherActions`，原本「哪幾站有動作紀錄」的清單留著
  - 可觀察完成狀態：待補充的任務，右欄「其他動作」看得到「改判狀態」「改判類型」；不處理的任務看得到「關掉」「送回分辨」；有上一個標籤的任務看得到「退回上一個標籤」；換選中的站，右欄這幾個還在；`OtherActions` render 時 `fetch` 次數是 0
  - _Requirements: 4.1, 4.3, 5.1_
  - _Boundary: 右欄其他動作_
- [x] 1.2 ActionDock 不再放其他動作
  - 拿掉 `StepBack` 與 `dock-more` 摺疊，分辨框只畫 `part="decide"`，不處理框不畫 `WontDoActions`
  - 可觀察完成狀態：測試顯示審查、驗證、分辨、不處理四種框的底部列都找不到「退回上一個標籤」「改判狀態」「改判類型」「關掉」「送回分辨」；審查與驗證的「沒有開著的 PR」「沒有證據，不能合併」文字與 disabled 條件跟改之前相同；每一個動作按下去送出的路徑與內容跟改之前相同
  - _Requirements: 4.2, 5.1, 5.3_
  - _Boundary: 右欄其他動作_

- [x] 2. 三站用底部按鈕列
- [x] 2.1 分辨、實作、上線改用 Ask 與 ActionDock
  - `TaskPage.tsx` 的 `Panel`：三站 waiting 時最上面放 `Ask`，最下面（`StationFoot` 之後）放 `ActionDock`
  - 拿掉 `.station-decide` 與 `Now` 在任務頁的用法；先 grep 確認 `Now` 沒有別處用到才拿掉函式，`Sentence`、`SpecState`、`STATE_TEXT` 留著
  - 可觀察完成狀態：分辨、實作、上線三站在等決定時，最上面有「問你什麼」，最底下有 `data-block="action-dock"`，頁面上找不到 `.station-decide`；看別的站或任務不在等決定時，找不到 `data-block="action-dock"`；沒寫明問什麼時寫「沒有寫明問什麼」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2_
  - _Boundary: 三站用底部按鈕列_
  - _偏離原計畫：`Now` 函式沒拿掉。grep 看到它還被 `BlockedNow`、`ActionDock` 的比對測試與多個測試檔引用，所以只拿掉任務頁的用法與 `.station-decide`。_
  - 驗證站證據：六站各錄一段，等決定時按鈕在中間欄底部、捲動時不跟著走

- [ ] 3. 退回要填原因的鎖定測試
- [ ] 3.1 補退回的測試
  - 規格站：沒按「退回」看不到原因欄；按了之後出現；原因空白或只有空白時「送出退回」不能按
  - 審查站：評論空白或只有空白時「送出評論」不能按
  - 列出任務頁所有有「退回」字樣的按鈕，每一個都要在測試裡有一條要求原因的斷言
  - 可觀察完成狀態：`commands.test` 跑得到上述測試，把 `SpecBar` 或 `Review` 的 `disabled` 條件拿掉時它們變紅
  - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 退回要填原因的鎖定測試_

## 跟別的規格重疊

`specs/task-three-columns/`（#1746）改的檔案跟這一份有重疊（`TaskPage.tsx`、`InfoRail.tsx`、`styles.css`）。#1746 已經關閉並上線，不用等：加的不是同一個東西，這一份只在它做好的三欄上改。
