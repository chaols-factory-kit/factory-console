# 技術設計 — ask-once-in-article

## 1. Overview

現在等回答時，同一份提問畫三次：`Text` 印全文、`ChoiceQuestions` 再畫一次單選題、分辨站「結果」把最後一則留言（常常就是提問）又印一次。

這一筆做三件事：

1. 提問只畫一次：把文章裡的選項表或選項清單那一段，原地換成可以點的單選題，其他字不動。
2. 點「自己寫」就在那一題下面打開輸入框。
3. 分辨站的留言分成「提問」與「路線說明」。「結果」放最新路線說明；「問過的問題」放以前的提問；舊路線說明收成「以前的結果」。

只改顯示與送出的組字。不改 server，不改 API，不改工人寫提問的格式。畫面照 `docs/design/article-annotate/article.html` 第一節，不重畫。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 待補充、待裁決、電腦、手機都用同一套顯示 | 選字與標註（#2198） |
| 單選題換在文章裡原本的位置 | 證據標註（#2199） |
| 路線說明與提問分開放 | 改工人寫提問的格式（`fac-*` 是共用層） |
| 一題與好幾題的送出格式不變 | 新增 API 或改 server |

## 3. Boundary Commitments

| 塊 | 內容 | 能獨立完成的原因 |
|---|---|---|
| 1. 提問分類與文章切片 | `decision.ts` 加兩個純函式：分類留言、把提問切成文字段與選項段 | 純函式加測試，沒有人用它，CI 照綠 |
| 2. 文章內單選與自己寫 | 新元件 `ArticleQuestion`；`ChoiceQuestions.tsx` 的送出組字加「自己寫」的字；拿掉「工人推薦」標記 | 元件加測試，還沒接上畫面 |
| 3. 接上電腦與手機的回答畫面 | `actions/Triage.tsx` 的 `Answer`、`DecideAnswer`，`mobile/MobileAnswer.tsx` 改用 `ArticleQuestion` | 等 1、2。接上之後畫面一次到位 |
| 4. 分辨站結果頁 | `task/stations/Triage.tsx` 用分類結果分「結果」「問過的問題」「以前的結果」；`triageQuestion` 改取最新提問 | 等 1。跟 2、3 並行 |

順序：1 → (2、4 並行) → 3。

## 4. Architecture

全在前端的純顯示邏輯。資料還是 `task.line.stations[分辨].comments`，送出還是 `POST /api/tasks/:n/answer`。

```mermaid
flowchart LR
  C[留言 body] --> K[分類]
  K -->|提問| S[切成文字段與選項段]
  K -->|路線說明| R[結果頁]
  S --> A[ArticleQuestion]
  A --> B[組出送出的字]
```

| 步驟 | 說明 |
|---|---|
| 分類 | 有選項、或有「要廠主決定」標題：提問。有一行以「路線：」開頭：路線說明。其餘認不出：提問 |
| 切片 | 文字段交給既有的 `Text` 畫，選項段換成單選題 |
| 組字 | 沿用 `questionsBody` 與 `decisionBody` 的格式 |

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/actions/decision.ts` | 加 `classifyComment`、`articleSegments`。`Question` 多一個欄位記選項在文章的哪幾行 |
| `src/web/actions/decision.test.ts` | 分類與切片的測試 |
| `src/web/actions/ArticleQuestion.tsx` | 新增。畫文章加內嵌單選、自己寫的輸入框 |
| `src/web/actions/ArticleQuestion.test.tsx` | 新增 |
| `src/web/actions/ChoiceQuestions.tsx` | `Picks` 旁多 `Owns`；`questionsBody` 帶自己寫的字；拿掉 `Badge` 與 `ChoiceQuestions` 元件本體（沒人用就刪） |
| `src/web/actions/ChoiceQuestions.test.tsx` | 跟著改 |
| `src/web/actions/Triage.tsx` | `Answer`、`DecideAnswer` 改用 `ArticleQuestion`；`triageQuestion` 取最新提問 |
| `src/web/mobile/MobileAnswer.tsx` | `lastQuestion` 改取最新提問；內文與單選改用 `ArticleQuestion` |
| `src/web/task/stations/Triage.tsx` | 結果頁分三塊 |
| `src/web/task/stations.test.tsx` | 結果頁測試 |
| `src/web/mobile/mobile.css` | `.choice-question` 的樣式改成內嵌用的 |

## 6. Components & Interfaces

### 6.1 分類與切片 — Full Block

```ts
type CommentKind = "question" | "route";
function classifyComment(body: string): CommentKind;

type Segment =
  | { kind: "text"; markdown: string }
  | { kind: "options"; question: number };
function articleSegments(markdown: string, questions: Question[]): Segment[];
```

| 規則 | 說明 |
|---|---|
| `classifyComment` | `parseQuestions` 任何一題有選項，或 `splitQuestion` 找得到「要廠主決定」標題：`question`。否則有一行以「路線：」開頭：`route`。其餘 `question` |
| 為什麼認不出算提問 | 漏判成提問只是多顯示一次；漏判成路線說明會讓提問被收起來，廠主看不到要回答什麼 |
| `Question` 多欄位 | `optionLines: [start, end)`，相對於整份留言的行號，是這一題選項那一段連續行：表格含表頭與分隔列，或連續的清單項。沒有選項就是 `null` |
| `articleSegments` | 依 `optionLines` 把整份留言切開。選項段前後的字原樣放進 `text`。沒有選項的題不切，整份只有一個 `text` |
| 邊界 | 一題裡選項不連續（中間夾說明）：只換第一段連續的，後面的選項行照原樣當文字畫。空字串回空陣列 |
| 待裁決 | 照 `MobileAnswer` 現在的做法，整份提問當一題。`parseDecision` 的題目文字交給 `parseQuestions` 切 |

### 6.2 `ArticleQuestion` — Full Block

```ts
function ArticleQuestion(props: {
  markdown: string;
  questions: Question[];
  picks: Picks;
  owns: Owns;
  onPicks: (next: Picks) => void;
  onOwns: (next: Owns) => void;
}): ReactNode;
```

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 文字段 | `articleSegments` 的 `text`，用既有的 `Text` 畫 |
| 每個選項的代號、做法、選了會怎樣 | 既有的 `DecisionOption`（`id`、`text`、`effect`） |
| 已選的那一個 | 既有的 `Picks`（題序 → 代號或 `OWN`） |
| 自己寫的字 | 新的 `Owns`（題序 → 字），由呼叫端持有 |
| 題目標題 | 既有的 `Question.title`，已經在文章的文字段裡，不另外畫 |

| 行為 | 說明 |
|---|---|
| 選項 | 每個選項一個單選，文字是「代號：做法」，有「選了會怎樣」放在下面。**不放「工人推薦」** |
| 自己寫 | 每題最後一個單選。選了，下面畫輸入框並 `focus()`；改選別的，輸入框不畫，`Owns` 裡的字留著；再選回來字還在 |
| 狀態放哪 | `Picks`、`Owns` 都在呼叫端。元件卸掉輸入框不丟字 |
| 認不出選項 | 沒有選項段：呼叫端不畫這個元件的選項，只用 `Text` 畫全文，輸入框是「回答」 |

### 6.3 送出的字 — Full Block

```ts
function questionsBody(questions: Question[], picks: Picks, owns: Owns, extra: string): string;
```

| 情況 | 結果 |
|---|---|
| 好幾題，選項 | `第 N 題：選 X：做法` |
| 好幾題，自己寫 | `第 N 題：自己寫`，換行接那一題的字 |
| 一題，選項 | `選 X：做法` |
| 一題，自己寫 | 直接是那一題的字 |
| 最後 | 空一行，接補充說明 |
| 回空字串 | 有選項的題少選一題；或選了自己寫而字是空的 |

待裁決走 `decisionBody`，格式不動。自己寫的字取代 `extra` 的位置：選了自己寫而字是空的就回空字串。

### 6.4 「補充說明」與「回答」 — Summary Only

有選項時輸入框的 label 與 aria-label 改成淡字 placeholder「補充說明」，不放標題。沒有選項時是「回答」，不放「補充說明」的淡字。拿掉「（可以不填）」的贅詞。

### 6.5 結果頁 — Full Block

分辨站留言先濾掉 `impersonated`（現有行為），再分類。

| 區塊 | 放什麼 | 沒有時 |
|---|---|---|
| 最上面（waiting） | `TriageActions part="answer"`：最新提問加單選加送出 | 找不到提問 |
| 結果 | 最新一則 `route` | 「還沒有結果」 |
| 問過的問題 | 所有 `question`，waiting 時排除最新那一則，新的在前 | 不顯示 |
| 以前的結果 | 最新以外的 `route`，新的在前，收合 | 不顯示 |

| 欄位 | 從哪來 |
|---|---|
| 留言字 | 既有的 `Comment.body` |
| 分類 | 新的 `classifyComment` |
| 類型 | 既有的 `kindName(task.kind_labels)` |
| 是否 waiting | 既有的 `waiting` prop |

`triageQuestion`（桌面）與 `lastQuestion`（手機）都改成取最新一則分類為 `question` 的留言，找不到回 `null`。

## 7. Data Models

沒有新資料。新增的型別只活在前端：`Owns = Record<number, string>`、`Segment`、`CommentKind`。`Question` 多一個 `optionLines`。

## 8. System Flows

1. 任務頁拿到 task，留言分類。
2. 待補充：最新提問切片，單選換進文章，廠主點選項、或點自己寫打字。
3. 送出：`questionsBody` 組字，`POST /api/tasks/:n/answer`，路徑與 payload 跟現在一樣。

| | 多久一次 | 一次做多少 |
|---|---|---|
| 分類與切片 | task 資料更新時（輪詢到新資料），不是每秒 | 對一則留言掃每一行，用 `useMemo` 依留言字串快取 |
| 結果頁分類 | 同上 | 掃分辨站的每一則留言一次 |

沒有新增計時器、輪詢與路由，所以不排請求預算測試。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `decision.test.ts` | 分類：有選項、有「要廠主決定」、有「路線：」、認不出；切片：表格、清單、多題、選項前後的字不動、選項不連續、空字串 |
| `ArticleQuestion.test.tsx` | 提問字只出現一次；單選換在原位；選自己寫輸入框出現且有 focus；改選別的收起、字還在；沒有「工人推薦」 |
| `ChoiceQuestions.test.tsx` | 送出組字五種情況 |
| `stations.test.tsx` | 結果放路線說明；提問不在結果；問過的問題不含 waiting 那一則；空的不顯示；以前的結果收合 |
| `actions.test.tsx`、`MobileAnswer` 測試 | 待補充、待裁決、手機提問字只出現一次 |
| 驗證站證據 | #2166 同樣形狀的資料，電腦與手機各一份，錄到點自己寫打開輸入框 |

## 10. Integration & Migration Notes

只有前端。照 1 → 2、4 → 3 合併。塊 3 合併前畫面不變，合併後一次換完，不會有半換的狀態。不需要 migration，不需要新合約情境（預覽的種子資料已有待補充與待裁決的任務）。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 分類猜錯 | 路線說明沒有固定標記，只能認「路線：」那一行。工人換了寫法會被當成提問，多顯示一次，不會藏起來。照 requirements 的建議走 |
| 選項切片位置 | 工人的提問格式不固定。認不出就退回「全文加輸入框」，不會壞 |
| 待裁決的選項標題 | `### 選項 N` 在待裁決是每個選項，在待補充是每一題。待裁決照現在的做法整份當一題，不用題目標題切 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176（`specs/mobile-diff-gate/`） | 不是，只是改同一個檔案 `src/web/mobile/mobile.css`。對方加讀 diff 的樣式，這一筆改 `.choice-question` 的樣式 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 只顯示一份提問 | 6.2、6.5（`Answer` 不再印全文加單選兩份） |
| 1.2 選項換在原位 | 6.1 `articleSegments`、6.2 |
| 1.3 認不出選項，全文加輸入框 | 6.2 認不出選項、6.4 |
| 1.4 好幾題各自換位置 | 6.1 `optionLines`、6.2 |
| 2.1 不顯示「工人推薦」 | 6.2 |
| 2.2 淡字「補充說明」 | 6.4 |
| 2.3 沒選項不顯示淡字 | 6.4 |
| 3.1 自己寫打開輸入框，游標在裡面 | 6.2 |
| 3.2 自己寫沒字不能送 | 6.3 回空字串 |
| 3.3 改選別的收起，不送字 | 6.2、6.3 |
| 3.4 送出格式 | 6.3 |
| 3.5 再選回來字還在 | 6.2 `Owns` 在呼叫端 |
| 4.1 分成提問與路線說明 | 6.1 `classifyComment` |
| 4.2 認不出當提問 | 6.1 |
| 4.3 結果放最新路線說明 | 6.5 |
| 4.4 等回答時只在最上面顯示最新提問 | 6.5 |
| 4.5 問過的問題不含等回答那則 | 6.5 |
| 4.6 沒有以前的提問不顯示 | 6.5 |
| 4.7 舊路線說明收合成以前的結果 | 6.5 |
| 4.8 沒有舊路線說明不顯示 | 6.5 |
| 5.1 待補充與待裁決同一套 | 6.1 待裁決一題、6.2 |
| 5.2 手機與電腦同內容順序 | 塊 3（`MobileAnswer` 用同一個元件） |
| 5.3 三欄不動 | 5 檔案清單沒有動版面的檔案 |
