# 實作任務 — task-run-log-3

順序：1 先，2 後。2 要 1 的欄位與初始資料。

- [x] 1. 紀錄資料與預覽情境
- [x] 1.1 型別與 server 合成
  - `src/shared/run-record.ts` 加 `RunSaid` 型別與選填的 `RunRecord.said`，照 `design.md` 第 6 節
  - `src/server/runs/run-record.ts` 收每一筆 `result`，照第 6 節的判斷表決定還在不在跑
  - `said` 的文字做跟 `summary` 一樣的去 ANSI、遮憑證、拿掉路徑、截斷
  - `src/server/runs/run-record.test.ts` 加案例：三筆 `result` 的跑著與結束、判斷表的每一列、邊界條件表的每一列、請求預算
  - 可觀察完成狀態：測試裡，中途有兩筆 `result` 的一輪，跑著時 `outcome` 與 `summary` 是 `null`、`said` 有全部；結束時 `summary` 是最後一筆、`said` 是前面幾筆；沒有 `result` 時 `said` 是空陣列；一次合成仍然只開 `.jsonl` 與 `.log` 各一次
  - _Requirements: 1.1, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 5.1, 5.2_
  - _Boundary: 紀錄資料與預覽情境_
- [x] 1.2 初始資料與情境登記
  - `seed/run-records/20261204-100000-fac-implement-9701.jsonl` 在兩批動作之間插兩筆帶 `t` 的中途 `result`。第一筆有多行與 Markdown，含「工廠回饋」一節
  - `seed/run-records/20261204-115700-fac-implement-9704.jsonl` 在第二個與第三個動作之間插一筆帶 `t` 的中途 `result`
  - `src/server/runs/seed-run-log.test.ts` 守這兩份的中途 `result`
  - 改 `contract.json` 的 `preview.scenarios`：加一條「執行紀錄：中途停下來說話」，`how` 與 `from` 照 `design.md` 第 6 節
  - 可觀察完成狀態：測試讀初始資料，#9701 的 `said` 有 2 筆且 `summary` 有字，#9704 的 `said` 有 1 筆、`outcome` 是 `null`、最後一個動作仍是進行中；`preview.scenarios` 有這一條
  - 驗證站證據：情境「執行紀錄：中途停下來說話」，#9704 實作站那一步沒有「工人最後說」，#9701 照舊有
  - _Requirements: 2.1, 2.2_
  - _Boundary: 紀錄資料與預覽情境_
  - _偏離原計畫：設計的檔案清單沒有 `scripts/seed-verify.mjs`。它把有成功 `result`、沒有失敗動作的輪算成「成功的一輪」，跑著的 #9704 插了中途 `result` 之後也被算進去，守這一種的測試就紅了。改成跑著的輪（`docker.json` 的 `alive` 是 `running`）不算，測試不改。_
  - _偏離原計畫：設計的判斷表假設 `alive` 認得到這一輪自己的容器，實際上同一站後面那一輪跑著時，做完的那一輪會認到它，「工人最後說」與成功／失敗就不見了（PR #2910 退回）。改成同一站後面已經有新的一輪時，record 路由不問 Docker、直接當 `gone`；改的 `src/server/routes/run-record.ts` 不在設計的檔案清單裡。_

- [ ] 2. 動作清單的畫面
- [ ] 2.1 「工人說」那一列
  - 新增 `src/web/task/run/SaidRow.tsx` 與 `SaidRow.module.css`，畫面照 `ui/said.html`
  - `RunCalls.tsx` 照 `after_calls` 把 `said` 插進動作列
  - 文字先過 `splitFeedback`，剩下是空的就不列
  - 一列放開始時間、「工人說」、第一行；點開用現有的 `Text` 排 Markdown
  - 手機用同一個元件
  - 可觀察完成狀態：`RunCalls.test.tsx` 裡，「工人說」那一列出現在 `after_calls` 指的位置，沒有花多久與費用；點開看得到全文、看不到「工廠回饋」；去掉那一節後是空的不列；`at_ms` 是 `null` 時時間留空、位置不變；跑著變結束後，最近一次從清單消失並出現在「工人最後說」
  - 驗證站證據：情境「執行紀錄：中途停下來說話」，電腦與手機寬度各看 #9701 與 #9704，展開動作後點開一列「工人說」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 4.1_
  - _Boundary: 動作清單的畫面_
- [ ] 2.2 篩選、縮起與每一站
  - `CallFilter.tsx` 多一個「工人說」帶數量，排在失敗之後、各種動詞之前
  - 篩選門檻與「全部」的數量算兩種列的合計；總覽的「N 個動作」照舊只算動作
  - 說的話預設跟動作一起收起；縮著時留的那一列照舊只留動作
  - 只有說的話而沒有動作時照樣列出
  - `Triage.tsx` 只有說的話時，分辨站失敗那一段照樣畫
  - `SpecSteps.tsx` 與 `StationRunningLog.tsx` 的 `data-log-state` 把說的話算進去
  - 可觀察完成狀態：`RunCalls.test.tsx` 裡，合計 12 列以內沒有篩選、超過 12 列有；選「工人說」只剩那幾列，選失敗或動詞時沒有那幾列；沒有說的話時沒有「工人說」這一項；只有說的話時清單照樣列出
  - 驗證站證據：同一個情境，#9701 的篩選有「工人說 2」，選它只剩兩列
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.2_
  - _Boundary: 動作清單的畫面_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
