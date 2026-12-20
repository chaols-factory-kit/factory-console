# 技術設計 — article-annotate

## 1. Overview

廠主在五處讀文章做決定：待補充與待裁決的提問、規格三道、審查的風險說明、驗證的證據全文。這一筆讓他在文章裡選字、寫標註，標註跟著回答或退回送出，成為純文字。

做四件事：

1. 文章元件加選字、黃底、卡片。電腦用滑鼠選，手機長按選句再點增減。
2. 標註草稿存在瀏覽器，換頁與重新整理還在，送出成功才清。
3. 送出時把標註接在回答、補充說明或退回原因後面，格式照設計稿第二節。
4. 審查與驗證的「退回」補成帶字：server 先留言、再換標籤。

畫面照 `docs/design/article-annotate/article.html`，文字規則照同一目錄 `README.md` 第二節，不重畫。大部分是前端；server 只改一個路由。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 五處文章都能選字加標註 | 證據截圖與錄影的標註（#2199） |
| 送出的純文字格式，含半句、表格、第 K 處、規格是哪一份 | 畫面方案的標註（`specs/plan-annotate/`） |
| 審查與驗證的退回帶字，先留言再換標籤 | 新的 GitHub 事件種類。仍是留言加換標籤 |
| 有標註時擋核准、看過了、合併 | 在 server 擋。標註草稿只在瀏覽器，server 看不到 |
| 草稿留著；文章換版本時標舊版 | 把草稿存進 GitHub 或當任務狀態 |
| 手機長按選句、點選增減、無系統選字 | 手機的真機驗證。驗證站只做模擬觸控 |
| 清單資料留給 #2199 擴充 | 提問只出現一次、選項在文章裡點（#2197，已上線） |

## 3. Boundary Commitments

| 塊 | 內容 | 能獨立完成的原因 |
|---|---|---|
| 1. 標註的純函式 | 分句、選取對到 Markdown 原文行、送出純文字、換版本比對、字數上限 | 純函式加測試，沒有人用它，CI 照綠 |
| 2. 草稿存放 | 存取草稿、同一份文章各自一份、`useAnnotations` 與 `useAnnotationCount` | 只依賴塊 1 的型別。元件加測試，還沒接上畫面 |
| 3. 退回帶字的 server | `step-back` 路由多收 `body`：有字先留言、成功才換標籤 | 只動 server 與它的測試，沒帶 `body` 時行為不變 |
| 4. 電腦選字與卡片 | `Text` 多標原文行；新元件 `AnnotatableText`：藍底、「加標註」、卡片、黃底、修改與刪掉 | 等 1、2。元件加測試，還沒接上五處 |
| 5. 手機選句 | 長按選句、點選增減、固定的「加標註」、關系統選字與複製 | 等 4。接在 `AnnotatableText` 上，手機才啟用，電腦行為不變 |
| 6. 接上回答與規格退回 | 待補充、待裁決、手機回答、規格三道的退回，送出鈕寫「送出回答與 N 個標註」、擋核准 | 等 1、2、4、5 |
| 7. 接上審查與驗證 | 審查風險說明、驗證證據全文；退回帶標註與原因；擋看過了與合併 | 等 3、6 |

順序：1 → 2、3 並行 → 4 → 5 → 6 → 7。塊 6 合併前五處畫面不變；塊 6 之後前四處有標註，塊 7 合併後審查與驗證才有。每一塊合併後沒有人呼叫它，不會有半換的狀態。

## 4. Architecture

```mermaid
flowchart LR
  T[文章 Markdown] --> X[Text 標原文行]
  X --> A[AnnotatableText]
  A -->|選字| S[選取轉成原文行加選的字]
  S --> C[卡片]
  C --> D[草稿存放]
  D --> H[黃底]
  D --> F[送出純文字]
  F --> P1[answer 路由]
  F --> P2[specs return 路由]
  F --> P3[step-back 路由]
```

| 步驟 | 說明 |
|---|---|
| 標原文行 | `Text` 的區塊元素（段落、清單項、標題、表格列、引用）帶 `data-src` 記它在 Markdown 的起訖行 |
| 選取轉換 | 選取範圍從起點與終點往上找最近的 `data-src`，得到原文行範圍；選的字取 `Selection` 的字串 |
| 黃底 | 用瀏覽器的 CSS Custom Highlight API 畫，不改 DOM，React 重畫不會把它洗掉。點擊用點下去的位置對到範圍 |
| 草稿 | `localStorage` 存純文字，只放標註內容，沒有憑證 |
| 送出 | 純函式組出文字，接在原本的字後面，走原本的三個路由 |

資安：標註草稿是廠主自己寫的字，不是憑證，不可以直接存取資料，所以不碰「前端不持有憑證」那條。`localStorage` 在這個前端已有先例（`notify/readStore.ts`、`map/drawerHistory.ts`）。`DraftStore.tsx` 開頭寫「不寫 localStorage」是那一個輸入框草稿的選擇，不是架構規則；這一筆不改它。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/article-annotate/types.ts` | 新增。`Annotation`、`DraftDoc` 型別 |
| `src/web/article-annotate/sentences.ts` | 新增。分句（。！？）、標題與選項各算一句 |
| `src/web/article-annotate/locate.ts` | 新增。原文行範圍轉「位置」「原文」「選取的字」「第 K 處」，表格補表頭 |
| `src/web/article-annotate/format.ts` | 新增。組「## 標註（共 N 個）」純文字、開頭符號轉義、字數上限 |
| `src/web/article-annotate/relocate.ts` | 新增。文章換版本時找原文、標舊版 |
| `src/web/article-annotate/store.ts` | 新增。草稿存取與訂閱 |
| `src/web/article-annotate/useAnnotations.ts` | 新增。`useAnnotations`、`useAnnotationCount` |
| `src/web/article-annotate/AnnotatableText.tsx` | 新增。選字、浮出「加標註」、黃底、點黃底 |
| `src/web/article-annotate/AnnotationCard.tsx` | 新增。卡片：寫、加上、取消、修改、刪掉 |
| `src/web/article-annotate/highlights.ts` | 新增。CSS Custom Highlight 的註冊與位置對點 |
| `src/web/article-annotate/useSentenceMode.ts` | 新增。手機長按、點選增減、離開選句模式 |
| `src/web/article-annotate/AnnotateBar.tsx` | 新增。手機固定在畫面最下面的「加標註」 |
| `src/web/article-annotate/submit.ts` | 新增。送出鈕字樣、「標註還沒寫完」、核准擋住的理由 |
| `src/web/article-annotate/*.test.ts(x)` | 新增。各檔的測試與請求預算測試 |
| `src/web/Text.tsx` | 加一個選填 prop，區塊元素帶 `data-src`。不開時輸出不變 |
| `src/web/styles.css` | 黃底、藍底、卡片、浮出鈕的樣式，建置時產出 |
| `src/web/mobile/mobile.css` | 手機的固定列、卡片從底部出來、`user-select: none` |
| `src/web/actions/ArticleQuestion.tsx` | 文字段改用 `AnnotatableText` |
| `src/web/actions/Triage.tsx` | `Answer`、`DecideAnswer` 的送出組字接標註、送出鈕字樣 |
| `src/web/mobile/MobileAnswer.tsx` | 同上，手機 |
| `src/web/docs/SpecDocs.tsx` | 規格文件改用 `AnnotatableText` |
| `src/web/specs/ApprovalBar.tsx` | 退回原因接標註；有標註擋核准 |
| `src/web/task/stations/SpecBar.tsx` | 同上，任務頁 |
| `src/web/mobile/MobileSpec.tsx` | 同上，手機 |
| `src/web/task/stations/Review.tsx` | 風險說明改用 `AnnotatableText` |
| `src/web/task/stations/Verify.tsx` | 證據全文改用 `AnnotatableText` |
| `src/web/mobile/MobileReview.tsx` | 同上，手機 |
| `src/web/mobile/MobileVerify.tsx` | 同上，手機 |
| `src/web/actions/StepBack.tsx` | 審查與驗證退回多一個原因輸入框，帶標註；其他站照舊 |
| `src/web/mobile/MobileStepBack.tsx` | 同上，手機 |
| `src/web/decide/Reviewed.tsx` | 有標註擋「看過了」 |
| `src/web/actions/Merge.tsx` | 有標註擋合併 |
| `src/server/routes/actions.ts` | `step-back` 多收 `body`，先留言再換標籤 |
| `src/server/routes/actions.test.ts` | 新增或補測試：留言先於換標籤、留言失敗不換 |

## 6. Components & Interfaces

### 6.1 型別與草稿資料 — Full Block

```ts
interface Annotation {
  kind: "text";               // #2199 之後多 "media"
  id: string;                 // 草稿內唯一，只用來找這一則
  doc: string;                // 哪一份文章，見下表
  quote: string;              // 原文：Markdown 原文行，不含 ">" 前綴
  selected: string | null;    // 只選半句才有
  lines: [number, number];    // 抓下來那一版的原文行範圍，含頭含尾
  place: string;              // 位置，例如「選項 2：縮圖要用錄影的哪一個畫面」
  nth: number;                // 同一段裡同一句第幾處，1 起算
  note: string;               // 廠主寫的字，原樣
  stale: boolean;             // 文章換版後找不到原文時由 relocate 算出，不存
}
```

`#2199` 之後要容得下「位置是檔名、有時間、有框、原圖尺寸」。所以草稿檔的每一則多一個 `kind`，現在只有 `"text"`；`#2199` 加 `"media"` 與它的欄位，兩種共用同一份清單、同一個編號、同一個送出鈕。這一筆不寫 media 的任何欄位，只留 `kind` 判別與「清單以 `kind` 分派」的格式函式。

| doc | 哪一處 | 從哪來 |
|---|---|---|
| `triage` | 待補充、待裁決的提問 | 既有 `triageQuestion(task)` 回的那則 `Comment.body` |
| `spec:<feature>:<gate>` | 規格三道各一份 | 既有 `SpecFeature` 三份文件的內容與 `gate` 名 |
| `review:<pr>` | 審查，一個 PR 一份 | 既有 `roundsOf(pull)[0].risk_note.body` 與 `PullRequest.number` |
| `verify:<pr>` | 驗證，一個 PR 一份 | 既有 `roundsOf(pull)[0].evidence.body` 與 `PullRequest.number` |

草稿鍵：`factory-console:annotate:<任務編號>:<站>:<doc>`，值是 JSON。任務、站、文章各自一份，不會混。

| 規則 | 說明 |
|---|---|
| 讀 | 解析失敗、型別不對、不是陣列：當沒有草稿，不丟錯 |
| 寫 | 只在「加上」「修改」「刪掉」時寫。打字中的字留在卡片的 state，不寫 |
| 刪光 | 最後一則刪掉就移除鍵（8.5） |
| 送出成功 | 清掉這次送出涵蓋的所有鍵（8.4） |
| 存不進去 | `localStorage` 滿了或被關：畫面照常用，只是重新整理後不留。不顯示錯誤，不丟字 |
| 跨分頁 | 聽 `storage` 事件重讀，兩個分頁看到同一份 |

### 6.2 選取對到原文 — Full Block

```ts
interface Picked {
  doc: string;
  lines: [number, number];
  selected: string | null;
}
function pickFromSelection(root: HTMLElement, sel: Selection, markdown: string): Picked | null;
function toAnnotation(markdown: string, picked: Picked, doc: string, note: string): Annotation;
```

| 規則 | 說明 |
|---|---|
| 可標的範圍 | `root` 底下帶 `data-src` 的區塊。最上面的說明、站名標題不在 `root` 裡，不能選（1.7） |
| 起訖 | 起點與終點各往上找最近的 `data-src`，取最小起行與最大迄行 |
| 半句 | 選的字不等於那幾行的整段文字（去掉空白後）：`selected` 是選的字；否則 `null`（5.4） |
| 跨多句、多行 | 照上面取範圍，`selected` 照選的字，保留換行（1.3） |
| 表格 | 範圍有表格列：`quote` 是選到的列，前面補表頭與分隔列（5.5） |
| 第 K 處 | 在同一個區塊範圍內，`quote` 或 `selected` 出現幾次、這一則是第幾個，`nth` ≥ 2 才寫（5.6） |
| 位置 | 往上找最近的標題，或選項（選項段的 `題序` 與 `DecisionOption.id`）；規格再加「需求／設計／拆單 › 標題」（5.7） |
| 跨出可標範圍 | 起點或終點有一個不在 `root` 的區塊裡：回 `null`，不出「加標註」 |
| 原文來源 | `quote` 一律從傳入的 `markdown` 切出，不是從畫面的文字拼，所以是 Markdown 原文 |

### 6.3 送出的純文字 — Full Block

```ts
function annotationsBlock(list: Annotation[]): string;          // 沒有就回空字串
function withAnnotations(text: string, list: Annotation[]): string;
function escapeNote(note: string): string;
function tooLong(text: string): boolean;                        // 超過 60000 字
```

| 規則 | 說明 |
|---|---|
| 標題 | `## 標註（共 N 個）`，每則 `### 標註 K`，K 從 1（5.1） |
| 欄位 | `**位置：**`、`**原文：**`（每行以 `> ` 起頭，空行也以 `>` 起頭）、有 `selected` 才有 `**選取的字：**`、`**廠主說：**`（5.2、5.3、5.4） |
| 順序 | 同一份文章按 `lines` 起行排；不同份按 doc 的固定順序（提問、需求、設計、拆單、PR 編號由小到大）（5.11） |
| 轉義 | 廠主寫的每一行，開頭的 `>`、`#`、`-`、`*`、`+`、數字加點、「```」前面加一個 `\`，使它不成為引用、標題、清單或程式區塊（5.8） |
| 引用只在原文 | `廠主說` 底下全是 `escapeNote` 的結果（5.9） |
| 不寫行號、不用衝突標記 | 輸出不含 `lines`，也不含 `<<<<<<<` 這類行（5.10） |
| 接在哪 | `withAnnotations(text, list)`：`text` 去尾端空白，空一行接區塊；`text` 空就只有區塊 |
| 沒有標註 | 回原字串，一個字不動（6.3） |
| 太長 | GitHub 留言上限是 65536 字。超過 60000 字，送出鈕停用並寫「標註太長，請刪掉幾則」，不截斷（3.9 照實保存） |

### 6.4 換版本比對 — Full Block

```ts
function relocate(markdown: string, list: Annotation[]): Annotation[];  // 回帶 stale 與新 lines
```

| 規則 | 說明 |
|---|---|
| 找法 | 在新版 Markdown 找 `quote`，同一份有好幾處就取第 `nth` 處 |
| 找得到 | `lines` 換成新版的位置，`stale` 為 `false`，黃底畫在新位置（9.3） |
| 找不到 | `stale` 為 `true`，`lines` 不動，黃底不畫，卡片上寫「文章已更新，這一則標的是舊版」（9.2） |
| 不動草稿 | `relocate` 只算畫面用的結果，不寫回草稿，也不刪（9.1、9.5） |
| 送出 | 一律用草稿裡抓下來的 `quote` 與 `selected`，不用新版的字（9.4） |
| 空白 | 比對前把每行尾端空白拿掉，其餘一字不差 |

### 6.5 `AnnotatableText` — Full Block

```ts
function AnnotatableText(props: {
  doc: string;
  markdown: string;
  scope: { task: number; station: string };
  textProps?: Pick<ComponentProps<typeof Text>, "pull" | "spec" | "shortPaths" | "taskLinks">;
  mobile: boolean;
}): ReactNode;
```

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 文字 | `props.markdown`，用既有 `Text` 畫（多開 `lineMarks`） |
| 這一份的標註 | `useAnnotations(scope, doc)` 的 `list`，再過 `relocate` |
| 目前電腦的選取 | `document.getSelection()`，由 `selectionchange` 取 |
| 手機選到哪幾句 | 新的 `useSentenceMode` |
| 是不是手機 | 呼叫端傳入，來源是既有的 `useIsMobile` |

| 行為 | 說明 |
|---|---|
| 電腦選字 | 選取穩定後（`mouseup`、鍵盤選取後的 `keyup`）在選取的字上方浮出「加標註」；藍底是瀏覽器原生選取色，由樣式定（1.2） |
| 重新選 | 新選取取代舊的，不動已加的標註（1.5） |
| 按「加標註」 | 在那段字下面開卡片，游標在輸入框（1.4、3.1）。選取保留成「待加」的範圍，藍底留著 |
| 加上 | `note` 去頭尾空白後空：不存（3.8）。有字：存，卡片收起、藍底清掉，馬上可以再選（3.2、3.4）。字原樣存，不改寫（3.9） |
| 取消、點空白、`Esc` | 不存，卡片收起（3.3、3.6）。正在寫而有字時，點空白不收，避免誤丟；`Esc` 與「取消」才收 |
| 點黃底 | 用點的位置對到哪一則的範圍（`highlights.ts`），跳出卡片，有「修改」「刪掉」（3.5） |
| 修改 | 卡片切回輸入框，字是原本的，按「加上」存回同一則 |
| 刪掉 | 移除那一則，黃底消失（3.7） |
| 標舊版的 | 照常可修改、刪掉；卡片上寫「文章已更新，這一則標的是舊版」 |
| 不畫在最上面說明與站名標題 | 這些不在 `AnnotatableText` 裡，呼叫端只把文章本身放進來（1.7） |
| 三欄不動 | 元件在原本放 `Text` 的位置，不加欄、不改容器寬度；卡片與「加標註」用絕對定位浮在文章上方（1.6） |

沒有任何標註、也沒有選取時，輸出與原本的 `Text` 一樣，只多 `data-src` 屬性。

### 6.6 手機選句 — Full Block

```ts
function useSentenceMode(root: RefObject<HTMLElement>, markdown: string): {
  active: boolean;
  picked: Picked | null;   // 選到的句子轉成原文行範圍，沒有就 null
  clear: () => void;
};
```

| 規則 | 說明 |
|---|---|
| 句子 | 對 `root` 每個帶 `data-src` 的區塊，取它的文字，用 `sentences.ts` 以「。！？」切；標題、選項（一個單選）各自一句。只在長按時算一次，用 `useMemo` 依 `markdown` 快取（2.1） |
| 長按 | `touchstart` 起 500 毫秒計時；移動超過 10 像素、`touchend` 或 `touchcancel` 就取消。計時到：選那個點下去的位置所在的整句，進入選句模式（2.2、2.9） |
| 句子序 | 全文所有句子排成一條線，選取是一段連續的 `[i, j]` |
| 點另一句 `k` | 在模式中：`k` 在範圍外，選取變成包含 `k` 的最小連續範圍（2.3） |
| 點第一句或最後一句 | 只取消那一句：範圍縮一格（2.4）。只剩一句時，點它就取消到沒有 |
| 點中間的句子 `k` | 範圍縮成 `[i, k-1]`（2.5） |
| 離開 | 取消到沒有一句，或點空白（不在任何句子上）：離開模式，清掉選取（2.6） |
| 選項 | 在模式中，點選項的單選是「點那一句」，不改答案：在 `capture` 階段攔下 `click`。不在模式中不攔（2.7） |
| 不給系統選字 | 文章根元素樣式 `user-select: none`、`-webkit-touch-callout: none`；攔 `contextmenu`、`copy`、`cut`、`selectstart` 並 `preventDefault`。輸入框與卡片不受影響，可以貼上與選字（2.8） |
| 捲動 | 任何 `touchmove` 超過 10 像素就不當成長按或點選（2.9） |
| 固定的「加標註」 | 模式中，`AnnotateBar` 固定在畫面最下面，用 `position: fixed`，不被文章捲走（2.10）。卡片從底部出來，位置跟著 `visualViewport` 的高度往上，並把那段字捲進可見範圍（3.1） |

### 6.7 送出鈕與擋住的規則 — Full Block

```ts
function submitState(opts: { count: number; drafting: boolean; text: string }): {
  label: string | null;       // 有標註時「送出回答與 N 個標註」，沒有就 null（照原鈕）
  disabled: boolean;
  hint: string | null;        // 「標註還沒寫完」或「標註太長，請刪掉幾則」
};
function approveBlock(count: number, what: "核准" | "看過了" | "合併"): string | null;
```

| 規則 | 說明 |
|---|---|
| 數字 | `count` 是會送出的標註數：`useAnnotations` 的 `list.length`，含標舊版的（6.4） |
| 沒寫完 | 卡片開著且有字而沒按「加上」：`drafting` 為真，不能送出，寫「標註還沒寫完」（6.2） |
| 沒有標註 | `label` 是 `null`，呼叫端用原本的字樣，畫面沒有「標註」兩個字（6.3） |
| 核准、看過了、合併 | `count > 0`：鈕停用，旁邊寫「有 N 個標註，要先退回或刪掉」（7.4）；`count` 回到 0 就回原本條件（7.5） |
| 範圍 | 規格只算那一道的 doc；審查只算那一筆的 `review:*`；驗證只算 `verify:*`，其他站不受影響（7.1–7.3） |
| 在哪擋 | 只在前端。server 看不到草稿；廠主換一台機器或清掉瀏覽器資料就沒有標註，這時沒有東西可以丟 |

### 6.8 各處送出 — Full Block

| 處 | 現在 | 這一筆 |
|---|---|---|
| 待補充、待裁決 | `POST /api/tasks/:n/answer`，`body` 是回答與補充說明 | `body` 改成 `withAnnotations(原本的字, list)`，其他欄位不變（4.1） |
| 規格三道退回 | `POST /api/specs/:feature/return`，`reason` | `reason` 改成 `withAnnotations(原因, list)`。server 照舊組成「## 廠主：退回 <gate>」加原因的一則留言（4.2） |
| 審查退回、驗證退回 | `POST /api/tasks/:n/step-back`，只換標籤 | 多帶選填 `body` = `withAnnotations(原因, list)` |

`step-back` 的 server 規則：

| 步驟 | 說明 |
|---|---|
| 1 | 原有的檢查不動：編號、異常、剛好一個狀態標籤、`from`、`to` 與重算的上一個狀態 |
| 2 | `body` 不是字串：回失敗。去頭尾空白後空或沒帶：照舊只換標籤 |
| 3 | 有字：先 `postComment(issue, body)`。失敗：直接回那個失敗，**不換標籤**（4.5） |
| 4 | 留言成功：`swapStatusLabel`，回它的結果 |

審查與驗證退回的原因輸入框，只在狀態標籤是 `fac-review-clean`、`fac-review-flagged` 或 `fac-evidence` 時出現。其他站的 `StepBack` 不變。

| 送出後 | 說明 |
|---|---|
| 成功 | 清掉這次涵蓋的草稿（4.7、8.4） |
| 任何一步失敗 | 顯示失敗與 GitHub 的原文，不顯示成功，草稿與卡片都不動（4.6）。答案送出已經有的 `SendStatus` 就是這樣顯示 |
| 作用範圍 | 一次只帶這一筆任務、這一站、這一道規格或這一個 PR 的草稿。鍵裡有任務編號與站，不會把別筆的送出去（4.8） |

## 7. Data Models

沒有新的 server 資料，不加 API，不存任何狀態。新增的型別只活在前端：`Annotation`、`Picked`、草稿檔 JSON。`step-back` 請求多一個選填的字串 `body`。

草稿檔：

```json
{ "v": 1, "list": [{ "kind": "text", "id": "…", "quote": "…", "selected": null, "lines": [12, 12], "place": "…", "nth": 1, "note": "…" }] }
```

`v` 是版本號。讀到不認得的 `v` 當作沒有草稿，不覆蓋（見第 11 節）。

## 8. System Flows

電腦選字加標註：

```mermaid
sequenceDiagram
  participant O as 廠主
  participant A as AnnotatableText
  participant S as 草稿存放
  O->>A: 選字
  A->>O: 浮出加標註
  O->>A: 按加標註並寫字、按加上
  A->>S: 存一則
  S-->>A: 黃底畫出來
  O->>A: 按送出回答與 N 個標註
  A->>S: 成功後清掉
```

| 步驟 | 說明 |
|---|---|
| 1 | 任務頁拿到文章 Markdown，`AnnotatableText` 讀草稿並 `relocate` |
| 2 | 選字、加上：寫草稿、黃底重畫 |
| 3 | 送出：`withAnnotations` 組字，打原本的路由 |
| 4 | 成功：清草稿、刷新頁面（既有的 `reloadPage`） |

| | 多久一次 | 一次做多少 |
|---|---|---|
| `selectionchange` | 廠主拖選時每個選取變動一次，最多每秒數十次 | 只在選取落在 `root` 裡時，往上找兩個祖先並算行範圍。不重畫 React，不讀檔，不打請求。用 `requestAnimationFrame` 合併 |
| 草稿寫入 | 只在加上、修改、刪掉，由廠主按一下才有 | 寫一個鍵，內容是這一份的 JSON |
| 黃底重畫 | 草稿或文章變動時 | 對每一則找一次 Range，更新 `CSS.highlights`。以 `markdown` 與 `list` 為依賴，輪詢帶來同樣的文章不重算 |
| 手機分句 | 長按時一次，之後依 `markdown` 快取 | 掃 `root` 底下每個區塊的文字一次 |
| `storage` 事件 | 另一個分頁寫草稿時 | 重讀一個鍵 |

沒有新增計時器、輪詢與路由，也沒有新的 GitHub 請求。文章來自既有的任務輪詢，不因為標註多打一次。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `sentences.test.ts` | 「。！？」分句；標題與選項各一句；沒有句號的長段；連續標點；空字串 |
| `locate.test.ts` | 整段、半句、跨多行、表格補表頭、第 K 處、規格位置、跨出可標範圍回 `null` |
| `format.test.ts` | 設計稿第二節的範例一字不差；`>` 與 `#` 開頭轉義；引用只在原文；沒有行號與衝突標記；沒有標註回原字串；順序；60000 字上限 |
| `relocate.test.ts` | 找得到換位置、找不到標舊版、同一句多處取第 `nth`、不改草稿 |
| `store.test.ts` | 各自一份、讀壞的 JSON、不認得的 `v`、刪光移除鍵、`localStorage` 丟錯不倒 |
| `AnnotatableText.test.tsx` | 加標註、加上、取消、空字不存、點黃底修改與刪掉、`Esc`、標舊版、重新整理後還在、沒有 `CSS.highlights` 時不倒 |
| `useSentenceMode.test.tsx` | 模擬觸控：長按選句、點下一句連續選、點最後一句取消一句、點中間取消往下、點空白離開、捲動不選、選項在模式中不改答案、複製被擋 |
| 請求預算測試 | 渲染加標註整個流程，數 `fetch` 呼叫 0 次、`localStorage.setItem` 只在加上與刪掉時呼叫，超過寫死上限就紅。跑在 `commands.test` |
| `actions.test.ts`（server） | `step-back`：沒帶 `body` 行為不變；有字先留言再換標籤，順序可由呼叫紀錄看出；留言失敗不換標籤；`body` 不是字串回失敗 |
| 各接上處的測試 | 送出鈕字樣、「標註還沒寫完」、成功清草稿、失敗保留草稿、擋核准與看過了與合併、刪光後回原條件 |
| 驗證站證據 | 電腦錄：選字、加上、黃底、點黃底修改與刪掉、送出。手機（模擬觸控）錄：長按、點選增減、固定的「加標註」、卡片跟著鍵盤。真手機由廠主看證據時確認 |

驗證站要預覽造得出標註的情境：不新增 `preview.scenarios`。預覽的種子資料已有待補充、待裁決、規格三道、審查與驗證的任務；標註全在畫面上操作，不需要特別的網址參數。

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 1 → 2、3 → 4 → 5 → 6 → 7 | 塊 3 是 server，不影響別塊；沒有人帶 `body` 時行為不變 |
| 草稿鍵 | 帶 `v: 1`。以後格式要變，升 `v` 並放棄舊的，不影響送出 |
| #2199 | 清單型別的 `kind` 已留；#2199 加 `"media"` 後，同一個送出鈕、同一個編號、同一個「有標註不能合併」都沿用塊 6、7 |
| 展示用的靜態頁（`SHOWCASE`） | 其他送出元件在 `SHOWCASE` 回 `null`。標註也跟著：`AnnotatableText` 在 `SHOWCASE` 退回純 `Text` |
| migration | 不需要 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176（`specs/mobile-diff-gate/` 與它的子任務） | 不是。對方改手機審查與驗證的畫面，這一筆接在同樣的檔案（`src/web/mobile/MobileReview.tsx`、`src/web/mobile/MobileVerify.tsx`、`src/web/mobile/mobile.css`）上加標註；加的不是同一個東西 | 不用等。塊 7 開工時再看一次，那時如果對方已合併就照合併後的檔案接 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| CSS Custom Highlight API | 黃底與點擊定位用它。Chrome、Edge、Safari 17.2 以上、Firefox 140 以上有。沒有時，標註照樣存、照樣送，只是文字上看不到黃底；卡片上仍寫那一則的原文，廠主還是改得了、刪得掉。控制台是廠主自己的瀏覽器，風險低，驗證站在 Chromium 錄 |
| 選取對到原文 | 渲染後的文字與 Markdown 原文不是一對一（表格、行內程式碼、連結）。用「區塊的起訖行」對，不逐字對，所以原文可能比選的字多一點，這是對的方向：多給工人看，不少給。`selected` 補足精確的字 |
| 同一句出現好幾次 | 靠 `nth` 區分。文章換版後 `nth` 可能指到別處；這時 `relocate` 找到的仍是同一句字，視為還在 |
| 手機長按與系統行為 | iOS Safari 的長按放大鏡、Android 的選字把手都要靠 `user-select: none`、`-webkit-touch-callout: none` 與攔 `contextmenu` 關掉。只在模擬的觸控試過，真機可能有漏。照 requirements 的建議走，真機由廠主看證據時確認 |
| `step-back` 沒帶字時 | 照舊只換標籤，不強迫寫原因。廠主可以不寫原因就退回；有標註一定有字 |
| 草稿很多 | 每一份文章一個鍵。太久沒送出的草稿不會自己清；這一筆不做過期清理，好撤銷：廠主可以全部刪掉 |
| 文章版本沒有編號 | 判斷「換版本」靠 `quote` 找不找得到，不靠版本號。找得到就算沒換 |
| 多個 PR | 審查與驗證一個 PR 一份草稿，退回時一起帶。各自在「位置」前寫 `PR #N`。這一筆不另外做「只退回某一個 PR」 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 五處能選字加標註 | 6.5、6.8，塊 6、7 |
| 1.2 電腦選字浮出「加標註」、藍底 | 6.5 |
| 1.3 可選半句與跨多句多行 | 6.2 |
| 1.4 「加標註」開卡片 | 6.5 |
| 1.5 重選取代舊選取 | 6.5 |
| 1.6 三欄不動 | 6.5（浮動定位）、第 5 節沒有動版面的檔案 |
| 1.7 說明與站名標題不能選 | 6.2 可標的範圍、6.5 |
| 2.1 分句 | 6.6、`sentences.ts` |
| 2.2 長按選整句 | 6.6 |
| 2.3 點另一句連續選 | 6.6 |
| 2.4 點頭尾只取消那一句 | 6.6 |
| 2.5 點中間從那句往下取消 | 6.6 |
| 2.6 取消到沒有或點空白離開 | 6.6 |
| 2.7 選句模式點選項是選字 | 6.6 |
| 2.8 手機不給系統選字與複製 | 6.6 |
| 2.9 捲動不當成選字 | 6.6 |
| 2.10 「加標註」固定在最下面 | 6.6 |
| 3.1 卡片位置、跟鍵盤、捲到看得到 | 6.5、6.6 |
| 3.2 加上存一則、黃底 | 6.5 |
| 3.3 取消不存 | 6.5 |
| 3.4 馬上可以再加 | 6.5 |
| 3.5 點黃底出「修改」「刪掉」 | 6.5 |
| 3.6 點空白或 `Esc` 收起 | 6.5 |
| 3.7 刪掉移除黃底 | 6.5 |
| 3.8 沒字不存 | 6.5 |
| 3.9 照實保存 | 6.3、6.5 |
| 4.1 回答的標註接在回答與補充說明後 | 6.8 |
| 4.2 規格退回接在原因後 | 6.8 |
| 4.3 審查退回先留言再換標籤 | 6.8 `step-back` |
| 4.4 驗證退回先留言再換標籤 | 6.8 `step-back` |
| 4.5 留言失敗不換標籤 | 6.8 步驟 3 |
| 4.6 失敗顯示原文、保留標註 | 6.8 |
| 4.7 成功清草稿 | 6.8、6.1 |
| 4.8 一次只作用在一處 | 6.1 鍵、6.8 |
| 5.1 標題格式 | 6.3 |
| 5.2 三個欄位與位置 | 6.2、6.3 |
| 5.3 原文用 `>` 引用 | 6.3 |
| 5.4 半句多一欄 | 6.2、6.3 |
| 5.5 表格補表頭 | 6.2 |
| 5.6 第 K 處 | 6.2 |
| 5.7 規格寫明哪一份 | 6.1 doc、6.2 位置 |
| 5.8 開頭符號轉義 | 6.3 |
| 5.9 廠主說底下全是廠主寫的 | 6.3 |
| 5.10 不寫行號與衝突標記 | 6.3 |
| 5.11 順序同文章 | 6.3 |
| 6.1 送出鈕字樣 | 6.7 |
| 6.2 沒寫完不能送出 | 6.7 |
| 6.3 沒標註照舊 | 6.7、6.3 |
| 6.4 數字等於會送出的數 | 6.7 |
| 7.1 有標註不能核准 | 6.7 |
| 7.2 有標註不能看過了 | 6.7 |
| 7.3 有標註不能合併 | 6.7 |
| 7.4 寫明要先退回或刪掉 | 6.7 |
| 7.5 刪光回原條件 | 6.7 |
| 8.1 換頁與重新整理還在 | 6.1 |
| 8.2 各自一份 | 6.1 鍵 |
| 8.3 不存 GitHub、不當任務狀態 | 4（資安）、7 |
| 8.4 送出成功清草稿 | 6.1、6.8 |
| 8.5 刪光清草稿 | 6.1 |
| 9.1 換版本保留草稿 | 6.4 |
| 9.2 找不到標舊版 | 6.4 |
| 9.3 找得到黃底畫在新版 | 6.4 |
| 9.4 舊版仍可修改、刪掉、送出，原文照抓下來的 | 6.4、6.5 |
| 9.5 不自動刪除 | 6.4 |

塊都對得到驗收條件：塊 1（6.2、6.3、6.4）、塊 2（6.1）、塊 3（6.8）、塊 4（6.5）、塊 5（6.6）、塊 6、7（6.7、6.8）。
