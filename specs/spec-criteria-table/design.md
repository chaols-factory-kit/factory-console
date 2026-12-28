# 設計文件 — spec-criteria-table

## 1. Overview

控制台畫需求那一份文件時，把驗收條件畫成左右對照，把使用者故事畫成「想要」「為了」兩行。做法是在畫面上加一個語法樹外掛。原文字串、規格檔案、server 都不動。另外改兩件跟著壞掉的事：目錄不列被拿掉的小標題；選字標註送出的字要在原文裡找得到。

## 2. Goals / Non-Goals

**Goals**

- 照原稿 `docs/design/spec-criteria-table/` 的 B。
- 任務頁的規格站、更新日誌的規格頁、手機的規格頁同一套畫法。
- 選字加標註照常，換畫法之前存下的標註還在原位。

**Non-Goals**

- 技術設計、拆任務、任務內文、留言、風險說明、證據的畫法不改。
- 不改 server、API、資料模型、規格檔案。
- 不改中間欄其他內容的寬度。那是 #3068。

深色的「不」照任務上的決定（問題 1 選 A）：看得出是紅色。`requirements.md` 的「待廠主答」就是這個答案，那一份已核准，不改它。

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 | 依賴 |
|---|---|---|---|
| 預覽內容 | 初始資料補上每一種句型，登記情境 | Summary Only | 無 |
| 左右對照 | 拆句、畫面、寬度、目錄、標註 | Full Block | 預覽內容、#3076 的「對應需求」 |

順序：先做「預覽內容」。「左右對照」要有它才錄得到畫面。

跟 #3068（子任務 #3078）誰先誰後都可以，不用等。「左右對照」要等 #3076 的「對應需求」，見「跟別的規格重疊」。

## 4. Architecture

需求文件只經 `SpecDocs` 畫出來。任務頁（含以前的輪次）、更新日誌的規格頁、手機的規格頁都用它。所以只在那裡開一個開關。

```mermaid
flowchart LR
  A[SpecDocs] --> B{是需求那一份}
  B -- 不是 --> C[照現在]
  B -- 是 --> D[Text 開 criteria]
  D --> E[remarkSpecCriteria]
  E --> F[criteria.ts 拆句]
  A --> G[tocOf 不列小標題]
  D --> H[選字標註]
  H --> I[locate.ts 核對原文]
```

| 節點 | 說明 |
|---|---|
| Text 開 criteria | `Text` 新的 prop。只有 `SpecDocs` 在需求分頁傳 |
| remarkSpecCriteria | 只改畫面用的語法樹，不改輸入字串 |
| criteria.ts 拆句 | 純函式。一條驗收條件與一則使用者故事各一個 |
| locate.ts 核對原文 | 選的字在原文裡找不到就不帶 |

用開關，不從內容猜。其他地方的 `Text` 沒有傳，輸出跟現在完全一樣。

## 5. File Structure Plan

### 預覽內容

| 檔案 | 改什麼 |
|---|---|
| `seed/specs/stepper-demo/requirements.md` | 加每一種句型、使用者故事、拆不開的、很長的字 |
| `seed/spec-versions/stepper-demo/requirements.md.json` | 第 2 版跟上面那一份一樣。第 1 版加一節驗收條件，給以前的輪次看 |
| `seed/specs/ulog-g1/requirements.md` | 加使用者故事與三種句型 |
| `.factory/contract.json` | 改 `preview.scenarios`，加一條 |

### 左右對照

| 檔案 | 改什麼 |
|---|---|
| `src/web/docs/criteria.ts` | 新增。拆句的純函式 |
| `src/web/docs/criteria.test.ts` | 新增 |
| `src/web/docs/remarkSpecCriteria.ts` | 新增。把語法樹改成左右對照與想要、為了 |
| `src/web/docs/SourceNote.tsx` | 新增。「原稿」小字與它的小視窗 |
| `src/web/docs/criteria.module.css` | 新增。版面、顏色、手機、寬度 |
| `src/web/docs/criteria.test.tsx` | 新增。畫面結構與樣式規則 |
| `src/web/Text.tsx` | 加 `criteria`，掛外掛，`div`、`span` 兩處覆寫 |
| `src/web/docs/SpecDocs.tsx` | 需求分頁傳 `criteria`，目錄也傳 |
| `src/web/docs/titles.ts` | `tocOf` 加第三個參數 |
| `src/web/article-annotate/AnnotatableText.tsx` | `textProps` 的型別多收 `criteria` |
| `src/web/article-annotate/locate.ts` | 需求文件的選字核對原文 |
| `src/web/article-annotate/locate.test.ts` | 新增或補測試 |

## 6. Components & Interfaces

### 預覽內容（Summary Only）

預覽現有的規格幾乎沒有 `When`、`If` 的句子，也沒有使用者故事。補進兩份現有的規格，看得到規格的地方就都有：

| 規格 | 任務 | 看得到什麼 |
|---|---|---|
| `stepper-demo` | `#9120`，需求等核准，寫了兩輪 | 任務頁（可以加標註）、以前的輪次、手機規格頁 |
| `ulog-g1` | `#9030`，已上線 | 更新日誌的規格頁，桌面與手機 |

不開新任務，首頁的筆數不變。`stepper-demo` 的兩版內容照舊不同。

登記的情境名稱定為 **左右對照：每一種句型與使用者故事**。開法：`#/task/9120/spec/requirements`、`#/m/spec/stepper-demo`、`#/update-log/9030`、`#/m/specs/ulog-g1`。

### 左右對照（Full Block）

#### 拆句：`criteria.ts`

```
splitCriterion(flat: string): Criterion | null
splitStory(flat: string): Story | null

Range     = [起, 迄)                      // flat 裡的位置
Criterion = {
  kind: "when" | "if" | "while" | "where" | "always",
  cond: Range | null,                     // A。always 是 null
  inner: { at: Range, kind: "when" | "if" | "while" }[],  // A 裡面的第二個關鍵字
  subject: Range,                         // X
  result: Range,                          // Y
  source: { at: Range, files: string } | null            // 句尾的「（原稿：…）」
}
Story     = { want: Range, why: Range }
```

`flat` 是一段的純文字。行內程式碼、圖片換成同樣長度的佔位字，所以裡面的逗號與英文字不會被當成關鍵字。

| 規則 | 內容 |
|---|---|
| 開頭 | `When`、`If`、`While`、`Where`、`In`、`The`，後面接空白 |
| 條件與主詞的分界 | 第一個 `shall` 之前，最後一個 `, the` 或 `，the`。`then` 有沒有都認 |
| `The` 開頭 | 沒有條件。主詞是 `The` 與 `shall` 之間 |
| 拆不開 | 對不上上面任何一種、第一個 `shall` 後面接 `not`、主詞或結果是空的 |
| 第二個關鍵字 | A 裡面單獨的 `when`、`if`、`while`，不分大小寫 |
| 原稿 | 只認句尾那一個。括號後面的句號留著 |
| 使用者故事 | `User Story:` 後面是「身為…，我希望…，以便…」。逗號半形全形都認。句尾的句號不畫 |

#### 語法樹外掛：`remarkSpecCriteria`

掛在 `remarkSpecDisplay` 前面，只有 `criteria` 開著才掛。

| 遇到什麼 | 做什麼 |
|---|---|
| `Acceptance Criteria` 標題，同一節裡有編號清單 | 標題換成欄位名那一列。清單畫成左右對照。欄位名那一列帶原標題行的 `data-src` |
| 同上，但沒有編號清單 | 不動 |
| 清單的一項，拆得開 | 第一段換成三格：條號、什麼情況、會怎樣 |
| 清單的一項，拆不開 | 第一段照原樣，前面放條號，占整列 |
| 一項底下的子清單與其他段落 | 留在同一列，排在右邊兩欄的位置 |
| `User Story:` 開頭的段落，拆得開 | 換成淺底框，「想要」「為了」兩行 |

做過左右對照的清單，`remarkSpecDisplay` 不再幫它加編號。條號的算法跟它一樣：需求編號加清單序號。沒有需求編號時寫清單序號加點。

`remarkSpecDisplay` 不再經手這些清單，所以 #3076 要掛在每一條上的 `data-req="2.7"`，這個外掛也要掛。名字與值照 #3076。沒有需求編號的不掛。

切句子時照 `flat` 的位置切行內節點。切點落在粗體或連結裡面，就把那個節點切成兩個。行內程式碼、連結照舊畫得出來。

一項的骨架：

```
li                      ← 現有的 data-src，加 data-req
  p（畫成 div）data-criteria-row   ← data-src 是第一段的行
    span 條號
    span 什麼情況（「當」等關鍵字加 A）
    span 會怎樣（粗體 X、全形空格、Y、原稿）
  子清單或其他段落
```

第一段保留成段落節點，位置不變。所以它有自己的 `data-src`，是標註認得的最內層區塊。

#### 畫面上的字

| 條件 | 左邊 | 樣式 |
|---|---|---|
| `when` | 當 | 藍底 |
| `if` | 如果 | 黃底 |
| `while` | 期間 | 藍底 |
| `where`、`In` | 在 | 藍底 |
| `always` | 一律 | 灰字 |

Y 的第一個字是「不」，那一個字包起來畫紅色粗體。

欄位名那一列與條號、關鍵字都是畫面加的字，不在原文裡。

帶 `data-src` 的是三種：一項的那一列、使用者故事的框、欄位名那一列。欄位名那一列帶它，以前標在「驗收條件」標題上的標註才看得到、刪得掉。不然那一則看不見，卻還擋著核准。

#### 原稿小字：`SourceNote`

```
SourceNote({ files: string })
```

畫一個「原稿」按鈕，灰色小字加虛線底線，用 Mantine `UnstyledButton`。滑鼠移上去或點一下，Mantine `Popover` 顯示 `files`。小視窗畫在 portal，所以檔名不會混進文章的文字。寬度不超過畫面，長檔名會換行。

#### 版面與顏色：`criteria.module.css`

| 選到誰 | 規則 |
|---|---|
| 清單 | 沒有編號點，沒有左邊距 |
| 每一列 | `grid-template-columns: 2.6em minmax(0,2fr) minmax(0,3fr)`，下緣一條分隔線 |
| 欄位名那一列 | 同樣三欄，13px、灰字 |
| 每一格 | `min-width: 0`，`overflow-wrap: anywhere` |
| 寬度小於 640 | 欄位名那一列不畫。兩欄 `2.6em 1fr`，「會怎樣」在右欄第二行 |
| 使用者故事的框 | `max-width: 40em`，淺底 |
| 藍底、黃底 | Mantine 的 `blue-light`、`yellow-light` 與各自的文字色 |
| 「不」 | 亮色 `red-9`，深色 `red-4` |

寬度有四條。中間欄現在整篇限 40em，#3078 會改成每一個直接子元素各自限。下面的寫法兩種先後都成立：

| 選到誰 | 規則 | 為什麼 |
|---|---|---|
| 有左右對照的中間欄 `.text` | `max-width: none` | 拿掉整篇的限制。#3078 先合併時這條沒有作用 |
| 那一個 `.text` 的其他直接子元素 | `max-width: calc(40 * 17px)`，整個選擇器包在 `:where()` 裡 | 文字照舊 680px。特異度是零，#3078 放寬表格的規則蓋得過它 |
| 左右對照的清單與欄位名那一列 | `max-width: none`，特異度要高於 #3078 的「直接子元素」 | 用整欄 |
| 清單裡的字 | 字級 16px，行高 1.7 | 照原稿 |

#### 目錄

```
tocOf(markdown, spec, criteria = false)
```

`criteria` 為真時，不列「底下有編號清單」的 `Acceptance Criteria` 標題。判法跟外掛一樣：到下一個標題之前，有沒有頂層的編號項目。任務頁的目錄讀畫面上的標題，不用改。

#### 選字標註：`locate.ts`

畫面上多了原文沒有的字（條號、「當」、全形空格、「原稿」）。所以 `toAnnotation` 多一步，只對 `spec:*:requirements`：

- 選的字跟那幾行原文都拿掉空白、`*`、反引號之後比。
- 原文裡找不到，`selected` 設成 `null`，只帶整條原文。

`quote` 照舊從原文切，所以送出的一定是規格原文。換畫法之前存下的標註用 `quote` 找行，行上的列帶同樣的 `data-src`；舊的 `selected` 在新畫面找不到時，`rangeFor` 現有的退路是整列。`highlights.ts`、`relocate.ts`、`useSentenceMode.ts` 不改。

#### 畫面上的東西從哪裡來

沒有新的資料欄位，沒有新的 API。全部從 `SpecFeature.files["requirements.md"].content`（以前的輪次是 `SpecVersion.content`）拆出來。

| 畫面上的東西 | 從哪裡來 |
|---|---|
| 條號 | `Requirement N` 標題的 N，加清單節點的 `start` 與序號 |
| 欄位名、「當」「如果」「期間」「在」「一律」 | 寫死的字 |
| 什麼情況 | `Criterion.cond` 與 `inner` 指到的原文 |
| 主詞、結果 | `Criterion.subject`、`Criterion.result` 指到的原文 |
| 原稿的檔名 | `Criterion.source.files` |
| 想要、為了 | `Story.want`、`Story.why` 指到的原文 |
| 目錄 | 同一份 `content`，走 `tocOf` |

## 7. Data Models

沒有改。標註草稿的形狀（`DraftDoc` v1）不變。

## 8. System Flows

```mermaid
flowchart TD
  A[廠主在需求上選字] --> B[找到那一列的行號]
  B --> C[從原文切出 quote]
  C --> D{選的字在 quote 裡嗎}
  D -- 在 --> E[帶原文與選取的字]
  D -- 不在 --> F[只帶原文]
```

| 節點 | 說明 |
|---|---|
| 找到那一列的行號 | 現有的 `data-src` |

沒有新增輪詢、計時器或請求。拆句跟著 markdown 重畫一次，跟現在的外掛一樣。

## 9. Testing Strategy

**測試看得到的（實作站）**

| 對象 | 檢查什麼 |
|---|---|
| `criteria.ts` | 每一種開頭。半形全形逗號。`then` 有無。第二個關鍵字。`shall not`。行內程式碼裡的逗號。原稿在句號前與後。使用者故事拆得開與拆不開 |
| 拆得開的比例 | 一支測試讀 `specs/*/requirements.md`，拆不開的驗收條件不超過全部的 1% |
| 畫出來的需求 | 三格、欄位名、沒有「驗收條件」標題、條號跟舊的一樣、拆不開的占整列、子清單還在、「不」有包起來。每一條帶 `data-req`，#3076 的標亮照樣找得到 |
| 沒傳 `criteria` 的 `Text` | 輸出跟現在一樣 |
| `tocOf` | 有編號清單的小標題不列，沒有的照列 |
| `SourceNote` | 移上去與點一下都看得到檔名 |
| `toAnnotation` | 找得到的字照帶。跨欄、含「當」的字不帶。其他文件照舊 |
| 舊的標註 | 換畫法之前的草稿，`rangeFor` 落在同一條的那一列 |
| `criteria.module.css` | 第 6 節兩張樣式表的規則都在 |

比例那支測試的上限放寬到 1%，因為別的規格以後會繼續加。2026-12-28 量的是 7704 條有 2 條。

**要真瀏覽器的（驗證站）**

| 視窗 | 量什麼 |
|---|---|
| 1440 × 900 | 兩欄 2 比 3。左右對照用到整欄，段落維持 680px。亮色與深色 |
| 360 寬 | 上下排，沒有欄位名，沒有整頁橫向捲軸，「原稿」點得開 |

版面比例與顏色只有驗證站看得到。

## 10. Integration & Migration Notes

先合併「預覽內容」。它只動初始資料與合約宣告。

再合併「左右對照」。它另外要等 #3076 的「對應需求」合併。沒有資料遷移。退回就是退回那一個 PR；標註草稿的形狀沒變，退回之後照樣讀得到。

## 11. Open Questions / Risks

| 事情 | 說明 |
|---|---|
| `:has` 選擇器 | 寬度靠它。原稿與驗證站都是 Chromium，別的瀏覽器沒有驗 |
| 選半句又跨過行內程式碼或粗體 | 核對時拿掉反引號與 `*`，照樣帶得到。跨過連結會只帶整條原文 |
| 手機長按第一句 | 第一句含條號與「當」，原文找不到，送出的是整條原文。藍底仍然只標那一句 |
| 一節全部拆不開 | 照樣有欄位名那一列，底下每一列占整列。現有規格很少見 |
| 角色不寫 | 原稿定的。少數角色不是廠主的規格，畫面上看不出替誰寫 |
| #3078 後合併 | 它放寬的規則照樣蓋得過這裡特異度是零的那一條。後做的那一筆驗證時兩個寬度一起看 |
| 手機上標在舊標題的標註 | 手機不畫欄位名，那一則看不到黃底。按「退回」之後用「清空標註」拿掉 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 做法 |
|---|---|---|
| 1.1 | 左右對照 | 外掛的三格 |
| 1.2 | 左右對照 | 欄位名那一列 |
| 1.3 | 左右對照 | 標題換成欄位名那一列 |
| 1.4 | 左右對照 | `tocOf` 第三個參數。任務頁讀畫面 |
| 1.5 | 左右對照 | 條號算法照舊 |
| 1.6 | 左右對照 | 寬度四條 |
| 1.7 | 左右對照 | `2fr` 與 `3fr` |
| 1.8 | 左右對照 | 每一列下緣的線 |
| 2.1 | 左右對照、預覽內容 | `when` 藍底「當」 |
| 2.2 | 左右對照、預覽內容 | `if` 黃底「如果」 |
| 2.3 | 左右對照、預覽內容 | `while`「期間」 |
| 2.4 | 左右對照、預覽內容 | `where`「在」 |
| 2.5 | 左右對照、預覽內容 | `always`「一律」 |
| 2.6 | 左右對照 | 粗體 X、全形空格、Y |
| 2.7 | 左右對照、預覽內容 | `inner` |
| 2.8 | 左右對照、預覽內容 | 「不」包起來 |
| 2.9 | 左右對照 | 拆句認兩種逗號 |
| 2.10 | 左右對照、預覽內容 | 拆不開占整列 |
| 2.11 | 左右對照 | `shall not` 判拆不開 |
| 2.12 | 左右對照、預覽內容 | 子清單與段落留在同一列 |
| 2.13 | 左右對照 | 沒有編號清單就不動 |
| 3.1 | 左右對照 | `SourceNote` |
| 3.2 | 左右對照 | `Popover` 移上去開 |
| 3.3 | 左右對照 | `Popover` 點一下開 |
| 4.1 | 左右對照、預覽內容 | 淺底框兩行 |
| 4.2 | 左右對照 | 框裡沒有角色與標籤 |
| 4.3 | 左右對照 | `splitStory` 回 null 就不動 |
| 4.4 | 左右對照 | 框 `max-width: 40em` |
| 5.1 | 左右對照、預覽內容 | `SpecDocs` 需求分頁。以前的輪次同一個元件 |
| 5.2 | 左右對照、預覽內容 | 更新日誌用 `SpecDocs` |
| 5.3 | 左右對照、預覽內容 | 手機規格頁用 `SpecDocs` |
| 5.4 | 左右對照 | 只有需求分頁傳 `criteria` |
| 5.5 | 左右對照 | 別處的 `Text` 不傳 |
| 5.6 | 左右對照 | 只改畫面用的語法樹 |
| 6.1 | 左右對照 | 小於 640 的兩欄 |
| 6.2 | 左右對照 | 欄位名那一列不畫 |
| 6.3 | 左右對照 | `min-width: 0` 與換行，小視窗不超過畫面 |
| 6.4 | 左右對照 | 「原稿」不分裝置都畫 |
| 6.5 | 左右對照 | 主題色階與灰字 |
| 6.6 | 左右對照 | 深色 `red-4` |
| 7.1 | 左右對照、預覽內容 | 列帶 `data-src` |
| 7.2 | 左右對照 | `useSentenceMode` 不改 |
| 7.3 | 左右對照 | `quote` 從原文切 |
| 7.4 | 左右對照 | `toAnnotation` 核對原文 |
| 7.5 | 左右對照 | `rangeFor` 認得列 |
| 7.6 | 左右對照 | `quote` 找行，找不到選的字退成整列 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加的是展示版的情境，這一份加的是左右對照的情境 | 不用等 |
| #3061 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同 | 不用等 |
| #3068 | 不是，只是改同一個檔案。它在 `Text` 覆寫 `p`，這一份覆寫 `div` 與 `span`，不認得的 `span` 照原樣傳下去。情境名稱也不同 | 不用等 |
| #3076 | 是：每一條驗收條件上的 `data-req`。其他是改同一個檔案：`Text` 的選項、`SpecDocs`、`titles.ts`、`AnnotatableText`、`locate.ts` 各加各的 | 用同一個名字 `data-req`。#3076 先加。拆任務時「左右對照」那一筆掛 blocked-by：它的「對應需求」子任務，還沒開出來就掛 #3076 |
| #3079 | 不是，只是改同一個檔案。它在 `Text` 改任務連結。情境名稱也不同 | 不用等 |
