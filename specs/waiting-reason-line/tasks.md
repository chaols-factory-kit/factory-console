# 實作任務 — waiting-reason-line

- [ ] 1. 讀等待檔並算 waiting_note
- [ ] 1.1 讀檔函式與路徑
  - 新增 `src/server/local/dispatch-waiting.ts`：`readDispatchWaiting(path)`、`dispatchWaitingPath({ source, local_path, seedDir })`，讀檔走 `readJsonCached`
  - 檔案不存在、壞掉、形狀不對、欄位型別不對的那一筆，一律略過，整份讀不出來回空，不丟例外
  - 可觀察完成狀態：單元測試涵蓋「不存在、壞 JSON、陣列、`tasks` 缺、某一筆 `code` 不是字串」都回空或略過那一筆，正常檔回以任務編號為鍵的內容；`npm run check:fs-reads` 通過
  - _Requirements: 1.6_
  - _Boundary: 讀等待檔並算 waiting_note_
- [ ] 1.2 `toTask` 填 `waiting_note`
  - `src/shared/model.ts` 加 `WaitingNote` 與 `Task.waiting_note?`
  - `LineContext` 加 `waitingRecords`；`createLineContext`（`main.ts`）接上；`toTask` 照 design 6.1 規則 1–5 填
  - 關掉的任務不填；標籤對不上不填；`reason` 取第一行並截 80 字補「…」；內容只當字串
  - 可觀察完成狀態：`toTask` 單元測試涵蓋標籤對得上有、對不上沒有、任務沒標籤而 `label` 是 `null` 有、`reason` 超過 80 字被截、檔案不存在時沒有欄位；請求預算測試：GitHub 請求次數與沒有這個功能時相同，檔案讀取最多多一次
  - _Requirements: 1.5, 1.6, 2.5, 2.7_
  - _Boundary: 讀等待檔並算 waiting_note_

- [ ] 2. 分法與四處顯示
- [ ] 2.1 `taskHandling` 與 `waitingLine`
  - `src/shared/handling.ts`：照 design 6.2 第一張表加三條改判 owner 的規則，放在 `dispatch_stopped` 之後
  - 新增 `src/shared/waitingLine.ts`：`waitingLine(task, handling)`，照 design 6.2 第二張表，是唯一對表處
  - 可觀察完成狀態：單元測試涵蓋兩張表每一列各一條，加上「合併中」回 `null`、代號不在表回 `null`、沒有 `waiting_note` 照舊；筆數、清單分段、分頁標題數字、通知對同一筆任務都算親自決定
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4, 2.6_
  - _Boundary: 分法與四處顯示_
- [ ] 2.2 四個畫面寫第三行
  - `AutoMark.tsx`：`noteText` 加 `reason`；`HandlingNote` 有 `reason` 就寫它，不再寫「停在<關卡>，等派工」；沒有照舊
  - `MapCard.tsx`：標題那一行下面加 `data-waiting-line` 的一行，有才畫；`styles.css` 小字、淡色、單行截斷、有 `title`
  - 待決定清單、決定頁、手機經 `TaskHandlingNote`，不改自己的檔
  - 可觀察完成狀態：元件測試涵蓋同一筆任務在四處第三行字相同；有第三行時不含「停在」與「等派工」；很長的停手理由單行截斷，「自動」與「合併中」標記仍在；`reason` 含 `<script>` 時只有文字節點
  - 驗證站證據：預覽的產線圖卡片、待決定清單、決定頁、手機各錄到第三行；切到自動、工人失敗、PR 不見了、停手各一筆
  - _Requirements: 1.3, 1.4, 1.7, 2.7_
  - _Boundary: 分法與四處顯示_

- [ ] 3. 預覽資料
- [ ] 3.1 初始資料與檢查
  - 新增 `seed/dispatch-waiting.json`：`slots-full`、`ci-running`、`mergeable-pending`、`merged`、`main-checkout-busy`、`worker-failed`、`pr-missing`、`held` 各一筆；另加理由超過 80 字的 `held`、標籤對不上的、代號不在表的、`human: true` 的、已標「合併中」的各一筆
  - `seed/issues.json` 補對應的任務，已有可用的就沿用；`scripts/seed-verify.mjs` 檢查上列每一種都有
  - 可觀察完成狀態：`npm run seed:verify` 通過，且刪掉任何一種代號的那一筆它會失敗；預覽的任務清單裡每一種各看得到一筆
  - _Requirements: 1.1, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 預覽資料_

- [x] 4. 名詞表
- [x] 4.1 `CONTEXT.md` 補一列
  - 「這個產品」那一節補「第三行」：自動的卡片才有，寫派工還沒接走的理由；要動手的拿掉自動
  - 可觀察完成狀態：`CONTEXT.md` 含「第三行」那一列，而且沒有用 `_避免_` 列出的詞
  - _Requirements: 1.1, 2.1_
  - _Boundary: 名詞表_

## 順序

| 塊 | 等誰 | 為什麼 |
|---|---|---|
| 1 | 無 | 欄位選填，合併後 CI 照綠 |
| 3 | 1 | 用到 1 新增的 `dispatchWaitingPath` 與讀檔函式 |
| 2 | 1、3 | 用到 1 新增的 `waiting_note`；驗證站要錄的資料在 3 |
| 4 | 無 | 獨立 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1430 update-log | 不是，只是改同一個檔案 `src/server/routes/read.ts`。它加 `GET /api/update-log`，這一份加 `LineContext.waitingRecords` 與 `toTask` 的 `waiting_note` | 不用等 |
