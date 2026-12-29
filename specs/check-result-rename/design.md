# 設計文件 — check-result-rename

## 1. Overview

控制台認得新標題 `## 程式檢查結果 — <commit>`，舊標題 `## 風險說明 — <commit>` 照舊認得。讀得出新寫法的等級。審查關卡在最上面放「建議：…」那一行。畫面上的「風險說明」改成「程式檢查結果」。

下文「說明」指這兩種標題的 PR 留言。內部欄位名 `risk_note` 不改。

順手修一個舊問題。工廠貼的留言第一行是看不到的站名註記。審查畫面現在用「去掉第一行」取內容，遇到有註記的留言，格那一行會變成標題。新寫法的「等級：…」要顯示得對，這一處一起修。

## 2. Goals / Non-Goals

**Goals**
- 新舊兩種說明在審查關卡、任務頁、歷史都找得到。
- 等級讀不出來或矛盾時，不當成可以自動放行。
- 建議那一行不用捲動就看得到。
- 控制台自己寫的字與它顯示的名詞、格名，都用「程式檢查結果」。

**Non-Goals**
- 不改審查站、派工、`.factory/gates.json`、`CONTEXT.md`。
- 不改寫已經貼出的留言與舊紀錄。
- 不照建議預選、停用按鈕或自動放行。
- 不改 `risk_note` 這類內部名稱。

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| A. 認得新寫法 | 認標題、讀等級、取建議、建議放最上面、新的初始資料 | Full Block |
| B. 畫面改名 | 寫死的字改掉，讀共用檔案來的字在顯示時換掉 | Full Block |

B 等 A。兩筆改到幾支相同的檔案，B 的證據也要用 A 加的初始資料。

## 4. Architecture

說明的辨認只在 server。前端只多兩件事：取說明內容時跳過註記與標題，取出建議那一行。兩件都是純函式，放 `src/shared/check-note.ts`。

改名有兩種來源：

| 來源 | 做法 |
|---|---|
| 控制台程式裡寫死的字 | 直接改字 |
| `CONTEXT.md`、`CLAUDE.md`、`gates.json` 讀來的字 | 讀進來時用同一個函式換字，檔案不動 |

沒有新的路由、沒有新的 GitHub 讀取。

## 5. File Structure Plan

### A. 認得新寫法

| 檔案 | 做什麼 |
|---|---|
| `src/shared/check-note.ts` | 新增。`noteLines`、`adviceOf` |
| `src/server/line/comments.ts` | 新標題常數、認兩種標題、歸到審查站 |
| `src/server/line/pull.ts` | 取說明與冒充都認兩種標題 |
| `src/server/line/no-screen.ts` | 照寫法讀等級 |
| `src/web/task/AdviceLine.tsx` | 新增。建議那一行 |
| `src/web/task/stations/Review.tsx` | 停在審查關卡時，最上面放建議 |
| `src/web/mobile/MobileReview.tsx` | 同上。內容改用 `noteLines` 取 |
| `src/web/actions/Review.tsx` | 內容改用 `noteLines` 取 |
| `seed/issues/9970.json` | 新增。新舊兩輪 |
| `seed/issues/9971.json` | 新增。沒有東西要看 |
| `seed/issues/9972.json` | 新增。只有冒充的新標題 |
| `seed/pulls/9895.json` | 新增 |
| `seed/pulls/9896.json` | 新增 |
| `seed/pulls/9897.json` | 新增 |
| `.factory/scenarios/3311-check-result-note.json` | 新增。登記情境 |

### B. 畫面改名

| 檔案 | 做什麼 |
|---|---|
| `src/shared/check-note.ts` | 加 `screenName` |
| `src/shared/blockHelpParse.ts` | 解析前換字 |
| `src/server/glossary/glossary.ts` | 名詞與定義換字 |
| `src/server/settings/gates.ts` | 格名、模式名、照樣停的清單換字 |
| `src/server/history/build.ts` | 歷史那一列的字 |
| `src/server/line/derive.ts` | 審查站的說明字 |
| `src/server/line/pull.ts` | 冒充的種類名稱 |
| `src/shared/model.ts` | 冒充種類的型別 |
| `src/web/line/StationPanel.tsx` | 區塊名稱與冒充標示 |
| `src/web/actions/Review.tsx` | 沒有說明那一句 |
| `src/web/mobile/MobileHome.tsx` | 首頁卡片的字 |
| `src/web/mobile/MobileReview.tsx` | 讀不到那一句 |
| `src/web/mobile/MobileVerify.tsx` | 收合區名稱與沒有說明那一句 |
| `src/web/state/AutoMark.tsx` | 首頁卡片的字 |
| `src/web/task/stations/Review.tsx` | 步驟名稱 |
| `src/web/task/stations/reviewSteps.ts` | 步驟名稱與型別 |
| `src/web/task/stations/Implement.tsx` | 問號指的區塊名稱 |
| `src/web/task/stations/triageScene.ts` | 按鈕旁的字 |
| `src/web/task/tagHelp.ts` | 標籤說明 |

測試檔跟著被測檔改，不逐一列。

## 6. Components & Interfaces

### A. 認得新寫法（Full Block）

**標題**，`comments.ts`：

```ts
export const RISK_TITLE = "## 風險說明 — ";
export const CHECK_TITLE = "## 程式檢查結果 — ";
export const RISK_NOTE_HEAD = "## (?:風險說明|程式檢查結果)"; // 給 notesOf 組正規式
export function isNoteTitle(line: string): boolean;
```

- 歸站與冒充的判斷用 `isNoteTitle`。
- `pull.ts`、`no-screen.ts` 呼叫 `notesOf` 時給 `RISK_NOTE_HEAD`。
- 兩種寫法混在同一份清單，照留言時間排。同一個 commit 取時間晚的，不同 commit 各一輪。這是現有行為，不另寫。

**等級**，`no-screen.ts`：

```ts
export function levelOfNote(body: string): { reversibility: "好撤銷" | "難撤銷"; scope: "小範圍" | "大範圍" } | null;
```

先看標題是哪一種寫法，只用那一種的讀法。

| 寫法 | 讀哪一行 |
|---|---|
| 舊 | `落在哪一格：…`，現有正規式 |
| 新 | 第一個以 `等級：` 開頭的行 |

新寫法只認這四種。名稱與括號裡兩半要全部對上，其他一律回 `null`。

| 名稱 | 括號裡 | 回傳 |
|---|---|---|
| 一般 | 好撤銷，影響少數人 | 好撤銷、小範圍 |
| 留意 | 好撤銷，影響很多人 | 好撤銷、大範圍 |
| 重要 | 難撤銷，影響少數人 | 難撤銷、小範圍 |
| 重大 | 難撤銷，影響很多人 | 難撤銷、大範圍 |

`nothingToSee` 只有回傳是好撤銷、小範圍時才往下走。`null` 回 `false`。

**取內容**，`check-note.ts`：

```ts
// 去掉開頭的站名註記（有才去）與標題行，回剩下的行。
export function noteLines(body: string): string[];
// 標題之後、下一個 # 開頭的行之前，第一個「建議：」後面有字的行。沒有回 null。
export function adviceOf(body: string): string | null;
```

舊寫法的說明也走 `adviceOf`。只看第一個小標題之前，所以逐點裡的字不會被當成整份的建議。

**建議那一行**，`AdviceLine.tsx`：

| 項目 | 內容 |
|---|---|
| 輸入 | 一筆任務 |
| 什麼時候畫 | `task.place.box` 是 `審查關卡` |
| 畫什麼 | 每一個開著的 PR，`adviceOf(pull.risk_note.body)` 的原文，當文字節點 |
| 多個 PR | 前面加 `PR #n` |
| 沒有那一行 | 什麼都不畫 |

放的位置：

| 畫面 | 位置 |
|---|---|
| 任務頁（電腦與手機共用的審查站） | 審查站最上面，stepper 之上 |
| 手機審查關卡頁 | 頁首之下，按鈕之上 |

說明全文不刪那一行，照原文顯示。按鈕的條件一個都不改。

**畫面上每一個欄位從哪裡來：**

| 欄位 | 來源 |
|---|---|
| 建議 | `Task.pulls[].risk_note.body`（`PullNote`） |
| 等級那一行 | 同上，`noteLines` 第一個非空行 |
| 是否停在審查關卡 | `Task.place.box` |
| PR 編號 | `Task.pulls[].number` |

**初始資料**。三筆任務都帶 `fac-gate-engineer`，審查那一格才停得下來。新寫法的留言第一行要有站名註記，跟真的一樣。

| 任務 | 狀態標籤 | PR 上的留言 |
|---|---|---|
| 9970 | `fac-review-flagged` | 舊寫法（舊 commit）、新寫法 3 點（現在的 head，含建議與「超出需求的部分」，字要長）、一則別人寫的新標題 |
| 9971 | `fac-review-clean` | 新寫法「沒有東西要看」 |
| 9972 | `fac-review-flagged` | 只有一則別人寫的新標題 |

情境檔寫 `"tasks": [9970, 9971, 9972]`，`how` 的網址都帶 `?seed-tasks=9970,9971,9972`。

### B. 畫面改名（Full Block）

```ts
// 畫面上的名稱。只用在從共用檔案讀進來的字，不用在任務內文、留言、說明全文。
export function screenName(text: string): string; // 「風險說明」全部換成「程式檢查結果」
```

| 用在 | 對什麼 |
|---|---|
| `parseBlockHelp` | 整份文字，解析之前 |
| `parseContext`、`parseClaude` | 詞與定義 |
| `parseGatesFile` | 格名、模式名、`always_stop` |

`parseBlockHelp` 換完字之後，區塊名稱就是「程式檢查結果」，所以問號要指這個名稱。學習順序與名詞標題一起換，對得起來。`CONTEXT.md` 不改。

冒充的種類改成 `"證據" | "程式檢查結果"`。`pull.ts`、`model.ts`、`StationPanel.tsx` 三處要一起改，少一處冒充標示就不見。

寫死的字照 File Structure Plan 改。只寫「風險」的句子不動。

## 7. Data Models

只改一處型別：`ImpersonatedNote.kind`。其他模型不變。

## 8. System Flows

```mermaid
flowchart LR
  c[PR 留言] --> t[認兩種標題與帳號]
  t --> r[輪次與最新說明]
  r --> p[任務頁與審查關卡]
  r --> h[歷史]
  r --> l[讀等級]
  p --> a[取建議那一行]
```

沒有新增輪詢、計時器或路由。新的純函式只讀已經在手上的一則留言。

## 9. Testing Strategy

- 單元測試：兩種標題的歸站、冒充、兩輪、同一個 commit 取晚的。
- 單元測試：四種等級、矛盾、缺行、舊寫法。
- 單元測試：`noteLines` 有註記與沒註記。`adviceOf` 有、沒有、只在小標題之後。
- 元件測試：停在審查關卡才畫建議。按鈕跟建議是什麼無關。
- 一支守門測試：`src/web/` 與 `src/server/` 非測試檔去掉註解後，只有辨認舊標題與換字的那幾處含「風險說明」。
- 兩個要量的畫面大小：1280×720 與 390×844。由驗證站量。

## 10. Integration & Migration Notes

控制台先上線。上線後舊寫法照舊顯示。腳手架換審查站的寫法是另一筆，等這一筆上線。順序反過來的話，審查關卡會找不到說明。

## 11. Open Questions / Risks

- 派工還只認舊標題。那是腳手架的事。腳手架換寫法時要一起改派工。
- 手機任務頁的頁首很高時，建議那一行可能被推下去。驗證站量到超過，就退回實作。
- 新寫法的等級行如果跟範本有一個字不同（例如半形括號），會讀成讀不出。結果是叫廠主看，不會誤放行。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案。它加 `Box` 的值與 `Task.outer`，這一份改冒充種類與一句卡片文字 | 不用等 |
| #3082 | 不是，只是改同一個檔案。它在手機首頁放升級卡，這一份改一句卡片文字 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | A |
| 1.7、1.8、1.9、1.10 | A |
| 2.1、2.2、2.3、2.4、2.5、2.6 | A |
| 3.1、3.2、3.3、3.4、3.5、3.6、3.7 | B |
| 4.1、4.2、4.3 | A |
| 5.1、5.2 | A |
