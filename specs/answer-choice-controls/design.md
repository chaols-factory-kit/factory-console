# 設計文件 — answer-choice-controls

## 1. Overview

把分辨站提問留言拆成多題，每題各自帶選項與推薦。手機回答頁與電腦版待補充用同一個多題單選元件。手機待決定清單的待裁決任務連到回答頁，回答頁再多畫待裁決的版本。手機回答頁的內文與提問改用既有的 Markdown 元件。

送出不新增路由，照舊走 `/api/tasks/:number/answer` 與 `/status`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 拆多題、每題獨立代號與推薦 | 新增路由或動作種類 |
| 手機與電腦版待補充共用一個多題單選元件 | 改電腦版待裁決的畫面 |
| 待裁決任務從手機清單連到回答頁 | 手機版整體改版（#2144） |
| 手機回答頁用 `Text` 畫 Markdown | 手機看歷史與關係 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 一、拆題 | 純函式：提問留言拆成多題。既有 `parseDecision` 的單題行為不變 |
| 二、多題單選元件與電腦版待補充 | 共用元件、送出內文組字、電腦版 `Answer` 改用它 |
| 三、手機回答頁 | 多題單選、Markdown、待裁決版本、清單連結 |

順序：一 → 二 → 三。二用到一的型別，三用到二的元件。

## 4. Architecture

```mermaid
flowchart LR
  A[提問留言] --> B[拆題 parseQuestions]
  B --> C[多題單選元件 ChoiceQuestions]
  C --> D[電腦版 Answer]
  C --> E[手機 MobileAnswer]
  E --> F[既有 answer 路由]
  D --> F
```

| 箭頭 | 意思 |
|---|---|
| 拆題 → 元件 | 元件只吃拆好的題目陣列，不碰留言文字 |
| 元件 → 兩個畫面 | 兩邊共用，不各寫一份 |
| 畫面 → 路由 | 照舊，內文由組字函式產出 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/actions/decision.ts` | 新增 `parseQuestions`；`parseOptions`、`findRecommended` 改為共用 |
| `src/web/actions/decision.test.ts` | 補多題測試 |
| `src/web/actions/ChoiceQuestions.tsx` | 新增：多題單選元件與 `questionsBody` 組字 |
| `src/web/actions/ChoiceQuestions.test.tsx` | 新增 |
| `src/web/actions/Triage.tsx` | `Answer` 改用元件；`DecideAnswer` 不動 |
| `src/web/mobile/MobileAnswer.tsx` | 多題單選、`Text`、待裁決版本 |
| `src/web/mobile/MobileAnswer.test.tsx` | 補測試 |
| `src/web/mobile/MobileHome.tsx` | `resolve` 讓待裁決任務連到回答頁 |
| `src/web/mobile/mobile.css` | 手機卡片樣式 |
| `src/web/App.tsx` | 回答頁路由傳入待裁決需要的資料（如有缺） |

## 6. Components & Interfaces

### 6.1 拆題（Full Block）

```
interface Question { title: string; body: string; options: DecisionOption[]; recommended: string | null }
parseQuestions(markdown: string): Question[]
```

| 規則 | 說明 |
|---|---|
| 題目標題 | 以 `### 選項 N：` 或 `### 題 N` 這類同層標題切題；標題文字進 `title` |
| 沒有切出題目標題 | 整則當一題；有「要廠主決定」標題就取它底下的內容，與 `parseDecision` 一致 |
| 選項 | 每題內呼叫既有 `parseOptions`，代號只在這一題內有意義 |
| 推薦 | 每題內呼叫既有 `findRecommended` |
| 認不出選項 | `options` 為空，畫面只畫輸入框 |
| 空字串 | 回空陣列 |

### 6.2 多題單選元件（Full Block）

`ChoiceQuestions({ questions, value, onChange })`

| 欄位 | 從哪來 |
|---|---|
| 題目標題 | `Question.title`，新增 |
| 選項代號、文字、效果 | `DecisionOption`，既有 |
| 推薦標記 | `Question.recommended`，新增 |
| 每題已選 | 呼叫端持有，`value: Record<number, string>`（題序 → 代號或 `__own`） |
| 補充說明 | 呼叫端持有的一個輸入框 |

`questionsBody(questions, value, extra): string`：

| 情況 | 回傳 |
|---|---|
| 有選項的題，有一題沒選 | 空字串（呼叫端據此不開放送出） |
| 全選了 | 每題一行「第 N 題：選 A：<文字>」；選「自己寫」的題寫「第 N 題：自己寫」；有補充說明接在空一行之後 |
| 全部題都沒有選項 | 只回補充說明 |
| 只有一題有選項 | 內文沿用既有 `decisionBody` 的形狀「選 A：<文字>」，不加「第 1 題」 |

沒有選項的題不佔一行。

### 6.3 電腦版待補充（Summary Only）

`Answer` 以 `parseQuestions` 拆提問。拆出任何有選項的題就畫元件；否則保留現有輸入框。草稿沿用 `useDraft("triage-answer")` 存補充說明。

### 6.4 手機回答頁（Full Block）

| 欄位 | 從哪來 |
|---|---|
| 任務內文 | `Task.body`，改用 `Text` 畫 |
| 提問 | `lastQuestion(task)`，既有，改用 `Text` 畫 |
| 題目與選項 | `parseQuestions(question.body)`，新增 |
| 待裁決的題目 | `parseDecision(task)`，既有 |
| 先放著 | `parseDecision(task).parked`，既有 |
| 改判狀態選項 | `RETRIAGE_LABELS`，既有 |

| 狀態 | 畫什麼 |
|---|---|
| `fac-needs-info` | 多題單選、補充說明、送出回答、改判狀態（既有） |
| `fac-needs-decision`，不是先放著 | `parseDecision` 的單題單選（與電腦版 `DecideAnswer` 同一組字函式 `decisionBody`）、補充說明、送出；另有「送回分辨」（`fac-triage`）與「不做」（`fac-wont-do`） |
| `fac-needs-decision`，先放著 | 不畫回答，寫「先放著」 |
| 其他 | 「這筆現在不在等回答」（既有） |

送出：待補充走 `/answer`；待裁決的「送回分辨」「不做」走 `/status`，`to` 用既有 `DECISION_OPTIONS`。

安全：`Text` 用 react-markdown，不開原始 HTML，滿足 Requirement 5.2。不傳 `spec`，內文不被改字。

### 6.5 待決定清單連結（Summary Only）

`resolve` 在 `gateKindOf` 之後、看等待項目之前，若任務狀態標籤是 `fac-needs-decision`，回 `triage-question` 同形狀的結果，`href` 為 `#/m/answer/<編號>`。`kindText` 對它寫「待裁決」，不寫分辨站的提問。

## 7. Data Models

不新增儲存。`Question` 是只活在記憶體的型別。

## 8. System Flows

1. 手機清單點待裁決卡片 → `#/m/answer/N`。
2. 回答頁讀任務，依標籤選上表的一種畫面。
3. 廠主每題點選，補充說明可空。
4. 送出：`questionsBody` 產內文，POST `/answer`，帶 `seen: task.status_labels`。
5. 成功後顯示既有的成功訊息與回清單連結。

被反覆叫的東西：拆題是畫面算圖時跑一次，用 `useMemo` 以任務為鍵，不輪詢、不讀檔、不打請求。成本是解析一則留言字串，每次任務資料變動才一次。送出一次一個請求。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 拆題：兩題各有 A、B、各自推薦、無選項題、只有「要廠主決定」標題、空字串 | `decision.test.ts` |
| 組字：全選、少選、自己寫、單題形狀、全無選項 | `ChoiceQuestions.test.tsx` |
| 手機回答頁：多題單選、不預先選、少選時送出關著並有提示、送出的內文與路由、無選項只有輸入框 | `MobileAnswer.test.tsx` |
| 手機待裁決：畫題目與兩個動作、先放著不畫回答 | `MobileAnswer.test.tsx` |
| 清單連結：待裁決任務的 `href` | `MobileHome.test.tsx` |
| Markdown：表格畫成 `table`；內文裡的 `<script>` 不進 DOM | `MobileAnswer.test.tsx` |
| 電腦版待補充：有選項畫單選，沒有選項保留輸入框 | `Triage` 既有測試檔補 |

請求預算：本功能沒有輪詢也沒有新的路由，不排請求預算測試。

## 10. Integration & Migration Notes

不用遷移。三塊依序合併，每一塊合併後 CI 都綠：一只加函式；二只加元件並改電腦版 `Answer`；三改手機。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 提問留言的題目標題寫法不統一，切不出來 | 退化成整則一題，仍可用；猜錯只影響拆法 |
| 手機清單的待裁決卡片原本不連出去 | 只改 `resolve` 一處，有測試 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 到 1.5 | 6.1 拆題 |
| 2.1、2.2、2.3、2.5 | 6.2 元件、6.4 手機回答頁 |
| 2.4 | 6.2 `questionsBody`、6.4 送出 |
| 3.1、3.2 | 6.3 電腦版待補充 |
| 4.1 | 6.5 清單連結 |
| 4.2、4.3 | 6.4 待裁決版本 |
| 5.1、5.2 | 6.4 `Text` |

## 跟別的規格重疊

由 `push-spec.sh` 檢查。有印出重疊再補。
