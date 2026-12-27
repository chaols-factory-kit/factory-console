# 實作任務 — mobile-stopped-detail

- [ ] 1. 手機停下來的說明
- [ ] 1.1 電腦版與手機版共用的字頭
  - 新增 `src/web/task/stopped/stoppedFace.ts`：字頭那一行、站名、紅黃線，介面照 design.md 第 6 節
  - `StoppedScene.tsx` 改用 `stoppedFace`，畫面不變
  - 可觀察完成狀態：`StoppedScene.test.tsx` 與 `RerunButton.test.tsx` 一個字不改而全過；`StoppedScene.tsx` 不再自己拼字頭那一行
  - _Requirements: 1.2, 1.3, 1.4, 4.2_
  - _Boundary: 手機停下來的說明_
- [ ] 1.2 手機停下來的說明
  - 新增 `src/web/mobile/MobileStopped.tsx`，由上到下：字頭、標題、副標、最後的輸出、要你做什麼、重新派工
  - 最後的輸出、要你做什麼、重新派工用電腦版的 `LastOutput`、`Todo`、`RerunButton`；樣式沿用 `decide.module.css`
  - 停在標籤沒變、停的站不是實作時，「要你做什麼」第 1 步換成「回電腦看執行紀錄，確認工人有沒有做。」
  - 工人正在跑，或展示版，不畫「重新派工」
  - 新增 `MobileStopped.module.css`：長的輸出與副標折行；「最後的輸出」的開關高 44px
  - 新增 `MobileStopped.test.tsx`，測 design.md 第 9 節列給它的各項
  - 可觀察完成狀態：`MobileStopped.test.tsx` 通過，並看得到這幾件事。四種的字頭、標題、副標跟電腦版一字不差，失敗與被砍掉紅線，另兩種黃線。最後的輸出預設收起、按一次展開、再按收起，沒有輸出就不畫，內容是文字節點。按「重新派工」打的是 `POST /api/tasks/:number/rerun`，帶畫面上的狀態標籤，送出中停用，失敗時按鈕下面寫原因、不寫「已重新派工」。掛上後讓時鐘走 60 秒，請求 0 次；按一次剛好 1 次
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.3, 4.4, 4.5, 4.6_
  - _Boundary: 手機停下來的說明_
- [ ] 1.3 接進手機任務頁
  - `MobileStepper.tsx` 的 `StepContent` 照 design.md 第 6 節的四個條件，把 `MobileStopped` 放在那一站原本內容之上
  - `MobileStepper.tsx` 與 `MobileTask.tsx` 檔頭「只讀」的註解改對
  - 補 `MobileTask.test.tsx`
  - 可觀察完成狀態：`MobileTask.test.tsx` 通過，並看得到這幾件事。停下來的任務一進頁就選著停下來的那一站，說明在原本內容之上，原本內容照舊在。選別的站、停在分辨站、停下來的站由子任務代表、還在等派工、已經關掉，都沒有說明。整頁會送出的按鈕只有「重新派工」一顆
  - 驗證站證據：用情境「手機任務頁：停下來的原因」，寬 390，`#/m/task/9200`、`9201`、`9202`、`9203` 各截一張
  - 驗證站證據：用情境 `stopped-still-waiting`，寬 390 開 `#/m/task/9204` 截一張，沒有多出停下來的說明
  - 驗證站證據：用情境「預覽造動作結果」，寬 390 開 `#/m/task/9200`，網址分別加 `seed-action=ok` 與 `seed-action=fail`，錄按下「重新派工」之後的兩種畫面
  - 驗證站證據：用情境「手機任務頁：停下來的原因」，寬 360 開 `#/m/task/9200` 並展開最後的輸出，亮色與暗色各一張，沒有橫向捲軸
  - 驗證站證據：同一個情境，看得出「重新派工」與「最後的輸出」的開關高度不低於 44 像素
  - _Requirements: 1.1, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 3.1, 4.1, 5.1, 5.2, 5.3_
  - _Boundary: 手機停下來的說明_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2826 | 不是，只是改同一個檔案。它用 `ArticlePullSource` 包 `MobileTask.tsx`，這一筆只改那一支的檔頭註解 | 不用等 |
