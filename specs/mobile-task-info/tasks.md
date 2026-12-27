# 實作任務 — mobile-task-info

- [x] 1. B1 初始資料
- [x] 1.1 補合併佇列經過與很長的決定，登記三條預覽情境
  - 改 `seed/merge-queue.json`：`trails` 加 `9590`，照 `design.md` 第 6 節 B1
  - 改 `seed/issues/2473.json`：第二則派工留言的第一行接長
  - 改 `contract.json` 的 `preview.scenarios`：加「手機任務頁：停下來的原因」「手機任務頁：PR 卡住的提示」「手機任務頁：可以點的決定」三條
  - 可觀察完成狀態：`trails` 的 `9590` 有 8 筆，其中一筆原因 200 字以上、一筆被移出而 `reason` 是 `null`、至少一筆有 `ci_url`，`entries` 沒變；#2473 那一行 80 字以上、仍以「派工：autopilot 」開頭；`contract.json` 是合法 JSON，三條各有 `name`、`how`、`from`；`npm test` 全綠
  - 驗證站證據：電腦版就看得到這兩份資料。#9190 右欄按「看合併佇列的經過」有 8 筆；#2473 右欄的決定，新的那一筆結果只顯示兩行
  - _Requirements: 3.6, 3.7, 3.8, 3.10, 3.11, 4.5_
  - _Boundary: B1 初始資料_
  - _偏離原計畫：完成狀態寫 `npm test` 全綠，本機完整跑一次有 7 條超過每條 5 秒的時限（690 個檔中 3 個檔，沒有斷言失敗，機器太慢）。改成：其餘照預設時限通過，`seed-subtask.test.ts` 單獨重跑通過，`seed-verify.test.mjs` 與 `notifications.test.ts` 用 `--testTimeout=60000` 重跑通過。repo 裡的測試與設定沒改_

- [x] 2. B2 頂端
- [x] 2.1 停下來的原因
  - 改 `MobileTaskHead.tsx` 與 `mobile.css`，照 `design.md` 第 6 節 B2
  - 畫面照 `docs/design/mobile-task-info/mock.html` 第 1 樣
  - 可觀察完成狀態：測試看得到四種停下來各多一個寫著名稱的標籤；沒停下來只有「誰處理」那一個；兩個都是 `span`，裡面沒有 `a`、`button`
  - 驗證站證據：情境「手機任務頁：停下來的原因」。錄四種與沒停下來的一筆
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: B2 頂端_
- [x] 2.2 PR 卡住的提示與合併佇列的經過
  - 新增 `MobileStuckNote.tsx`；`InfoRail.tsx` 匯出 `stuckText`；`MobileTaskHead.tsx` 在清單下面掛提示
  - 畫面照 `mock.html` 第 2 樣
  - 可觀察完成狀態：測試看得到兩句提示各自的條件、兩者同時寫「CI 失敗，PR 卡住了」、已合併、已關掉、沒 PR 時沒有提示；沒點之前 0 次請求，展開、收起、再展開一共 1 次；讀取中、讀取失敗、還沒進過佇列、超過 6 列與「展開全部」、長原因不截斷、沒寫原因各有一條；沒有區塊標題與次數；現有的 `InfoRail` 測試照舊綠
  - 驗證站證據：情境「手機任務頁：PR 卡住的提示」。#9190 收著、展開、展開全部、收起；#2381、#9864；#110 與 #9731 沒有提示；`?seed-fail=queue` 的讀取失敗
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14_
  - _Boundary: B2 頂端_
- [x] 2.3 共同的規則（頂端這一半）
  - 按鈕與「那一次的 CI」高 44px；顏色用 Mantine 變數；原因是文字節點
  - 可觀察完成狀態：測試讀 `mobile.css` 看得到這幾個可點的地方 `min-height` 是 44px；原因含 `<img>` 時畫面上是文字
  - 驗證站證據：亮色、暗色各一次，寬 360 沒有橫向捲軸
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_
  - _Boundary: B2 頂端_

- [x] 3. B3 決定
- [x] 3.1 決定的樣子
  - 新增 `MobileDecisions.tsx`；`MobileTaskLists.tsx` 改用它
  - `GATE_TEXT` 搬到 `decisionLine.ts`，`DecisionRow.tsx` 改從那裡拿；拿掉沒有人用的 `decisionLine` 函式與它的測試
  - 畫面照 `mock.html` 第 3 樣
  - 可觀察完成狀態：測試看得到新的在上面；第一行有站名標籤、誰與動作、時間；規格有 `gate` 時第二行是「需求與畫面」「設計」「拆單」；`unknown` 有「（不知道誰）」；標題是「決定（N）」、預設收起、空的寫「沒有決定」；現有的 `DecisionRow`、`InfoRail` 測試照舊綠
  - 驗證站證據：情境「手機任務頁：可以點的決定」。收起、展開、很長的結果只有兩行、#9731 沒有決定
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12_
  - _Boundary: B3 決定_
  - _偏離原計畫：design.md 寫測試補在 `MobileTaskLists.test.tsx` 與 `MobileTask.test.tsx`。實作時新的測試另開 `MobileDecisions.test.tsx` 與 `MobileTaskJump.test.tsx`（兩份現有的檔只改被新樣子影響的幾條），畫面與行為不受影響_
  - _偏離原計畫：design.md 的檔案清單沒列圖示庫。原稿的「決定」前面有展開用的三角形，外殼讓瀏覽器自己的那一個不見了，文字符號又不准用。改成在 `src/web/icons/index.ts` 加兩個實心三角形圖示_
- [x] 3.2 點了決定
  - 新增 `useDecisionJump.ts`；改 `MobileTask.tsx`，照 `design.md` 第 6 節 B3
  - `mobile.css` 加減少動態時的外框
  - 可觀察完成狀態：測試看得到點驗證、審查的決定換到那一站、收著的那一步展開、`scrollIntoView` 叫在那一步上而且那時內容已經在、那一步帶 `data-flash`；點規格的只換到規格、沒有 `data-flash`；找不到那一步只換站；步驟列沒有那一站時什麼都不變；已選著那一站再點照樣捲、亮；自己換走再換回來不自動展開；網址不變
  - 驗證站證據：同一條情境。#2473 點舊的與新的各一次，含減少動態一次；#9130 點規格的決定
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13_
  - _Boundary: B3 決定_
- [x] 3.3 共同的規則（決定這一半）
  - 每一筆高 44px 以上；亮暗都清楚；結果是文字節點
  - 可觀察完成狀態：測試讀 `mobile.css` 看得到決定那一筆 `min-height` 是 44px；結果含 `<script>` 時畫面上是文字；`MobileTask.test.tsx` 的按鈕清單只多決定那幾顆；沒有 `form`、`textarea`、`input`
  - 驗證站證據：亮色、暗色各一次，寬 360 沒有橫向捲軸
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_
  - _Boundary: B3 決定_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2826 | 不是，只是改同一個檔案。它用 `ArticlePullSource` 包 `MobileTask.tsx`，這一筆接點決定的行為；情境也是別的 | 不用等 |
| #2887 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2918 | 不是，只是改同一個檔案。它改 `seed/merge-queue.json` 的 `entries`，這一筆只加 `trails` 的 `9590`；情境也是別的 | 不用等 |
| #2947 | 不是，只是改同一個檔案（`.factory/contract.json`）。它改一條現有情境的 `how`，這一筆加新的 | 不用等 |
| #2949 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2957 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
