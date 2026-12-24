# 技術設計 — article-lightbox

## 1. Overview

文章元件 `Text`（`src/web/Text.tsx`）畫出來的圖片、影片、流程圖，都能開現有的光箱（`src/web/updatelog/Lightbox.tsx`）。

做法是四件事：

1. 光箱從「只收證據檔案」放寬成「收一份媒體清單」，清單裡可以有流程圖。
2. 文章把自己畫出來的媒體登記在一個「這一篇」的登記簿裡，點了就用登記簿開光箱。
3. 流程圖放大時另外畫一張淺色版，白底。
4. 預覽要有一篇看得到這些情境的文章，並登記進合約宣告。

不改光箱的外觀、縮放與手勢。不改選字標註的規則。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 圖片、影片、流程圖點開光箱 | 網頁畫面稿（HTML）放大 |
| 右上角「放大」按鈕 | 「廠主附的設計稿」展開後的單張圖片（等 #2643） |
| 同一篇多張前後切換，一張時不畫切換與側欄 | 流程圖標註 |
| 流程圖放大不糊、深色模式用淺色版 | 新的縮放方式、新的光箱外觀 |
| 驗證站等廠主決定時，截圖與錄影可標註 | 改證據縮圖列（`VerifyThumbs`）的行為 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可以獨立完成嗎 |
|---|---|---|
| B1 預覽造情境 | 初始資料加一篇有圖、有影片、有流程圖、有壞圖的文章，登記進 `preview.scenarios` | 是，不依賴別的 |
| B2 光箱收媒體清單 | `Lightbox` 的項目放寬成可含流程圖的清單；一張時不畫切換、側欄、頁碼；流程圖用白底 | 是，不依賴別的 |
| B3 流程圖淺色版 | 抽出「畫流程圖」的函式，序列化；提供「淺色版 SVG 網址」給光箱 | 是，不依賴別的 |
| B4 文章登記與放大按鈕 | `Text` 的 `img`、`video`、流程圖加登記與按鈕，點了開光箱；捲動位置；標註 | 依賴 B2、B3 |
| B5 各處接上 | 分段文章共用一個登記簿；驗證站文章傳標註參數 | 依賴 B4 |

## 4. Architecture

```mermaid
flowchart LR
  A[Text 畫文章] --> B[圖片 影片 流程圖]
  B --> C[這一篇的登記簿]
  C --> D[按放大或點圖]
  D --> E[排成清單]
  E --> F[Lightbox]
  G[流程圖淺色版] --> E
```

| 方塊 | 說明 |
|---|---|
| Text 畫文章 | 現有。畫出 `img`、`video`、`MermaidBlock` |
| 這一篇的登記簿 | 新。一個 React context，值是一個 ref 裡的 Map，登記與取消登記不造成重畫 |
| 排成清單 | 開的那一刻才排：照文章 DOM 順序，去掉讀不到的，流程圖換成淺色版 |
| Lightbox | 現有，B2 放寬 |
| 流程圖淺色版 | 新。開的那一刻才畫，不是文章畫出來的時候 |

「這一篇」：預設是一個 `Text`。`AnnotatableText` 把一篇文章切成好幾段各畫一個 `Text`，所以它自己提供登記簿（B5），底下每一段共用。

## 5. File Structure Plan

| 檔案 | B | 動作 |
|---|---|---|
| `seed/evidence/pr-9531/summary.md` | B1 | 新增。一篇證據文章，引用同一個 PR 資料夾現有的截圖與錄影（找不到檔案就挑同資料夾別的）、一張流程圖、一張不存在的圖。實作站先看 `seed/evidence/` 底下現有檔案怎麼放，照同一種放法，不產生二進位檔 |
| `.factory/contract.json` | B1 | 改 `preview.scenarios`，加一條 |
| `src/web/updatelog/Lightbox.tsx` | B2 | 改。項目型別、一張時的外觀、流程圖白底 |
| `src/web/updatelog/updatelog.css` | B2 | 改。流程圖白底、一張時版面 |
| `src/web/updatelog/model.ts` | B2 | 改。`evidenceSrc` 旁加 `lightboxSrc` |
| `src/web/docs/mermaidRender.ts` | B3 | 新增。畫流程圖，一次一張 |
| `src/web/docs/MermaidBlock.tsx` | B3 | 改。改用 `mermaidRender.ts` |
| `src/web/article-lightbox/ArticleMedia.tsx` | B4 | 新增。登記簿、放大按鈕、開光箱 |
| `src/web/article-lightbox/order.ts` | B4 | 新增。排序與去掉讀不到的 |
| `src/web/Text.tsx` | B4 | 改。`img`、`video`、流程圖包進放大按鈕；加 `annotate` 參數 |
| `src/web/docs/MermaidBlock.tsx` | B4 | 改。把畫好的結果交給登記簿 |
| `src/web/styles.css` | B4 | 改。按鈕位置、`user-select: none` |
| `src/web/article-annotate/AnnotatableText.tsx` | B5 | 改。提供一個共用登記簿 |
| `src/web/task/stations/Verify.tsx` | B5 | 改。`Text` 傳 `annotate` |
| `src/web/mobile/MobileVerify.tsx` | B5 | 改。同上，手機版證據文章的 `Text` |

`MermaidBlock.tsx` 在 B3 與 B4 各改一次，B4 等 B3，順序固定。測試檔照現有慣例放在各檔旁邊。

## 6. Components & Interfaces

### B1 預覽造情境 — Summary Only

初始資料加一篇證據文章：三張圖（含一張很長的檔名）、一支影片、一張流程圖，另一則只有一張圖，還有一則含不存在的圖。登記的情境名稱：「文章裡的圖：多張／一張／讀不到」，`how` 寫開哪一個網址、點哪裡。

寫之前查過（4.5）：`preview.scenarios` 沒有這種情境；證據文章由 `seed/evidence/pr-*/summary.md` 供應、驗證站讀它畫出 `Text`，改這個檔畫面真的會變。所以只改初始資料，不改預覽專用的程式。

### B2 光箱收媒體清單 — Full Block

項目型別：

```ts
type LightboxItem = EvidenceRef | ArticleDiagram;
interface ArticleDiagram {
  kind: "diagram";
  name: string;      // 「流程圖 N」，N 照文章順序
  src: string;       // 淺色版 SVG 的 blob 網址
}
```

| 欄位 | 在光箱這一側從哪來 |
|---|---|
| 圖片、影片的位址 | 既有 `evidenceSrc(EvidenceRef)`。文章裡的圖已經被 `rewriteEvidenceSrc` 改成 `/api/pulls/N/evidence/...`，登記時拆回 `pull` 與 `path`，組成 `EvidenceRef`。流程圖用 `src` |
| 檔名（標題列、側欄） | `name` |
| 縮圖（側欄） | 圖片用原圖，錄影用 `poster`（文章裡沒有，所以沒有縮圖，畫灰底加播放記號，跟現有的「錄影沒有截圖」一樣），流程圖用 `src` |
| 標註 | `kind` 是 `image` 或 `video` 才可能；`diagram` 一律 `an = false` |

新增一個選填屬性 `hideSingle?: boolean`。為真且 `items.length === 1` 時：不畫上一張／下一張、側欄、頁碼，鍵盤左右不動。預設假，更新日誌與驗證縮圖列照舊。

流程圖：`.ul-xf` 加一個修飾類別，背景白色。圖寬度用 SVG 的 `viewBox` 寬度設成明確的像素寬，縮放由現有的 `transform: scale` 做。SVG 是向量，瀏覽器放大時重畫，所以不糊。

### B3 流程圖淺色版 — Full Block

```ts
renderDiagram(source: string, theme: "default" | "dark", id: string): Promise<{ svg: string } | { error: string }>
```

`mermaid.initialize` 是全域的，兩張圖同時以不同主題畫會互相蓋掉。所以 `renderDiagram` 用一條 Promise 串列，一次只畫一張，每次畫之前先 `initialize`。`MermaidBlock` 也走它，淺色版與文章裡的版本才不會互蹭。

```ts
lightSvgUrl(source: string): Promise<string | null>   // 失敗回 null
```

用 `theme: "default"` 畫，做成 Blob 網址。呼叫的人負責 `URL.revokeObjectURL`。

### B4 文章登記與放大按鈕 — Full Block

登記簿：

```ts
interface Entry {
  id: string;
  el: HTMLElement;                        // 外框，排序用
  media: { kind: "image" | "video"; ref: EvidenceRef } | { kind: "diagram"; source: string };
}
```

| 規則 | 內容 |
|---|---|
| 登記 | 圖片、影片、流程圖在畫出來而且沒壞時登記。壞了（`onError`、流程圖畫不出來）取消登記，也不畫「放大」按鈕 |
| 被擋的圖 | `rewriteEvidenceSrc` 回 `null` 的那一種（現在畫「圖片未載入」）不登記，不畫按鈕 |
| 外框 | 每一個媒體包一層 `span.article-media`（`position: relative`），按鈕放在裡面右上角 |
| 開光箱 | 取登記簿所有項目，用 `compareDocumentPosition` 排成文章順序，點的那一個就是 `start`。含流程圖時先 `await` 每一張的 `lightSvgUrl`，失敗的丟掉；全部完成才開 |
| 點圖開 | 圖片與流程圖的外框 `onClick` 開；影片不綁，點影片是播放 |
| 按鈕 | 圖片、影片、流程圖都有。可用鍵盤，`aria-label="放大"` |
| 標註 | `Text` 新增選填 `annotate?: { task: number }`，原樣傳給 `Lightbox`。沒傳就不標註 |
| 捲動位置 | 開之前記下 `window.scrollY` 與最近的可捲動祖先的 `scrollTop`，關掉後還原。焦點回到被點的那一個（光箱現有的 `from`） |
| 選字標註 | 按鈕 `user-select: none`、`aria-hidden` 不影響讀屏的原圖；外框是 inline，不改段落的 `data-src` 與文字節點。`article-annotate/locate.ts` 讀 `selection.toString()`，按鈕沒有被選到所以文字不變 |
| 清理 | 光箱關掉時 `revokeObjectURL` 淺色版的網址 |

### B5 各處接上 — Summary Only

`AnnotatableText` 在最外層提供一個登記簿，底下每一段 `Text` 共用，所以一篇分段的文章仍是一組。`Verify.tsx` 與 `MobileVerify.tsx` 畫證據文章的 `Text` 傳 `annotate={annotateOf(task)}`。其他 `Text` 的呼叫端不用改：Requirement 2 第 2 條，沒傳就有放大行為。

## 7. Data Models

沒有持久資料，沒有新的 API。

| 型別 | 在哪 | 說明 |
|---|---|---|
| `LightboxItem` | `Lightbox.tsx` | `EvidenceRef` 加 `ArticleDiagram` |
| `Entry` | `ArticleMedia.tsx` | 登記簿的一項，只活在畫面上 |

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 使用者
  participant T as 文章
  participant R as 登記簿
  participant M as 流程圖淺色版
  participant L as 光箱
  U->>T: 點圖或按放大
  T->>R: 取全部登記的項目
  R-->>T: 照文章順序排好
  T->>M: 每張流程圖畫淺色版
  M-->>T: 網址或失敗
  T->>L: 開，從被點的那一個開始
  U->>L: 關閉
  L-->>T: 還原捲動位置與焦點
```

| 流程 | 多久一次 | 一次做多少事 |
|---|---|---|
| 登記與取消登記 | 每個媒體掛上與卸下各一次 | 改一個 Map，不重畫 |
| 開光箱 | 使用者每按一次 | 排序一個登記簿（一篇通常不到十項），每張流程圖畫一次淺色版 |
| 流程圖淺色版 | 只在開光箱時，不輪詢、不計時 | 一次 `mermaid.render`；文章裡的版本重畫不會觸發它 |

沒有輪詢、計時器、每一次請求都跑的路由，所以不排請求預算測試（4.6）。但「登記簿的變動不造成文章重畫」要測，不然輪詢重畫文章時會多一輪登記（第 9 節）。

## 9. Testing Strategy

| 層 | 測什麼 | 對到 |
|---|---|---|
| 單元 | `order.ts`：照 DOM 順序排、去掉壞的 | R3.2、R8.3 |
| 單元 | 登記簿：壞圖取消登記、流程圖畫不出來不登記 | R8.1、R8.2 |
| 元件 | `Text` 渲染一張圖：有「放大」按鈕；點圖開光箱；影片點本身不開、按按鈕開 | R1.1、R1.3、R1.4、R1.5 |
| 元件 | `Lightbox` 一張時沒有切換、側欄、頁碼；兩張以上有 | R3.1、R3.3 |
| 元件 | `Lightbox` 的流程圖項目：白底類別、不開標註 | R4.2、R7.2 |
| 元件 | 深色模式：開光箱時用 `theme: "default"` 畫（模擬 mermaid） | R4.3 |
| 元件 | 不傳 `annotate` 不開標註；傳了而項目是截圖才開 | R7.1、R7.3 |
| 元件 | 關掉後捲動位置還原 | R6.1 |
| 元件 | 放大按鈕不在 `selection.toString()` 裡；`data-src` 不變 | R6.2 |
| 元件 | 登記簿變動不讓 `Text` 多畫一次（數 render 次數，上限寫死） | 8 節 |
| 元件 | 序列化：同時畫兩種主題的流程圖，結果各用各的主題 | B3 |
| 元件 | 手機版（`matchMedia` 窄螢幕）開光箱：沒有箭頭，側欄是橫列；按回上一頁關閉 | R5 |
| 驗證站證據 | 預覽的情境「文章裡的圖：多張／一張／讀不到」：點圖、按放大、切換、深色、手機寬度 | R1–R8 |

## 10. Integration & Migration Notes

順序：B1、B2、B3 可以並行（都不依賴別的）；B4 等 B2 與 B3；B5 等 B4。

`MermaidBlock.tsx` 先在 B3 改成走 `renderDiagram`，B4 才加登記。每一筆合併後 CI 都是綠的：B2 新增的屬性預設不改行為；B3 只換內部；B4 之前沒有人呼叫登記簿。

沒有資料搬移，沒有設定，上線後立刻有效。

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| mermaid 在光箱裡的 SVG 用 `<img>` 顯示，放大時瀏覽器是否重新取樣成點陣（會糊） | B2 的完成狀態寫成測試看得到的那一半（圖有明確寬度、是 `image/svg+xml`）；真的清晰度由驗證站錄放大到 8 倍的證據 |
| 文章被輪詢重畫時，登記簿裡的 `el` 被換掉 | 登記與取消登記跟元件掛上與卸下綁，換掉就是一次取消加一次登記；點開的那一刻才讀登記簿，所以不會讀到舊的 |
| 流程圖淺色版畫很久 | 開光箱前等；按鈕按下去到出現之間，被點的那一個外框先顯示讀取中（用現有的 `aria-busy`），不新增畫面元素 |
| 文章裡的圖不是證據（外部圖片） | 現在就被擋，不載入，不登記，不畫按鈕 |

沒有還沒決定的事。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| R1.1 點圖片或流程圖開光箱 | B4 |
| R1.2 流程圖可縮放拖曳 | B2 |
| R1.3 右上角「放大」按鈕 | B4 |
| R1.4 點影片是播放 | B4 |
| R1.5 影片按「放大」開光箱 | B4 |
| R2.1 各處同樣的放大行為 | B5 |
| R2.2 新的地方不用設定 | B4 |
| R3.1 兩張以上有切換與側欄 | B2 |
| R3.2 照文章順序 | B4 |
| R3.3 一張時不顯示 | B2 |
| R3.4 圖片、影片、流程圖同一組 | B4 |
| R4.1 放大不糊 | B2 |
| R4.2 白底 | B2 |
| R4.3 深色模式用淺色版 | B3 |
| R5.1 手機版開光箱與縮放 | B2 |
| R5.2 回上一頁關閉 | B2 |
| R6.1 捲動位置還原 | B4 |
| R6.2 選字標註照常 | B4 |
| R7.1 驗證站等決定時可標註 | B5 |
| R7.2 流程圖不標註 | B2 |
| R7.3 不在等決定時不標註 | B5 |
| R8.1 讀不到的圖不放按鈕 | B4 |
| R8.2 畫不出來的流程圖不放按鈕 | B4 |
| R8.3 讀不到的不進順序 | B4 |
| 預覽情境（支撐驗證站證據） | B1 |

B1 沒有對到驗收條件：它是證據的前提（驗證站要有東西可以錄），不是需求。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2636 task-decide-page | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2643 design-folder-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2676 task-run-log | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`），加的是不同的情境與不同的樣式 | 不用等 |
