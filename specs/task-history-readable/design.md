# 設計文件 — task-history-readable

## 1. Overview

完整歷史有兩塊要改。一是收合時的那一句：server 合成歷史時，把程式固定寫的字換成看得懂的話。二是展開的留言：server 改傳 Markdown 原文，畫面用任務頁畫留言的同一個元件 `Text` 畫。畫面不多任何請求，歷史的資料形狀不變。

## 2. Goals / Non-Goals

**做：**
- 標籤事件、派工固定句子、分辨站的路線說明、「其他」的那一輪，換成對照表的句子
- 兩句收尾紀錄平常不列
- 展開的留言照 Markdown 畫，電腦、手機、任務抽屜一樣
- 預覽初始資料加一筆錄得到這些情況的任務

**不做：**
- CI 失敗的 log、推上 commit 的訊息：照原文
- GitHub 上的留言本身、`.factory/dispatch.py`
- 任務頁其他地方寫的「其他」
- 新的 API、新的資料欄位、新的依賴

## 3. Boundary Commitments

| # | Boundary | 做完之後 | 等誰 |
|---|---|---|---|
| B1 | 收合時的句子 | 歷史的每一句看得懂，收尾兩句平常不列 | 無 |
| B2 | 展開的留言 | 展開看到排版過的留言 | B1（改同一個檔案與同一筆初始資料） |

## 4. Architecture

```mermaid
flowchart LR
  G[GitHub 或 seed] --> H[history 路由]
  H --> B[build.ts]
  B --> S[sentence.ts]
  S --> N[names.ts]
  B --> J[HistoryResponse]
  J --> R[HistoryRow]
  R --> T[Text]
  J --> L[HistoryLink 與 Passage]
```

| 圖上的字 | 做什麼 |
|---|---|
| `build.ts` | 照現在合成每一列。句子交給 `sentence.ts` |
| `sentence.ts` | 一則留言變成收合時的一句。純函式 |
| `names.ts` | 標籤與站代號的中文名稱。純函式 |
| `HistoryRow` | 展開時用 `Text` 畫留言 |
| `HistoryLink`、`Passage` | 只用那一句，不用改 |

所有句子在 server 端決定。右欄「最近的歷史」、手機、任務抽屜與「經過」讀同一份 `entries`，所以自然是同一句話。

## 5. File Structure Plan

| 檔案 | Boundary | 做什麼 |
|---|---|---|
| `src/server/history/names.ts` | B1 | 新增。中文名稱與代號替換 |
| `src/server/history/names.test.ts` | B1 | 新增 |
| `src/server/history/sentence.ts` | B1 | 新增。留言變一句 |
| `src/server/history/sentence.test.ts` | B1 | 新增 |
| `src/server/history/build.ts` | B1、B2 | B1 改句子與收尾列。B2 改全文的內容 |
| `src/server/history/build.test.ts` | B1、B2 | 跟著改 |
| `src/server/routes.history.test.ts` | B1 | 舊句子跟著改，加 #9986 |
| `src/server/history/comment.ts` | B2 | 只去掉站名註記，不再轉成一般文字 |
| `src/server/history/comment.test.ts` | B2 | 跟著改 |
| `src/server/history/raw.ts` | B2 | 只改欄位的註解 |
| `src/shared/history.ts` | B2 | 只改 `body` 的註解 |
| `src/web/task/history/HistoryRow.tsx` | B2 | 全文用 `Text` 畫 |
| `src/web/task/history/history.module.css` | B2 | 全文框的樣式 |
| `src/web/task/history/HistoryPage.test.tsx` | B1、B2 | 跟著改 |
| `seed/issues/9986.json` | B1、B2 | 新增。B2 補展開要看的留言 |
| `seed/pulls/9899.json` | B1 | 新增。#9986 已合併的 PR |
| `seed/run-logs/index.json` | B1 | 加 #9986 的一輪「其他」 |
| `.factory/scenarios/3398-history-sentences.json` | B1 | 新增。登記情境 |
| `.factory/scenarios/3398-history-markdown.json` | B2 | 新增。登記情境 |

## 6. Components & Interfaces

### B1 收合時的句子（Full Block）

#### `names.ts`

```ts
export function labelName(label: string): string;
export function replaceCodes(sentence: string): string;
```

`labelName` 照 requirements「中文名稱」那一張表：

| 代號 | 回傳 |
|---|---|
| 狀態標籤 | 表上的名稱，例如「待裁決」「等看證據」 |
| `fac-kind-bug`、`feature`、`copy`、`chore` | 「類型：錯誤修正」「類型：功能」「類型：文字」「類型：雜務」 |
| `fac-sev-normal`、`notice`、`important`、`major` | 「等級：一般」「等級：留意」「等級：重要」「等級：重大」 |
| `fac-gate-engineer`、`pm`、`general`、`autopilot` | 「決定模式：工程師」等 |
| `fac-gate-<格>-<值>` | 「決定模式：需求與畫面，停」。格是需求與畫面、技術設計、拆任務、看風險說明、看證據後合併。值是停、自動、有畫面才停 |
| `fac-gate-reviewed`、`fac-gate-rerun` | 「看過風險說明」「重新派工」 |
| `fac-outer` 開頭、`fac-upgrade` 開頭 | 「外迴圈」「升級腳手架」 |
| 其他 `fac-` 開頭 | 「工廠標籤」 |
| 不是 `fac-` 開頭 | 原字 |

`replaceCodes` 把句子裡的代號換掉，連同包著它的反引號：

| 情況 | 換成 |
|---|---|
| 站代號 `fac-spec`、`fac-implement`、`fac-review`、`fac-verify`、`fac-ship`、`fac-monitor` | 規格站、實作站、審查站、驗證站、上線站、監控站 |
| `fac-intake` | 開任務 |
| `fac-outer-apply`、`fac-improve-*` | 外迴圈 |
| `fac-triage`，前面是「換成」「換回」「貼」「貼上」「撕掉」（可以隔「了」與空白） | 待分辨 |
| `fac-triage`，其他 | 分辨站 |
| 代號後面本來就接「站」 | 不重複「站」 |
| 其他代號 | `labelName` |
| 前面緊接 `/` 或英數字（檔案路徑） | 不換 |

#### `sentence.ts`

```ts
export function leadLine(body: string): string;
export function commentSentence(body: string): string;
```

`leadLine` 回第一個有字的行，拿掉排版記號：

| 拿掉 | 保留 |
|---|---|
| 站名註記、只有 HTML 註解的行、圍籬行、表格分隔行、分隔線 | 圍籬裡面的行照原字 |
| 開頭的 `#`、`>`、清單記號、勾選框 | `#123` 這種後面沒有空白的 |
| `**`、`~~`、成對的單一 `*`、反引號 | 反引號裡的字、`src/**/*.ts` 這種、底線 |
| 連結與圖片的網址 | 連結的字、圖片的替代文字 |
| 表格列的直線 | 各格的字，用空白隔開 |

一行拿掉之後是空的，就看下一行。全部都沒有，回「留言」。

`commentSentence` 依序判，回傳值照現在截到 80 字：

| 順序 | 條件 | 句子 |
|---|---|---|
| 1 | 沒有站名註記或註記是 `fac-triage`，而且那一行是「類型：X。等級（或格）：A × B」，X 認得 | 「分辨好了：<類型>，A × B」 |
| 2 | 程式寫的，「派工：審查站寫好風險說明了（`fac-review-flagged`，…）」 | 「審查寫好了，有標出要看的地方」 |
| 3 | 同上，`fac-review-clean` | 「審查寫好了，沒有要特別看的地方」 |
| 4 | 程式寫的，「派工：驗證站對 … 兩次比對不一致。先重派一次驗證站」 | 「兩次畫面比對不一樣，驗證重跑一次」 |
| 5 | 程式寫的，「派工退回實作」或「autopilot 退回實作」，「PR #N 跟 X 衝突」 | 「跟別的改動衝突，退回實作」 |
| 6 | 程式寫的，其他 | `replaceCodes(leadLine)` |
| 7 | 其他（廠主、工人、Claude） | `leadLine` |

- 「程式寫的」：站名註記是 `dispatch` 或 `approve-spec`；或沒有註記，而那一行用「派工」或「autopilot 退回實作」開頭。
- 類型認得的字：四個 `fac-kind-*`、錯誤修正、功能、新功能、文字、雜務、bug、feature、copy、chore。後面帶全形括號的先拿掉括號。
- 派工改了句子的字，就認不得，落到第 6 條。不會猜錯，只是照原句。

#### `build.ts` 的改動

| 哪裡 | 改成 |
|---|---|
| 留言列、決定列第二筆之後的句子 | `commentSentence` |
| 決定列第一筆 | 自動決定的 `result` 過 `replaceCodes`。其他不動 |
| 「等待：」「派工停手：」的理由 | 過 `replaceCodes` |
| 上線與執行那一輪結果是「其他」 | 「<站>站第 N 輪，沒有回報結果」 |

標籤事件：

| 事件 | 句子 | 平常列不列 |
|---|---|---|
| 貼上 `fac-review-flagged` | 審查標出了要看的地方 | 列 |
| 貼上其他有固定句子或屬於某一站的 | 照現在 | 列 |
| 貼上其他標籤 | 貼上「<名稱>」 | 列 |
| 撕掉非狀態標籤 | 拿掉「<名稱>」 | 列 |
| 撕掉 `fac-evidence`，沒換上別的，PR 已經合併 | 收尾：不用再看證據了 | 不列 |
| 撕掉 `fac-needs-spec`，沒換上別的，之後 60 秒內任務關掉 | 收尾：規格做完了 | 不列 |
| 撕掉其他狀態標籤，沒換上別的 | 不再是「<名稱>」 | 列 |

- 「PR 已經合併」：這一筆沒被關掉（沒合併就關）的 PR 裡，編號最大的那一個已合併，合併時間不晚於撕標籤。
- 兩句收尾各自一列，`cause` 獨一無二，不跟同一秒的別的事併。併了的話勾開關也看不到那一句。
- 「沒換上別的」沿用現在的判法：10 秒內沒有貼上另一個狀態標籤。

全文要不要帶，判法不變：全文跟那一列的句子不一樣才帶。轉換過的句子一定不一樣，所以一定展開得到原文。

#### 畫面欄位

| 畫面上 | 從哪來 |
|---|---|
| 收合的那一句 | `HistoryEntry.text` |
| 要不要列、淡色 | `HistoryEntry.extra` |
| 件數 | 現有的 `entries` 扣掉 `extra` |

#### 初始資料

`#9986` 是一筆已關掉的合成任務，`#9899` 是它已合併的 PR。時間線要有：

- 分辨站的路線說明留言（新的類型寫法）
- 派工的四種固定句子各一則，另一則帶代號的其他句子
- 貼上一個等級標籤、撕掉 `fac-gate-reviewed`
- PR 合併前撕掉一次 `fac-evidence` 而沒換上別的
- PR 合併後撕掉 `fac-evidence`
- 撕掉 `fac-needs-spec`，30 秒後關掉
- 一則派工的被擋次數
- 一輪結果是「其他」的執行

全部是合成的字，不抄真的任務。

### B2 展開的留言（Summary Only）

全文從一般文字改成 Markdown 原文：`comment.ts` 只去掉開頭的站名註記。`HistoryRow` 每一則包一個 `data-history-body` 的區塊，裡面是 `<Text taskLinks>`。

排版、名牌引用、流程圖、任務連結、不畫原始 HTML、擋外部圖片，都是 `Text` 現有的行為。不另寫一套，不開 `rehype-raw`。全文在按得到的那一行外面，點連結不會收起。

樣式要改的：

| 改什麼 | 為什麼 |
|---|---|
| 拿掉全文框的 `white-space: pre-wrap` | Markdown 畫出來的元素之間會多出空行 |
| 全文框 `min-width: 0` | 寬表格與程式碼在自己的框裡捲 |
| 兩則之間加一條線 | 分得出是兩則 |
| 框裡第一個與最後一個元素不留外距 | 框的上下間距一樣 |

#9986 補一則「待釐清問題」留言，裡面有欄位多的表格、廠主引用、流程圖、長的程式碼行、清單、連結、`#9983`、一段 HTML、一張外部圖片。再補一列併了兩則留言的決定。

## 7. Data Models

型別不變。`HistoryPart.body` 的意思從「一般文字」改成「Markdown 原文，已去掉站名註記」。`body` 只有 `HistoryRow` 在用。

## 8. System Flows

展開一列不發請求，全文已經在 `HistoryResponse` 裡。歷史路由被叫的次數與讀的東西不變。多的工作是每一則留言做一次字串處理，跟現在同一個量級。`Text` 只在展開時才畫。

## 9. Testing Strategy

| 測什麼 | 放哪 |
|---|---|
| 中文名稱表每一列、`fac-triage` 兩種意思、路徑不換 | `names.test.ts` |
| 拿掉排版記號、七條判法、別人寫的不轉換 | `sentence.test.ts` |
| 標籤事件的七種、收尾不併列、合併前不寫收尾 | `build.test.ts` |
| #9986 的句子、沒有一句帶 `fac-`、收尾兩句是 `extra` | `routes.history.test.ts` |
| 表格、引用名牌、沒有 `<script>`、外部圖片沒有 `<img>`、點連結不收起、兩則兩個區塊 | `HistoryPage.test.tsx` |

不新增請求，所以不另寫請求預算測試。390 px 不左右捲由驗證站量。

## 10. Integration & Migration Notes

先 B1 再 B2。B1 合併後，展開的全文還是一般文字，跟現在一樣。沒有資料要搬。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| 派工的固定句子是共用零件的字，升級可能改字 | 認不得就照原句換代號，不猜 |
| 沒有站名註記的舊留言，如果廠主自己用「派工」開頭打字，代號會被換 | 接受。展開看得到原文 |
| 推上 commit 的訊息裡如果有代號，照原文 | 那是工人寫的訊息，不是固定句子 |
| 別人寫的字現在照 Markdown 畫 | 跟任務頁其他留言同一個元件，不開原始 HTML |
| 單一換行在 Markdown 裡會接成一行 | 跟任務頁其他地方的留言一樣 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | B2 |
| 1.7、1.8、1.9、1.10、1.11、1.12 | B2 |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7、2.8 | B1 |
| 2.9、2.10、2.11、2.12、2.13、2.14、2.15、2.16 | B1 |
| 3.1 | B1（一定帶原文）、B2（排版） |
| 3.2、3.3 | B1 |
| 4.1 | B1 |
| 4.2、4.3 | B2 |
| 5.1 | B2 |
| 5.2、5.3 | B1 |
| 5.4 | B1、B2 |
