# 技術設計 — decide-answer

來源任務：#1435。需求見 `requirements.md`，畫面見 `ui/decide-answer.html`。承接 `specs/decide-tabs/`。

## 1. Overview

待裁決的「決定」分頁多一塊：題目、單選選項、回答輸入框。送出走伺服器新的一條回答路徑：先留言，再把 `fac-needs-decision` 換成來源那一站的接手標籤。

- 題目與選項都是前端從已載入的 `Task` 算出來的純函式，不新增請求。
- 「停下來那一則留言」要分得出誰寫的，所以 `Comment` 多一格 `from_account`。
- 回哪一站由伺服器用 `line.previous_state` 決定，請求不帶標籤。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 抽題目、認選項、畫單選與輸入框 | 叫 AI 整理題目 |
| `/api/tasks/:number/answer` 接受待裁決 | 放寬待補充的規則 |
| 「送回分辨」與「不做」不動 | 手機版、待補充的回答框 |
| 認表格與條列兩種現有寫法 | 腳手架 #262 的固定格式 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 碰到哪些驗收條件 |
|---|---|---|---|
| 1 | 伺服器回答路徑 | `Comment.from_account`；`answer` 路徑接受待裁決並自己決定換哪個標籤 | R4 全部，R3.1、R3.2、R3.8 |
| 2 | 題目與選項解析 | 新增純函式：取停下來那則留言、抽「要廠主決定」段、認選項與推薦 | R1.1 至 R1.5、R2.2、R2.3 |
| 3 | 初始資料 | `scripts/seed-verify.mjs` 的待裁決任務帶一則含「要廠主決定」與選項表格的留言 | 讓驗證站錄得到 R1、R2 |
| 4 | 決定分頁畫面 | `Decide` 畫題目、收起的執行紀錄、單選、補充、送出與標籤說明；兩顆舊按鈕留著 | R1.2 至 R1.7、R2.1、R2.4 至 R2.8、R3.3 至 R3.9、R5 全部 |

依賴：4 讀 1、2、3。1、2、3 互不依賴。4 讀 `Comment.from_account`（1 新增），所以等 1；呼叫 2 的函式，所以等 2；要錄的資料由 3 放，所以等 3。

## 4. Architecture

```mermaid
flowchart LR
  T[已載入的 Task] --> P[parseDecision]
  P --> D[Decide 畫面]
  D --> A[POST answer]
  A --> S[伺服器重讀任務]
  S --> C[留言]
  C --> L[換標籤]
```

| 部分 | 說明 |
|---|---|
| `parseDecision` | 純函式。輸入 `Task`，輸出題目、其他部分、選項、推薦、是不是待開工 |
| `Decide` | 讀 `parseDecision`，管選了哪個、補充文字、送出 |
| `answer` 路徑 | 依現在的狀態標籤分兩條：待補充照舊，待裁決走新規則 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/model.ts` | `Comment` 加 `from_account?: boolean` |
| `src/server/line/comments.ts` | `attributeComments` 填 `from_account`（`c.actor === account`） |
| `src/server/routes/actions.ts` | `answer` 路徑接受待裁決，新增 `decisionTarget(task)` |
| `src/shared/decision-target.ts` | 新增。`decisionTarget(previous_state)`，伺服器與前端共用 |
| `src/web/actions/decision.ts` | 新增。`parseDecision` |
| `src/web/actions/Triage.tsx` | `Decide` 改畫新內容 |
| `scripts/seed-verify.mjs` | 待裁決任務加一則派工留言（Boundary 3） |
| `src/web/actions/decision.test.ts` | 新增 |
| `src/web/actions/actions.test.tsx` | 加待裁決的回答測試 |
| `src/server/routes/actions.test.ts` | 加伺服器測試 |

## 6. Components & Interfaces

### 6.1 伺服器回答路徑（Full Block）

`answer` 的請求不變：`{ body, seen }`。

- 重讀任務，`seen` 與現在的狀態標籤不同就回 `STALE`（R3.8）。
- 現在的狀態標籤剛好是 `["fac-needs-info"]`：照舊換 `fac-triage`。
- 剛好是 `["fac-needs-decision"]`：內文第一行去空白後以「先放著」開頭就拒絕（R4.5）；否則先留言，成功才換標籤，加的標籤由 `decisionTarget` 定。
- 其他組合一律拒絕（R4.4）。
- `decisionTarget(task)`：`line.previous_state` 是 `fac-ready` 回 `fac-ready`；是 `fac-needs-spec` 回 `fac-needs-spec`；其他與 `null` 回 `fac-triage`（R4.1、R4.2、R4.3）。
- 一次只作用在路徑上那一筆（R3.2）。

### 6.2 `parseDecision`（Full Block）

輸入 `Task`，回傳：

| 欄位 | 來源 | 說明 |
|---|---|---|
| `parked` | `task.body` 第一行 | 去前後空白後以「先放著」開頭為 true。為 true 時畫面不顯示題目區與輸入框 |
| `source` | `task.line.stations` 所有 `comments` | 停下來那則：`from_account` 為 true 的最後一則；沒有就最後一則；都沒有是 `null` |
| `question` | `source.body` | 找最後一個標題行含「要廠主決定」，取下一行起到下一個同級或更高的標題、或結尾。找不到是 `null` |
| `rest` | `source.body` | 其餘部分，收起來用 |
| `options` | `question` | 認得表格（第一欄是字母或數字代號，跳過表頭與分隔線）與條列（每行以「A.」「A)」「A：」「1.」等代號開頭）。回 `{ id, text, effect }[]`，認不出是空陣列 |
| `recommended` | `question` | 含「推薦」且帶代號的句子裡的代號，要在 `options` 裡才算 |

全部當純文字畫，用既有的 `Text` 元件，不用 `dangerouslySetInnerHTML`（R1.6）。

### 6.3 `Decide` 畫面（Full Block 的欄位來源）

| 畫的東西 | 從哪來 |
|---|---|
| 題目 | `parseDecision(task).question` |
| 執行紀錄（收起） | `parseDecision(task).rest` |
| 找不到題目 | `source` 是 `null`；`parked` 時不顯示 |
| 選項、代號、字、選了會怎樣 | `options[]` |
| 「工人推薦」小標 | `recommended` |
| 會換成哪個標籤 | `task.line.previous_state`，用跟伺服器同一份對照 `decisionTarget` 的規則，放在 `src/shared/` 兩邊共用，不另寫第二份 |
| 補充說明、選了哪個 | 元件自己的 state，補充用 `useDraft` |
| 兩顆舊按鈕 | `DECISION_OPTIONS`，行為不動 |

所以 `decisionTarget` 的規則放 `src/shared/decision-target.ts`，伺服器與前端 import 同一份。Boundary 1 新增它，Boundary 3 讀它。

留言本文：選項時第一行「選 <代號>：<選項的字>」，有補充就空一行接補充；選「自己寫」只寫補充，補充空白不能送；認不出選項只寫輸入框的字。空白不送（R3.3 至 R3.6）。送出沿用 `useSend`，失敗顯示原因（R3.7）。

## 7. Data Models

只有 `Comment.from_account?: boolean`。舊資料沒有這格時當 false。

## 8. System Flows

送出：畫面 POST `answer` → 伺服器重讀任務並比對 `seen` → 留言 → 換標籤 → 回結果。

| 成本 | 次數 | 一次多少事 |
|---|---|---|
| `parseDecision` | 畫面渲染時，用 `useMemo` 依 `task` 算一次 | 掃已載入的留言，不讀網路 |
| 新請求 | 0 | 題目讀已載入的留言（R5.4） |
| `answer` | 廠主按一次送出一次 | 重讀一筆任務、一次留言、一次換標籤 |

## 9. Testing Strategy

- `decision.test.ts`：表格、條列、兩個「要廠主決定」取最後一個、找不到、無留言、待開工、推薦只標一個、認不出選項。
- 伺服器：待裁決換標籤依 `previous_state` 三種；請求帶別的標籤不影響；`seen` 過期；待補充照舊；留言失敗不換標籤；待開工被拒；同時帶兩個狀態標籤被拒。
- 畫面：沒有預選、沒選送出鈕不能按、自己寫補充空白不能按、留言本文三種形狀、題目含 `<script>` 字樣只當文字。
- 請求預算：渲染決定分頁不新增請求（0 次）。
- 驗證站證據：決定分頁看得到題目與單選、兩顆舊按鈕還在。

## 10. Integration & Migration Notes

先 1、2、3，再 4。`from_account` 缺值時 `parseDecision` 退回最後一則留言，所以舊快取不會壞。

## 11. Open Questions / Risks

- 工人選項的寫法變化多，認不出就退回原文與輸入框，不會送錯。
- `previous_state` 是 `fac-in-pr` 之類時照規格回 `fac-triage`；猜錯了廠主可在 GitHub 改標籤。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1436 | 不是，只是改同一個檔案。它加 `EvidenceIndexResponse`，這一筆只在 `Comment` 加 `from_account` | 不用等 |

（Traceability 與第 6 節裡的「畫面」塊，現在是 Boundary 4。）

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.3、R1.4、R1.5 | 6.2 `parseDecision`，6.3 |
| R1.2、R1.6、R1.7 | 6.3 |
| R2.1、R2.4、R2.5、R2.7、R2.8 | 6.3 |
| R2.2、R2.3 | 6.2 |
| R2.6 | 6.2、6.3 |
| R3.1、R3.2、R3.8 | 6.1 |
| R3.3 至 R3.7、R3.9 | 6.3 |
| R4.1 至 R4.4 | 6.1、`decisionTarget` |
| R4.5 | 6.1、6.2 |
| R5.1 至 R5.4 | 6.3、第 8 節 |
