# 實作任務 — decide-answer

- [ ] 1. 伺服器回答路徑
- [ ] 1.1 `Comment.from_account` 與 `decisionTarget`
  - `src/shared/model.ts` 的 `Comment` 加 `from_account?: boolean`；`src/server/line/comments.ts` 的 `attributeComments` 填它（`actor === account`）
  - 新增 `src/shared/decision-target.ts`，`decisionTarget(previous_state)`：`fac-ready` 回 `fac-ready`，`fac-needs-spec` 回 `fac-needs-spec`，其他與 `null` 回 `fac-triage`
  - 可觀察完成狀態：測試看得到派工帳號寫的留言 `from_account` 是 true、別人的是 false；`decisionTarget` 對這三種輸入回對的標籤
  - _Requirements: 4.1, 4.2_
  - _Boundary: 伺服器回答路徑_
- [ ] 1.2 `answer` 路徑接受待裁決
  - 狀態標籤剛好是 `fac-needs-decision` 時，先留言，成功才換成 `decisionTarget` 的結果；請求帶的標籤不採用
  - 內文第一行以「先放著」開頭就拒絕；待補充照舊；其他組合拒絕；`seen` 不同回 `STALE`
  - 可觀察完成狀態：伺服器測試涵蓋三種來源換對標籤、請求帶別的標籤不影響、`seen` 過期被拒、待開工被拒、同時兩個狀態標籤被拒、留言失敗不換標籤、待補充行為不變
  - _Requirements: 3.1, 3.2, 3.8, 4.3, 4.4, 4.5_
  - _Boundary: 伺服器回答路徑_

- [ ] 2. 題目與選項解析
- [ ] 2.1 `parseDecision`
  - 新增 `src/web/actions/decision.ts`：`parked`、`source`、`question`、`rest`、`options`、`recommended`，規則照 design 6.2
  - 可觀察完成狀態：`decision.test.ts` 涵蓋表格、條列、兩個「要廠主決定」取最後一個、找不到那一段（回 `question` 為 `null` 而 `source` 有值）、沒有留言（`source` 為 `null`）、待開工、推薦只標一個、認不出選項回空陣列、`from_account` 缺值時退回最後一則
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 2.2, 2.3_
  - _Boundary: 題目與選項解析_

- [x] 3. 初始資料
- [x] 3.1 待裁決任務帶題目留言
  - `scripts/seed-verify.mjs` 的待裁決任務加一則派工帳號寫的留言：有「要廠主決定」段、一張選項表格、一句推薦，另有執行紀錄段
  - 可觀察完成狀態：`scripts/seed-verify.test.mjs` 看得到那筆任務有這則留言，且 `parseDecision` 認得出至少兩個選項與一個推薦
  - _偏離原計畫：完成狀態的「parseDecision 認得出」要等第 2 塊的函式合併才驗得到，這一塊的任務內文也寫不做解析函式。這一塊只驗留言的形狀（要廠主決定段、至少兩列選項表格、一句推薦、執行紀錄段、派工帳號寫的），資料放在 seed 的 #259。_
  - _Requirements: 1.1, 2.1_
  - _Boundary: 初始資料_

- [ ] 4. 決定分頁畫面
- [ ] 4.1 `Decide` 畫題目、單選與送出
  - 照 design 6.3 畫題目、收起的執行紀錄、單選（不預選）、「工人推薦」小標、「自己寫」、補充說明、送出鈕與會換成哪個標籤的說明；認不出選項時顯示原文與輸入框；待開工維持現狀；兩顆舊按鈕留著
  - 送出 POST `/api/tasks/:number/answer`，留言本文照 design 6.3 三種形狀
  - 可觀察完成狀態：元件測試涵蓋沒有預選、沒選送出鈕不能按並寫要選一個、自己寫補充空白不能按、三種留言本文、失敗顯示原因、題目含 `<script>` 字樣只當文字、待開工不顯示題目區與輸入框、渲染不新增請求
  - 驗證站證據：預覽的待裁決任務決定分頁看得到題目與單選，兩顆舊按鈕還在
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.4, 2.5, 2.6, 2.7, 2.8, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 4.5, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 決定分頁畫面_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1436 | 不是，只是改同一個檔案（`src/shared/model.ts`）。它加 `EvidenceIndexResponse`，這一筆加 `Comment.from_account` | 不用等 |
