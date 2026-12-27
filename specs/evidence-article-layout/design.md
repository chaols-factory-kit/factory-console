# 設計文件 — evidence-article-layout

## 1. Overview

證據節點改成先顯示證據全文，再放文章沒用到的截圖與錄影。證據全文的「待確認」加框，「驗證紀錄」收合。控制台所有文章的圖片與錄影加一圈灰底，錄影有封面。全部只改前端與預覽的初始資料，server 不改。

## 2. Goals / Non-Goals

**做：**

- 證據節點與手機驗證關卡頁的順序。
- 「其他截圖與錄影」只列文章沒用到的，預設收合。
- 「待確認」加框、「驗證紀錄」收合，只在證據全文。
- 文章裡的圖片與錄影：灰底、封面、▶。

**不做：**

- 不改 server 的路由與資料模型。畫面要的東西前端都拿得到。
- 不改 PR 資訊那一列。那是 #2936 的事，已經在 code 裡。
- 不改產線圖右邊視窗的驗證站（`StationPanel`）。需求只列任務頁與手機驗證關卡頁。
- 不改更新日誌的縮圖列、光箱、設計畫面預覽的圖片檔。它們不是文章裡的圖。
- 不改文章的章節與寫法。

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 深度 | 等誰 |
|---|---|---|---|---|
| 1 | 預覽初始資料 | 一筆停在驗證關卡的任務，文章有兩個新章節，有用到與沒用到的截圖與錄影 | Summary Only | 無 |
| 2 | 文章的圖片與錄影 | 灰底、錄影封面、▶ | Full Block | 1 |
| 3 | 證據文章分章 | 「待確認」加框、「驗證紀錄」收合 | Summary Only | 1 |
| 4 | 其他截圖與錄影 | 順序、只列沒用到的、收合 | Full Block | 1 |

2、3、4 彼此不用等。它們沒有用到對方新增的東西。

3、4 不等 #2960。#2960 把不變量 7 改成「PR 的證據文章一打開就是展開的」，而它在 GitHub 上掛著要等 #2949 上線。反過來再讓 3、4 等它，兩邊互等，誰都開不了工。

## 4. Architecture

```mermaid
flowchart TD
  A[Verify 與 MobileVerify] --> B[證據全文]
  A --> C[VerifyThumbs]
  B --> D[Text]
  D --> E[分章]
  D --> F[灰底與錄影封面]
  B -. 文章用到哪些檔 .-> C
  G[evidence-index] --> C
```

| 框 | 是什麼 |
|---|---|
| Verify 與 MobileVerify | 任務頁的驗證站（電腦與手機共用），與手機驗證關卡頁 |
| 證據全文 | 可標註時是 `AnnotatableText`，舊的輪次是 `Text` |
| VerifyThumbs | 現在的縮圖列。改成「其他截圖與錄影」 |
| Text | 控制台所有文章都經過它 |
| 分章 | 新的 rehype 外掛，只在證據全文開 |
| evidence-index | 現有的路由，回這一輪的檔案清單 |

「文章用到哪些檔」從畫出來的 DOM 讀，不另外解析一次 Markdown。畫面上有什麼就算什麼，所以只放連結的自然不算。也不用加套件。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/issues/9784.json` | 新增。停在驗證關卡的任務 | 1 |
| `seed/pulls/9793.json` | 新增。兩輪證據留言 | 1 |
| `seed/evidence/pr-9793/` | 新增。兩個 commit 資料夾的截圖與錄影 | 1 |
| `.factory/contract.json` | `preview.scenarios` 加一條 | 1 |
| `src/web/Text.tsx` | 圖片與錄影包灰底；`chapters` 開關 | 2、3 |
| `src/web/article-lightbox/ArticleVideo.tsx` | 新增。封面與 ▶ | 2 |
| `src/web/article-lightbox/media.module.css` | 新增。灰底與 ▶ 的樣式 | 2 |
| `src/web/actions/ArticleQuestion.tsx` | 分段畫的文章標出整篇的範圍 | 2 |
| `src/web/article-annotate/AnnotatableText.tsx` | 標出整篇的範圍；`TextProps` 多 `chapters` | 2、3 |
| `src/web/docs/rehypeEvidenceChapters.ts` | 新增。分章 | 3 |
| `src/web/docs/chapters.module.css` | 新增。框與收合那一行 | 3 |
| `src/web/task/stations/Verify.tsx` | 傳 `chapters`；順序對調 | 3、4 |
| `src/web/mobile/MobileVerify.tsx` | 傳 `chapters`；順序對調，改用 `VerifyThumbs` | 3、4 |
| `src/web/task/stations/VerifyThumbs.tsx` | 只列沒用到的、收合 | 4 |
| `src/web/task/stations/VerifyThumbs.module.css` | 新增 | 4 |
| `src/web/task/stations/useArticleFiles.ts` | 新增。讀文章用到哪些檔 | 4 |
| `src/web/updatelog/Thumbs.tsx` | 多一個「全部列出」的開關 | 4 |

每一支改到的元件，測試檔放在旁邊，跟著改。

## 6. Components & Interfaces

### 6.1 Boundary 1：預覽初始資料（Summary Only）

新增任務 #9784（開著、`fac-evidence`）與 PR #9793（開著、head 是 `f000002`）。PR 有兩則證據留言，舊的 `0f00001`、新的 `f000002`。兩則都用 `docs/evidence-article.md` 的六個標題，圖與錄影的路徑從 commit 資料夾開始。

| 資料夾 | 文章用到 | 文章沒用到 |
|---|---|---|
| `0f00001/` | 一張截圖 | 兩張截圖 |
| `f000002/` | 兩張截圖、一段錄影（`run1/`） | 至少四張截圖、一段錄影（`run1/`） |

新那一輪的資料夾名要排在舊的後面。初始資料沒有檔案時間，最新一輪是照名稱挑的。

新那一輪的文章裡，「待確認」有一張圖，「驗證紀錄」有幾行字。

截圖與錄影不新做。用 `python3` 從 `seed/evidence/pr-9533/` 與 `seed/evidence/pr-9532/` 複製現有的合成檔。

`.factory/contract.json` 的 `preview.scenarios` 加一條：

| 欄位 | 值 |
|---|---|
| `name` | `證據文章：分章、其他截圖與錄影、錄影封面` |
| `how` | seed 模式，開 `#/task/9784/verify`。手機開 `#/m/task/9784`。停在驗證關卡，最新一輪可標註。舊的輪次展開第 1 輪 |
| `from` | `specs/evidence-article-layout/` |

另外兩種情況現在就造得出來，不用新增：

| 情況 | 用哪一筆 |
|---|---|
| 文章全部用到 | `preview.scenarios` 的「文章裡的圖：各處接上」，#9780 |
| 檔案不在、舊文章 | `preview.scenarios` 的「stepper 2：驗證站停在看證據後合併」，#9132 |

### 6.2 Boundary 2：文章的圖片與錄影（Full Block）

**灰底。** `Text` 的 `img` 在 `ArticleMedia` 外面多包一層 `span`。圖片與錄影都包。「圖片未載入」的那一行不包。流程圖走 `code`，碰不到。

| 項目 | 值 |
|---|---|
| 灰底 | 亮色 `--mantine-color-gray-1`，暗色 `--mantine-color-dark-5`。跟原稿同色 |
| 寬度 | 貼著圖（`width: fit-content`、`max-width: 100%`、`box-sizing: border-box`）。小圖不放大 |
| 內距與圓角 | 內距 14px，外圓角 8px，圖 4px |
| 圖本身 | 沒有邊框、沒有陰影。選擇器要蓋得過 `.text img` |

**封面。** 新元件 `ArticleVideo` 取代 `Text` 裡直接寫的 `<video>`。

```ts
function ArticleVideo(props: { src: string; onError: () => void }): ReactNode;
```

| 畫面上的東西 | 從哪裡來 |
|---|---|
| 錄影 | `src`：`rewriteEvidenceSrc` 改寫過的位址（現有） |
| 封面 | 整篇第一個 `img[src^="/api/pulls/"]` 的 `src`。畫完從 DOM 讀 |
| ▶ 在不在 | 有封面，而且 `<video>` 還沒發出 `play` 事件 |

「整篇」是最外層帶 `data-article-root` 的祖先。`Text` 的 `div` 一定帶。分段畫的文章有兩處要在外層也帶：`AnnotatableText` 的文章容器、`ArticleQuestion` 不能標註時的那一層。

邊界條件：

- 文章沒有圖：不設 `poster`，不畫 ▶。跟現在一樣。
- 圖排在錄影後面：同一次畫面更新裡 DOM 都已經在，讀得到。
- 文章換了內容：封面跟著重讀。
- ▶ 是 `UnstyledButton`，`aria-label` 是「播放」。按了呼叫 `video.play()`。`video` 照舊帶 `controls`。
- 右上角的「放大」照舊。

### 6.3 Boundary 3：證據文章分章（Summary Only）

`rehypeEvidenceChapters` 只看文章最上層的標題。字是「待確認」的那一章包成一個 `div`，加藍色細框。字是「驗證紀錄」的那一章包成原生的 `details`，標題放進 `summary`，預設收合。一章從標題算起，到下一個同級或更高級的標題。找不到標題就什麼都不做。

`Text` 多一個 `chapters?: boolean`，預設不開。`Verify` 的兩處與 `MobileVerify` 的一處傳 `true`。`AnnotatableText` 的 `TextProps` 多收這一個。

收合的內容留在 DOM 裡，不卸掉。所以原本的標註照舊標得出來，選字、選句、`data-src` 都不用改。包起來的那一層沒有 `data-src`，原本的元素行號不變。

樣式照原稿：框用藍色（亮色 `--mantine-color-blue-7`，暗色 `--mantine-color-blue-4`）。收合那一行上緣一條線、灰字 15px、前面一個會轉的三角形、高 44px 以上。

### 6.4 Boundary 4：其他截圖與錄影（Full Block）

**順序。**

| 畫面 | 由上到下 |
|---|---|
| `Verify` | `PrLine`、證據全文、`VerifyThumbs`、決定按鈕 |
| `MobileVerify` | 頁首、每一個 PR 一段：證據全文、`VerifyThumbs`；之後照舊是風險說明、diff、合併 |

`MobileVerify` 不能標註時現在用 `EvidenceFiles`。改成一律用 `VerifyThumbs`，只有可標註時傳 `annotate`。`EvidenceFiles` 留給 `StationPanel`。

**文章用到哪些檔。**

```ts
// ref 掛在包住證據全文的那一層。回「<pull>/<path>」的集合。
function useArticleFiles(body: string | null): [ref: RefCallback<HTMLElement>, used: ReadonlySet<string>];
```

它在版面更新時讀那一層的 `img[src]` 與 `video[src]`，用現有的 `evidenceRefOf` 拆成 `pull` 與 `path`。只在 `body` 換了才重讀。這一輪沒有證據全文就是空集合。

**`VerifyThumbs`。** 多一個 `used?: ReadonlySet<string>`。

| 清單的狀態 | 畫什麼 |
|---|---|
| 還沒讀到、讀不到 | 什麼都不畫 |
| 空的 | 「檔案沒有留下來」，上緣一條線 |
| 沒用到的是 0 個 | 什麼都不畫 |
| 沒用到的是 N 個 | 收合的一行「其他截圖與錄影（N）」，原生的 `details` |

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 清單 | `EvidenceIndexResponse.files`（現有，含方案圖） |
| N | 清單裡不在 `used` 的個數。比對 `EvidenceRef` 的 `pull` 與 `path` |
| 縮圖 | `Thumbs`，傳 `all`：全部列出、換行，不收成「+N」 |
| 錄影的縮圖 | `EvidenceRef.poster`（現有） |

展開後截圖在前、錄影在後。前端照 `kind` 分兩堆，各自保留 server 的順序。光箱的 `items` 就是這一份排好的清單，所以只在這幾個之間切換。

標註照舊：最新一輪傳 `annotate`，舊的輪次不傳。

取清單的次數不變：每一個 PR 掛上來讀一次，舊的輪次照舊用 `cache`。

## 7. Data Models

沒有新的資料模型。`EvidenceRef` 與 `EvidenceIndexResponse` 不改。控制台照舊不存狀態。收合或展開只活在畫面上，重新打開就回到收合。

## 8. System Flows

```mermaid
sequenceDiagram
  participant V as Verify
  participant T as 證據全文
  participant L as VerifyThumbs
  participant S as server
  V->>T: 證據留言的內文
  V->>L: PR 編號與 commit
  L->>S: 取 evidence-index
  S-->>L: 這一輪的檔案清單
  T-->>V: 畫出來的圖與錄影位址
  V->>L: 用到的檔案
  L->>L: 清單減掉用到的
```

| 框 | 是什麼 |
|---|---|
| Verify | 手機驗證關卡頁走同一條 |
| 證據全文 | `Text`，可標註時外面是 `AnnotatableText` |
| VerifyThumbs | 「其他截圖與錄影」那一行 |
| server | 現有路由，不改 |

沒有新增或改到輪詢、計時器、路由。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 灰底 | 元件測試：圖與錄影外面有那一層；流程圖與「圖片未載入」沒有；任務內文、留言、規格各一例 |
| 封面與 ▶ | 元件測試：圖在錄影前與後、分段文章、沒有圖、按 ▶ 呼叫 `play`、播放後 ▶ 不見 |
| 分章 | 外掛測試：章的邊界、沒有標題、同名標題在引用裡不算、`data-src` 不變；沒開 `chapters` 輸出不變 |
| 收合與標註 | 元件測試：「驗證紀錄」裡的標註收合再展開還在 |
| 只列沒用到的 | 元件測試：全部用到、部分用到、只放連結、清單空、清單讀不到、沒有證據全文 |
| 順序 | `Verify` 與 `MobileVerify` 各一例，含兩個 PR |
| 請求次數 | 現有「舊輪收合再展開不再請求」照舊要過 |
| 樣子 | 驗證站在預覽看亮色、暗色、360 寬。情境見 6.1 |

## 10. Integration & Migration Notes

- 順序：Boundary 1 先。它只加初始資料，單獨合併 CI 是綠的。
- #2936 已經完成，PR 資訊那一列用現有的 `PrLine` 與手機頁首。
- 舊的證據文章沒有那兩個標題，照原樣顯示，不用轉換。
- 新增初始資料的任務會讓一些清單多一筆。比筆數的測試照 `docs/tech-spec.md` 從 `seed/` 讀。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| 灰底貼著圖，原稿的圖是撐滿欄寬 | 比欄寬的截圖兩者看起來一樣。比欄窄的不放大，避免糊掉 |
| 「驗證紀錄」裡的圖也算「文章用到」 | 它在文章裡，展開就看得到，不再列進最後一行 |
| 讀不到的圖仍算「用到」 | 文章裡已經有它的位置。清單裡的檔一定讀得到，實際上碰不到 |
| 封面用的第一張圖剛好讀不到 | 錄影沒有畫面可當封面，▶ 照樣在，播放不受影響 |
| Boundary 3、4 上線後、#2960 上線前，不變量 7 的字跟畫面對不上 | 子任務 3、4 的內文寫明這是已定的事（任務 #2949 問題 1 選 A），不算違反 |

沒有要廠主回答的題目。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | 4 |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7、2.8、2.9、2.10 | 4 |
| 3.1、3.2、3.3、3.4、3.5、3.6、3.7、3.8 | 3 |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8、4.9 | 2 |
| 5.1、5.2、5.4 | 4 |
| 5.3、5.5 | 3 |
| 6.1 | 3、4 |
| 6.2 | 2、3、4 |
| 6.3 | 2、3、4 |

Boundary 1 不對到驗收條件。它是 2、3、4 錄得到畫面的前提。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。各加各的預覽情境，名字不同 | 不用等 |
| #2793 | 不是，只是改同一個檔案。各加各的預覽情境，名字不同 | 不用等 |
| #2806 | 不是，只是改同一個檔案。各加各的預覽情境，名字不同 | 不用等 |
| #2826 | 不是，只是改同一個檔案。它加的是沒帶編號時找哪一個 PR，這一筆加的是分章開關、灰底與封面 | 不用等 |
| #2887 | 不是，只是改同一個檔案。它加的是查合併佇列時的提示與鎖住，這一筆改證據全文的順序 | 不用等 |
| #2918 | 不是，只是改同一個檔案。各加各的預覽情境，名字不同 | 不用等 |
| #2947 | 不是，只是改同一個檔案。它改現有的一條情境，這一筆加新的一條 | 不用等 |
| #2957 | 不是，只是改同一個檔案。各加各的預覽情境，名字不同 | 不用等 |
