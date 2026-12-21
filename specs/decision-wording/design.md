# 技術設計 — decision-wording

## 1. Overview

控制台讀「要廠主決定」那則留言的地方只有 `src/web/actions/decision.ts`。這一筆讓它同時認得腳手架 #308 的新寫法與舊寫法：

- 建議那一句：加認行首的「建議：」。
- 題目標題：加認「問題 N」。

**與 requirements 的差異（要讓廠主知道）：** requirements 寫「題目標題已經認『選項 N』與『題 N』，不用改」。實際查 code，題目標題的判斷 `QUESTION_HEADING` 是 `(?:選項|題)\s*\d+`，從標題開頭比對，「問題 1」開頭是「問」，**不會符合**。所以新標題不加 code 的話，整則留言會被當成一題，選項按鈕只剩第一段。這一筆因此要多改這一處。範圍沒變（還是「讓控制台認得新寫法」），驗收條件 Requirement 2 第 1 條本來就要求它。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 行首「建議：」認得，優先於「推薦」 | 改腳手架的 skill 與寫法（#308） |
| 「問題 N」標題認得，舊的兩種照舊 | 改畫面上的字 |
| 表格欄位新舊都有測試鎖住 | 讀「路線：」以外的分辨站標題 |
| 舊留言的輸出不變 | 拿掉舊寫法 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 認得新寫法 | `decision.ts` 的建議判斷與題目標題判斷，加上單元測試。一塊，因為兩處改動小、同一支檔案、同一份測試 |

## 4. Architecture

不動架構。`parseDecision`（待裁決）、`parseQuestions`（待補充與手機回答頁）都走同一組內部函式，所以三處一起生效，不用分別改。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/actions/decision.ts` | `findRecommended` 先找行首「建議：」；`QUESTION_HEADING` 加「問題」 |
| `src/web/actions/decision.test.ts` | 新增新寫法與舊寫法並存的測試 |

## 6. Components & Interfaces

### 6.1 findRecommended（Full Block，因為有多條判準互相牽動）

介面不變：`findRecommended(question: string, options: DecisionOption[]): string | null`。

| 步驟 | 規則 |
|---|---|
| 1 | 沒有選項回 `null`（原本就是） |
| 2 | 逐行（略過表格列）找「行首建議」：去掉開頭空白、清單符號（`-`、`*`、`>`）、粗體記號之後，以「建議」加冒號（全形或半形）開頭 |
| 3 | 找到行首建議：取冒號後第一個獨立代號（與原本相同的比對）。它在這一題的選項裡就回它；**不在就回 `null`，不退回去找「推薦」** |
| 4 | 沒有行首建議：照原本的「推薦」規則，一個字不改 |

| 對到的驗收條件 | 做法 |
|---|---|
| R1.1 | 步驟 2、3 |
| R1.2、R3.1 | 步驟 4 沒動 |
| R1.3 | 步驟 2 只看行首，句中的「建議」不符合 |
| R1.4 | 步驟 3 先於步驟 4 |
| R1.5 | 步驟 3 的 `null` |

### 6.2 題目標題（Summary Only）

`QUESTION_HEADING` 的前綴由「選項｜題」改成「選項｜問題｜題」。其他規則（只取第一個題目標題那一層）不動。「選項 N：<問題>」與「問題 N：<問題>」可以在同一則留言混用，每一題各自拆（R3.2）。

### 6.3 選項表格（Summary Only）

不改 code。`parseOptions` 只看第一格是不是單一代號，「選項｜做法｜影響」的表頭第一格是「選項」，不符合所以略過；「影響」在第三格，被收成 `effect`。測試鎖住。

### 6.4 畫面（Summary Only）

不改。電腦版待補充、電腦版待裁決、手機回答頁都吃上面兩個函式的輸出。畫面沒有欄位要新增。

## 7. Data Models

不變。`Question`、`DecisionOption`、`ParsedDecision` 照舊。

## 8. System Flows

留言文字 → `parseQuestions` 或 `parseDecision` → 題目、選項、建議 → 畫面。

這一塊是純函式，只在畫面渲染留言時被叫。多久一次：留言變了才重算。一次做多少事：掃一則留言的每一行，多一個行首比對，成本與原本同一個量級。沒有新增輪詢、計時器或路由，不排請求預算測試。

## 9. Testing Strategy

單元測試放 `src/web/actions/decision.test.ts`：

| 測什麼 | 對到 |
|---|---|
| 行首「建議：B」標出 B | R1.1 |
| 舊的「推薦：B」維持原結果 | R1.2、R3.1 |
| 句中的「建議」不當標記 | R1.3 |
| 同題兩種都有取「建議：」 | R1.4 |
| 「建議：」後接不在選項裡的代號，回 `null`，就算同題有「推薦」 | R1.5 |
| 「問題 N」標題拆成多題 | R2.1 |
| 「選項 N」標題拆題不變 | R2.2 |
| 新表頭「選項｜做法｜影響」拆出選項與影響 | R2.3 |
| 舊表頭照舊 | R2.4 |
| 三處（`parseDecision`、`parseQuestions`、手機頁用的 `decisionQuestions`）新寫法都有選項 | R2.5 |
| 一則留言新舊標題混用 | R3.2 |

既有的測試不改，它們就是 R3.1 的鎖。

## 10. Integration & Migration Notes

只改這一支。合併後腳手架 #308 才能升級進來。沒有資料遷移。

## 11. Open Questions / Risks

- requirements 對題目標題的描述與 code 不符（見第 1 節）。已照 code 實況設計，不改範圍。
- 新版建議若寫在句中（例如「我的建議是 B」）不會被認得。已照 requirements 的建議走，只認行首。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 ～ R1.5 | 6.1 |
| R2.1、R2.2 | 6.2 |
| R2.3、R2.4 | 6.3 |
| R2.5 | 6.4 |
| R3.1 | 6.1 步驟 4、第 9 節既有測試 |
| R3.2 | 6.2 |
