# 設計文件 — stopped-station-question

## 1. Overview

審查站、驗證站、規格站的工人停下來、任務停在待裁決時，中欄沒有排版，也挑不到對的問題。這一筆做兩件事：

1. 挑問題的規則改成「停下來那一站最新的一則派工留言」，不再只認帶「要廠主決定」標題的。
2. 三站停下來時，中欄套用實作站待裁決那一份排版（`DecideScene`）。手機版用同一個挑問題的函式，所以一起跟上。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三站停下來時中欄看得到問題、答得了 | 新畫面稿、新 `ui/`（沿用 `docs/design/task-decide/`） |
| 挑問題只看停下來那一站的留言 | 改實作站、上線站、分辨站的挑法與排版 |
| 沒有標題時顯示最後輸出 | 新增 API、新增輪詢。送出回答走原本的 `/api/tasks/<編號>/answer` |
| 手機版同一套挑法 | 新的手機畫面稿。順序照桌面，單欄 |

## 3. Boundary Commitments

| Boundary | 一句話 | 深度 |
|---|---|---|
| B1 挑問題 | `pickSource`／`parseDecision` 認得「停下來的是審查、驗證、規格」，只挑那一站最新的派工留言；沒有標題時取最後輸出 | Full Block |
| B2 三站排版 | `PanelBody` 在三站停下來時用 `DecideScene` 包住站自己的內容；審查站此時不顯示「還沒有東西可看」 | Full Block |
| B3 手機版 | `MobileAnswer` 沿用 B1，不另寫挑法；補測試 | Summary Only |

## 4. Architecture

挑問題只有一個出口：`src/web/actions/decision.ts` 的 `pickSource`。字頭（`decideHead`）、紅線（`redLine`）、回答區（`DecideAnswer`）、手機版（`MobileAnswer`）都從它拿來源。改這一處，四個讀它的地方一起跟上，不會有的對、有的錯。

「停下來的是哪一站」由 server 已經算好的 `task.place.stopped_from` 與 `task.place.box` 判（`src/shared/model.ts`）。前端不自己推。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/web/actions/decision.ts` | `pickSource` 認站；新增 `lastOutput`；`parseDecision` 沒有標題時用它 | B1 |
| `src/web/actions/decision.test.ts` | 補挑法與最後輸出的測試 | B1 |
| `src/web/task/stations/triageScene.ts` | `decideLayout` 不變；補測試用的例子 | B2 |
| `src/web/task/TaskPage.tsx` | `PanelBody`：review、verify、spec 三站停下來時包 `DecideScene` | B2 |
| `src/web/task/stations/Review.tsx` | 新增選填屬性 `asking`；為真時不畫「還沒有東西可看」 | B2 |
| `src/web/task/stations/Verify.tsx` | 同 `Review`：新增選填屬性 `asking` | B2 |
| `src/web/task/TaskPage.stoppedStation.test.tsx` | 新增：三站停下來的畫面測試 | B2 |
| `seed/issues/9205.json`、`9206.json`、`9207.json` | 新增（等 #2598 拆完一筆一檔） | B2 |
| `.factory/contract.json` | `preview.scenarios` 加 `stopped-station-question` | B2 |
| `src/web/mobile/MobileAnswer.test.tsx` | 補三站停下來的挑法 | B3 |

預覽情境（4.5）：`preview.scenarios` 現在沒有「三站停下來而且沒有標題」的情境（最接近的 `stopped-cut` 沒有標題，但它走的是停下來的排版，不是這一份）。B2 新增初始資料 #9205（審查）、#9206（驗證）、#9207（規格），登記為 `stopped-station-question`，排在改畫面那一筆之前。

不動：`Spec.tsx`、`ReviewDecide.tsx`、`VerifyDecide.tsx`、`SpecBar.tsx`、`ActionDock.tsx`、`styles.css`、`.factory/contract.json`。

## 6. Components & Interfaces

### 6.1 B1 挑問題（Full Block）

新增（不匯出以外的行為不變）：

| 名稱 | 型別 | 說明 |
|---|---|---|
| `askedStation(task)` | `Task → "審查" ｜ "驗證" ｜ "規格" ｜ null` | `task.place.box === "待裁決"`、`task.status_labels` 只有 `fac-needs-decision`、`task.place.stopped_from` 是這三個之一才回站名，其他一律 null |
| `lastOutput(body)` | `string → string ｜ null` | 見下 |

`pickSource(task)` 的行為：

| `askedStation(task)` | 挑法 |
|---|---|
| null | 照舊：全部留言裡時間最晚、帶「要廠主決定」標題的派工提問 |
| 站名 | 只看 `task.line.stations` 裡那一站的留言，挑時間最晚、站名註記是 `dispatch` 的那一則。**不要求有標題**。那一站沒有派工留言就回 null（不退回別站的） |

時間相同取後面那一則，跟現在一致。

`lastOutput(body)`：派工的留言寫「下面是它最後的輸出」，接著一個程式碼框（實例：#2608 審查站那一則，框是 `~~~~text`）。

| 情況 | 回傳 |
|---|---|
| 有一行含「最後的輸出」，它之後第一個程式碼框 | 框裡的字，原文，不摘要、不截斷 |
| 沒有那一行或沒有框 | null |

`parseDecision(task)` 的行為，只在 `askedStation` 不是 null 時多一條：留言沒有「要廠主決定」標題，`question` 取 `lastOutput(source.body)`，再沒有就取站名註記之後第一個非空行；`rest` 是其餘。有標題的照舊拆。

邊界條件：

- 留言開頭站名註記不是 `dispatch`（任何人打得出別的註記或沒有註記）：不挑。
- 程式碼框沒關：一路到留言結尾。
- `question` 取最後輸出時，選項解析照舊跑；認不出選項就是一個輸入框加送出，不報錯。

### 6.2 B2 三站排版（Full Block）

`PanelBody` 的條件，跟實作站同一份，多認站：

| | 實作站（照舊） | 審查、驗證、規格 |
|---|---|---|
| 要不要換排版 | `waitingHere && decideLayout(task) && triageAvailable(task)` | 同左，`station` 是 review、verify、spec 之一 |
| `decideLayout` | 標籤只有 `fac-needs-decision`、不是先放著、`pickSource` 挑得到 | 不改它。它透過 `pickSource` 已經認站 |
| 包法 | `DecideScene` 包 `body` | `DecideScene` 包 `<Review>`、`<Verify>`、`<Spec>`；每一輪、證據、文件放在 `children`，即問題下面 |
| 底部列 | 不放（回答區自己有按鈕） | 規格站不放 `ActionDock`；`Spec` 的 `waiting` 傳 `false`，免得在待裁決時同時畫核准列 |

停下來的那一站是 `waitingStation`（`TaskPage.tsx` 已經算好，來自 `stationStates`）。使用者翻到別站時 `station !== waitingStation`，那一站照舊（R6.2）。

`Review` 的 `asking`：為真時 `empty` 不成立（R1.4）。`Verify` 在沒有輪、沒有 PR 時畫同一行字，所以同一個 `asking` 也加到 `Verify`（見 tasks.md 的 2.1）。

畫面上每一個欄位從哪裡來（4.4）：

| 欄位 | 來源 |
|---|---|
| 字頭（站名、派工時間、等了多久） | `decideHead(task, now)`，用 `pickSource` 那一則的 `at` |
| 標題、副標、工人說 | `parseWorkerText(source.body)`（既有） |
| 題目、選項、建議 | `parseDecision(task)` 的 `question`／`options`／`recommended`（既有欄位，B1 只改來源） |
| 回答區、按鈕 | `Triage part="answer" page`（既有，送出走既有 `/answer`） |
| 每一輪 | 站自己的元件（既有） |

沒有新欄位、沒有新介面。

### 6.3 B3 手機版（Summary Only）

`MobileAnswer` 的「工人問的題目」讀 `parseDecision(task)`，B1 改完它自然挑到停下來那一站的那一則。這一筆只補測試，不改檔案；測試若發現手機版有別的地方沒跟上（例如站名標題）才改 `MobileAnswer.tsx`，並寫進 `tasks.md` 的「偏離原計畫」。

## 7. Data Models

不新增。讀 `task.place.stopped_from`、`task.place.box`、`task.status_labels`、`task.line.stations[].comments[]`。

## 8. System Flows

```mermaid
flowchart TD
  A[任務頁或手機版讀 task] --> B{askedStation}
  B -- null --> C[照舊挑法]
  B -- 審查 驗證 規格 --> D[那一站最新的派工留言]
  D --> E{有要廠主決定標題}
  E -- 有 --> F[標題底下的題目]
  E -- 沒有 --> G{有最後輸出}
  G -- 有 --> H[最後輸出原文]
  G -- 沒有 --> I[站名註記後第一行]
```

| 步驟 | 說明 |
|---|---|
| 判站 | 純函式，讀已經在記憶體裡的 task |
| 挑留言 | 掃那一站的留言一次 |

多久被叫一次 × 一次多貴：`pickSource` 在每次畫面重畫時被 `decideHead`、`redLine`、`DecideScene`、`DecideAnswer` 各叫一次，每次掃停下來那一站的留言（幾十則以內），不讀網路、不讀檔。比現在掃全部站更少。沒有新的輪詢與計時器。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `askedStation` 七種組合（三站、實作、上線、分辨、不在待裁決、標籤不只一個） | 單元測試 |
| `pickSource`：#2608 的形狀（前一輪實作站有標題、審查站最新一則沒標題）挑到審查站那一則 | 單元測試，留言用 #2608 的真實格式 |
| `lastOutput`：有框、框沒關、沒有那一行、有兩個框 | 單元測試 |
| 三站停下來的任務頁：看得到問題與回答區，送出打 `/answer` | 元件測試，每站一個 |
| 審查站沒風險說明、沒 PR 時不出現「還沒有東西可看」 | 元件測試 |
| 沒停下來、停的是別站：畫面跟現在一樣 | 元件測試（快照不改） |
| 手機版三站 | `MobileAnswer.test.tsx` |

不需要請求預算測試：沒有新的輪詢、計時器、請求。

## 10. Integration & Migration Notes

B1 先做，B2、B3 靠它。B1 單獨合併不改畫面行為（三站沒有人用 `decideLayout` 之外的路徑呼叫它），CI 保持綠。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 「最後輸出」的格式 | 只看過 #2608 一種（`下面是它最後的輸出` 加一個框）。別種停下方式的留言格式不同的話，會落到第一行。實作站用真實留言當測試例子 |
| 最後輸出可能很長（整份動作紀錄） | 原文顯示是 R4.6 的要求。畫面上它放在 `DecideScene` 的字區，長度由既有排版處理；不另做摺疊 |
| 規格站的 `waiting` 傳 `false` | 待裁決時 `Spec` 不畫核准列。若發現規格站同一時間還有待核准的文件，列進偏離原計畫 |
| #2774（return-bar）重疊 | 它改 `ReviewDecide.tsx`、`VerifyDecide.tsx`、`SpecBar.tsx`、`ActionDock.tsx`。這一筆不動那幾個檔案 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.5 | B2（排版）、B1（來源） |
| 1.4 | B2（`Review` 的 `asking`） |
| 2.1、2.2、2.3、2.4 | B2、B1 |
| 3.1、3.2、3.3、3.4 | B2、B1 |
| 4.1、4.2、4.5 | B1 |
| 4.3、4.4、4.6 | B1（`lastOutput` 與 `parseDecision`） |
| 5.1、5.2、5.3 | B3 |
| 5.4 | B3（沿用 B1） |
| 6.1、6.2、6.3 | B2（條件只在三站、停下來、是那一站時成立）、B1（`askedStation` 為 null 時照舊） |

## 跟別的規格重疊

| 編號 | 重疊的檔案 | 怎麼辦 |
|---|---|---|
| #2774 return-bar | 這一份沒有列入它改的那幾個檔案 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案 `src/web/task/stations/Verify.tsx`。它在證據文章的 `Text` 傳 `annotate`，這一筆加選填屬性 `asking` | 不用等 |
| #1049 showcase-preview、#2737 task-run-log-2、#2742 triage-tags | 不是，只是改同一個檔案 `.factory/contract.json`，各加各的情境 | 不用等 |
| #2598 seed-one-file-each | 不是，它把 `seed/issues.json` 拆成一筆一檔。這一筆加的資料放新位置 | 初始資料那一筆等它（`--blocked-by 2598`） |
