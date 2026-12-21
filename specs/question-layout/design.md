# 技術設計 — question-layout

## 1. Overview

改的是 `specs/ask-once-in-article/` 已經上線的回答畫面，只改版面三處：

1. 單選題跟文章的字一樣寬、水平置中。
2. 送出鈕連同「補充說明」連結固定在畫面最下面；提問全文與單選題照文章捲動。
3. 「補充說明」預設收起，只有一個連結，點了才展開；已經有字、或認不出選項時直接顯示。

不改 server，不改 API，不改提問怎麼切，不改送出的字（`questionsBody`、`decisionBody` 原樣）。畫面照 `docs/design/article-annotate/README.md` 第一節，不重畫，`ui/` 不放檔案。

現況：`Answer`、`DecideAnswer`（`src/web/actions/Triage.tsx`）與 `MobileAnswer` 都是「提問、輸入框、送出鈕」疊在同一個容器裡。送出鈕沒有自己的固定層，所以沒有固定在畫面最下面。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 待補充、待裁決、電腦、手機都用同一個底部列元件 | 文章的選字與標註（#2198 負責） |
| 底部列用 `position: sticky`（電腦）或 `fixed`（手機），跟既有的 `.action-dock`、`.spec-bar` 同一套做法 | 動 `ActionDock`、`SpecBar` |
| 單選題寬度與置中跟文章一致 | 改提問怎麼切、送出的字怎麼組 |
| 補充說明預設收起 | 分辨站結果頁「問過的問題」（只讀舊提問，沒有送出鈕） |
| | 任務頁三欄 |

## 3. Boundary Commitments

| 塊 | 內容 | 能獨立完成的原因 |
|---|---|---|
| 1. 單選題寬度置中 | `.choice-question` 的樣式（電腦與手機） | 只改樣式與一條測試，不碰元件 |
| 2. 底部列與補充說明收合 | 新元件 `AnswerBar`；電腦的 `Answer`、`DecideAnswer` 與手機的 `MobileAnswer` 改用它；底部列的樣式 | 新元件加測試，接上去之後三處畫面一次到位 |

順序：1 與 2 並行，不互相等。塊 2 內部先做元件與樣式，再接三處。

## 4. Architecture

```mermaid
flowchart TB
  A[回答容器] --> Q[ArticleQuestion 照文章捲動]
  A --> B[AnswerBar 固定在最下面]
  B --> X[補充說明展開的輸入框]
  B --> R[補充說明連結]
  B --> S[送出鈕與提示]
```

| 名稱 | 說明 |
|---|---|
| 回答容器 | 既有的 `.answer`（待補充）、`.decide-answer`（待裁決）、手機的 `section` |
| `ArticleQuestion` | 不動。選項在文章裡的位置、「自己寫」的輸入框都不動 |
| `AnswerBar` | 新增。放補充說明的輸入框、連結與送出鈕。排在提問後面，同一個回答容器裡 |

sticky 的行為：`AnswerBar` 是回答容器的最後一個孩子，`bottom: 0`。提問最後一行還在畫面下面時它貼在畫面底部；捲到提問最後，它停在容器尾端的原位。這就是 Requirement 2 第 1、2 條，不用寫捲動的程式。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/actions/AnswerBar.tsx` | 新增。底部列元件 |
| `src/web/actions/AnswerBar.test.tsx` | 新增 |
| `src/web/actions/Triage.tsx` | `Answer`、`DecideAnswer` 把 `Textarea` 加 `Button` 加提示換成 `AnswerBar` |
| `src/web/mobile/MobileAnswer.tsx` | `answerBox` 換成 `AnswerBar`；改判狀態與「送回分辨」「不做」留在底部列外面 |
| `src/web/styles.css` | 加 `.answer-bar`（sticky）；`.choice-question` 加寬度與置中 |
| `src/web/mobile/mobile.css` | `.m-shell .answer-bar` 固定在分頁列上方；`.m-main` 底部留白加大；`.m-shell .choice-question` 寬度與置中 |
| `src/web/actions/actions.test.tsx` | 待補充、待裁決的底部列與收合測試 |
| `src/web/mobile/MobileAnswer.test.tsx` | 手機的底部列與收合測試 |

沒有動三欄版面的檔案（Requirement 4 第 4 條）。

## 6. Components & Interfaces

### 6.1 `AnswerBar` — Full Block

```ts
function AnswerBar(props: {
  hasOptions: boolean;            // 認得出選項
  note: string;                   // 補充說明（或沒有選項時的回答）的字
  onNote: (v: string) => void;
  submit: { label: string; disabled: boolean; onClick: () => void };
  hints: ReactNode;               // 「每一題都要選一個」、標註提示、送出狀態
}): ReactNode;
```

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 補充說明的字 | 既有的 `useDraft("triage-answer")`（待補充）、`useDraft("decide-extra")`（待裁決）、`useState`（手機），都由呼叫端持有，元件不自己存 |
| 送出鈕的字與是否停用 | 既有的 `ann.state(sent)`（`label`、`disabled`）加 `pending`、`needChoice`，呼叫端算好傳進來 |
| 提示 | 既有的 `decide-hint` 那幾行與 `SendStatus`，原樣傳進來 |

| 行為 | 說明 |
|---|---|
| `hasOptions` 為真 | 預設只畫一個連結「補充說明」，在送出鈕左邊 |
| 點連結 | 在送出鈕上面畫輸入框，`focus()`，連結消失 |
| 已經有字 | `open` 的初始值是 `note !== ""`；之後 `note` 變成有字也設成 `true`。只往展開走，不往回收 |
| 清空 | 展開後把字清空，維持展開（Requirement 3 第 6 條） |
| 輸入框 | 淡字 placeholder 與 `aria-label` 都是「補充說明」，不放標題。最多 6 行高，再長在框裡捲（Mantine `Textarea` 的 `autosize`、`minRows={2}`、`maxRows={6}`） |
| `hasOptions` 為假 | 輸入框直接畫出來，placeholder 與 `aria-label` 是「回答」，沒有連結（Requirement 3 第 4 條）。這時輸入框也在底部列裡，跟送出鈕一起固定 |
| 狀態放哪 | `open` 在元件裡。展開狀態不存草稿，重新整理後是否展開由「有沒有字」決定 |

邊界：連結與送出鈕在同一列，窄到放不下就換行，送出鈕不被擠出畫面。

### 6.2 送出的字

不動。`questionsBody`、`decisionBody` 的輸入、輸出一個字都不改（Requirement 4 第 3 條）。收起來的輸入框就是空字串，行為跟現在沒填補充說明一樣。

### 6.3 單選題寬度與置中 — Summary Only

`.choice-question` 與文章同一欄寬、同樣水平置中。文章的容器是 `.annotate-root`，單選題放在它裡面的 `node` 區段，所以它的外層寬度已經一樣；實際靠左的是 Mantine 單選群組自己縮成內容寬。做法是讓 `.choice-question` 與它的單選群組撐滿欄寬，選項文字在欄裡換行（`overflow-wrap: anywhere`），不另外設最大寬度，這樣視窗變寬變窄時左右邊緣跟文章同步。

### 6.4 手機的固定列 — Summary Only

`.m-shell .answer-bar` 用 `position: fixed`，`bottom: calc(56px + env(safe-area-inset-bottom))`，跟 `.m-shell .spec-bar` 同一套，所以不被分頁列蓋住。`.m-main` 的 `padding-bottom` 在回答頁加大，提問最後一行不被底部列蓋住。展開的輸入框最多 6 行，列整體 `max-height: 50vh`、`overflow-y: auto`。

## 7. Data Models

沒有新資料、沒有新型別。

## 8. System Flows

1. 待補充或待裁決的任務頁打開，提問照文章捲動，`AnswerBar` 貼在畫面底部。
2. 廠主選選項。要補充就點「補充說明」連結，輸入框在送出鈕上面展開。
3. 送出：路徑與 payload 跟現在一樣，`POST /api/tasks/:n/answer`。

| | 多久一次 | 一次做多少 |
|---|---|---|
| 展開與收合 | 廠主點一次 | 一個 `useState`，重畫底部列 |
| sticky、fixed | 瀏覽器的版面，不是我們的程式 | 沒有 JavaScript 捲動監聽、沒有計時器、沒有輪詢 |

沒有新增計時器、輪詢與路由，所以不排請求預算測試。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `AnswerBar.test.tsx` | 有選項、沒字：只有連結，沒有輸入框；點連結：輸入框出現且有 focus；有字一開始就展開；展開後清空仍展開；沒有選項：輸入框直接顯示、沒有連結；輸入框的 placeholder 是「補充說明」或「回答」 |
| `actions.test.tsx` | 待補充與待裁決：底部列在回答容器的最後、提問與單選題不在底部列裡；送出的字跟改版前一樣 |
| `MobileAnswer.test.tsx` | 同上，手機 |
| CSS 檢查（讀 `styles.css`、`mobile.css`，跟 `gatePanels.test.tsx` 同一種寫法） | `.answer-bar` 有 `position: sticky` 與 `bottom: 0`；`.m-shell .answer-bar` 有 `position: fixed` 且 `bottom` 含 `56px`；`.choice-question` 沒有寫死的最大寬度 |
| 驗證站證據 | 電腦與手機各一份：提問很長時送出鈕貼在畫面底部；捲到最後回到原位；單選題與文章左右對齊；點連結展開。要真瀏覽器才看得到，寫成驗證站的證據項目 |

## 10. Integration & Migration Notes

只有前端。兩塊並行合併，沒有順序。不需要 migration，不需要新合約情境：預覽的種子資料已有待補充與待裁決的任務。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 祖先有 `overflow` | sticky 在祖先有 `overflow: hidden` 或 `auto` 時會失效。`.action-dock` 在同一欄已經能用，預期沒問題，驗證站的證據會看到。失效就是這一塊的缺陷，在實作時處理，不放寬別的規則 |
| 「文章原本是不是置中」 | 沒有找到明確的置中規則，文章與單選題共用 `.annotate-root` 欄寬。若量出來兩邊邊緣仍不一致，以文章的左右邊緣為準去對齊單選題 |
| 兩個「照建議走」的題 | 清空不收回、認不出選項直接顯示，已在 requirements 寫明，猜錯各改 `AnswerBar` 一處 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176（`specs/mobile-diff-gate/`） | 不是，只是改同一個檔案 `src/web/mobile/mobile.css`。對方加讀 diff 的樣式，這一筆加底部列與單選題的樣式 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 同寬、置中 | 6.3 |
| 1.2 視窗變寬變窄同步 | 6.3（不設最大寬度） |
| 1.3 長字換行 | 6.3 |
| 2.1 固定在最下面 | 4、6.1 |
| 2.2 捲到最後回到原位 | 4（sticky 在容器最後） |
| 2.3 提問與單選題不放進固定那塊 | 4、6.1（`AnswerBar` 只放補充、連結、送出鈕） |
| 2.4 跟其他站底部列一樣 | 2、6.1（同一套 sticky 做法） |
| 3.1 預設收起，連結在送出鈕左邊 | 6.1 |
| 3.2 點了展開，游標在裡面 | 6.1 |
| 3.3 已經有字就展開 | 6.1 |
| 3.4 認不出選項直接顯示 | 6.1 |
| 3.5 淡字、不放標題、最多幾行 | 6.1 |
| 3.6 清空維持展開 | 6.1 |
| 4.1 待補充、待裁決、電腦、手機都套用 | 5（三處都換成 `AnswerBar`）、6.4 |
| 4.2 手機不被分頁列蓋住 | 6.4 |
| 4.3 送出的字不變 | 6.2 |
| 4.4 三欄不動 | 5（檔案清單沒有動三欄的檔案） |
