# 實作任務 — decision-wording

- [ ] 1. 認得新寫法
- [ ] 1.1 建議那一句加認行首「建議：」，題目標題加認「問題 N」
  - 改 `src/web/actions/decision.ts` 的 `findRecommended`：先找行首「建議：」，找到就只看它，找不到才走舊的「推薦」規則
  - 改 `QUESTION_HEADING`：前綴加「問題」
  - 可觀察完成狀態：一則留言用「### 問題 1」「### 問題 2」兩題、各有「選項｜做法｜影響」表格與行首「建議：B」，`parseQuestions` 回兩題，每題選項數與表格列數相同、影響欄位進了 `effect`、`recommended` 是 B；同一則留言改回舊寫法，輸出與改動前相同
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 3.1, 3.2_
  - _Boundary: 認得新寫法_
- [ ] 1.2 補測試鎖住新舊寫法
  - 改 `src/web/actions/decision.test.ts`，照 design 第 9 節的表逐項加
  - 可觀察完成狀態：測試涵蓋句中「建議」不算、「建議：」後接不在選項裡的代號回 `null`（同題有「推薦」也一樣）、新舊標題混用、新舊表頭，以及 `parseDecision`、`parseQuestions`、`decisionQuestions` 三處新寫法都有選項；既有測試一個都沒改而全部通過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2_
  - _Boundary: 認得新寫法_

## 跟別的規格重疊

`push-spec.sh` 比對過，沒有重疊的規格。
