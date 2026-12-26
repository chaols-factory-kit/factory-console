# 設計文件 — article-image-source

## 1. Overview

文章元件 `Text`（`src/web/Text.tsx`）現在只認自己收到的 `pull` 參數，沒傳就把每一張圖當成讀不到。任務內文、留言、待裁決的提問、規格頁的 `Text` 都沒傳。

做法是三件事：

1. 新增一個「這篇文章屬於哪一筆任務」的來源，由外層提供。
2. `Text` 在沒收到 `pull` 時，用來源裡「這一筆任務編號最大的 PR」代替。收到 `pull` 的（證據、風險說明、PR 內文）照舊。
3. 各處畫任務文字的外層包上來源。

載入、放大按鈕、光箱、擋外部網址，全部沿用 #2690 已經做好的，不改。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 任務內文、留言、待裁決的提問、規格頁用任務最新 PR 的證據資料夾載圖 | 載 GitHub 上貼的圖（見 requirements 不包含） |
| 電腦版與手機版一起 | 改光箱外觀與行為 |
| 還沒有 PR 照舊「圖片未載入」 | 新的 API、新的資料 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可以獨立完成嗎 |
|---|---|---|
| B1 來源與 Text 退而求其次 | 新增來源與「最新 PR」的算法；`Text` 沒收到 `pull` 時用它 | 是，不依賴別的 |
| B2 各處接上 | 任務頁、抽屜、各站、手機版、規格頁的外層提供來源 | 依賴 B1 |
| B3 預覽造情境 | 初始資料加一筆有 PR 的任務，內文、留言、提問、規格都引用證據圖，登記進 `preview.scenarios` | 是，不依賴別的；但要等 B2 才錄得到 |

## 4. Architecture

```mermaid
flowchart LR
  A[外層提供來源] --> B[Text]
  C[任務的 PR 清單] --> A
  B --> D{有收到 pull 嗎}
  D -- 有 --> E[用它]
  D -- 沒有 --> F[用來源的最新 PR]
  E --> G[改寫成證據位址]
  F --> G
  G --> H[ArticleMedia 光箱]
```

| 方塊 | 說明 |
|---|---|
| 外層提供來源 | 新。一個 React context，值是「這一篇屬於哪一筆任務」的最新 PR 編號，或沒有 |
| 任務的 PR 清單 | 現有。`Task.pulls`（`src/shared/model.ts`），已經在畫面上的任務資料裡 |
| Text | 現有。`rewriteEvidenceSrc(src, pull)` 一行不改 |
| ArticleMedia 光箱 | 現有，不改 |

## 5. File Structure Plan

| 檔案 | B | 動作 |
|---|---|---|
| `src/web/article-lightbox/pullSource.tsx` | B1 | 新增。`latestPullNumber`、`ArticlePullSource`（提供者）、`useArticlePull`、`TaskPullsProvider`（整個畫面的任務清單，給規格頁用） |
| `src/web/Text.tsx` | B1 | 改。`pull` 沒傳時用 `useArticlePull()` |
| `src/web/App.tsx` | B2 | 改。電腦版與手機版的外層都包 `TaskPullsProvider` |
| `src/web/task/TaskPage.tsx` | B2 | 改。任務頁外層包 `ArticlePullSource` |
| `src/web/taskDrawer/TaskDrawerContext.tsx` | B2 | 改。抽屜裡的任務外層包 `ArticlePullSource` |
| `src/web/line/LineView.tsx` | B2 | 改。站的面板外層包 `ArticlePullSource` |
| `src/web/detail/StationTabs.tsx` | B2 | 改。同上 |
| `src/web/mobile/MobileTask.tsx` | B2 | 改。手機任務頁 |
| `src/web/mobile/MobileAnswer.tsx` | B2 | 改。手機待裁決的提問與內文 |
| `src/web/mobile/MobileSpec.tsx` | B2 | 改。手機規格頁 |
| `src/web/docs/SpecDocs.tsx` | B2 | 改。用 `feature.issue` 對到任務，包 `ArticlePullSource` |
| `src/web/actions/ArticleQuestion.tsx` | B2 | 只查，不改：它在 B2 包好的外層裡 |
| `seed/` 底下現有的任務資料檔 | B3 | 改。實作站先看 `seed/` 現有任務怎麼放，照同一種放法，加一筆任務 |
| `.factory/contract.json` | B3 | 改 `preview.scenarios`，加一條 |

B2 的檔案清單是起點。實作站照「畫任務文字的 `Text` 有沒有被包到」查，多出來的外層一起包，在 PR 內文列出。

## 6. Components & Interfaces

### B1 來源與 Text 退而求其次 — Full Block

```ts
latestPullNumber(pulls: ReadonlyArray<{ number: number }>): number | undefined
```

回編號最大的那一個，不論 `state`。沒有 PR 回 `undefined`。

```ts
<ArticlePullSource pulls={Task["pulls"] | undefined}>   // 提供 latestPullNumber(pulls)
<ArticlePullSource issue={number | null}>               // 用 TaskPullsProvider 查那一筆任務的 pulls
useArticlePull(): number | undefined
```

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 這一筆任務的 PR 清單 | 既有 `Task.pulls`，任務頁、抽屜、各站、手機版手上都已經有 `task` |
| 規格頁對應的任務 | 既有 `SpecFeature.issue`；對到的任務從 `TaskPullsProvider` 查，沒有 `Map` 就掃 `tasks` |
| 整個畫面的任務清單 | 既有 App 的 `pageTasks`（`src/web/App.tsx`），不新增 API |

規則：

| 規則 | 內容 |
|---|---|
| 優先順序 | `Text` 收到 `pull` 就用它；沒有才用 `useArticlePull()`。證據、風險說明、PR 內文都傳 `pull`，所以不被取代（R1.5） |
| 巢狀 | 最內層的來源蓋過外層。外層沒有 PR 而內層有，用內層 |
| 沒有 PR | 值是 `undefined`，`rewriteEvidenceSrc` 回 `null`，照舊顯示「圖片未載入」，沒有放大鈕（R1.4） |
| 規格頁對不到任務 | `issue` 是 `null` 或查不到任務，值是 `undefined`（R2.5） |
| 值的穩定 | 提供的是一個數字，不是物件。輪詢重畫時數字沒變，`Text` 的 `components` 不重造（沿用 `Text.tsx` 現有的 `useMemo` 依賴 `pull`） |
| 外部網址、`//`、`/` 開頭、`..`、反斜線 | 已經由 `rewriteEvidenceSrc` 擋下，不改（R4.2、R4.3） |
| 不對外網路 | 載圖只會變成 `/api/pulls/N/evidence/…`，這一筆沒有新的請求路徑（R4.4） |

### B2 各處接上 — Summary Only

每個畫任務文字的外層，用手上的 `task.pulls` 包一層 `ArticlePullSource`。原則是包在「一整個任務的內容」外面，不是一個一個 `Text` 加參數，所以以後新增的地方不用記得傳（跟 #2690 的 R2.2 同一個想法）。

規格頁用 `issue` 版。`SpecDocs` 在任務頁規格站、手機規格頁、更新日誌詳情三處被用，三處都經過它，所以只在 `SpecDocs` 裡包。

### B3 預覽造情境 — Summary Only

初始資料加一筆有 PR 的任務：內文、一則留言、一則待裁決的提問、一份規格各引用該 PR 證據資料夾裡現有的截圖；另有一張不存在的圖；再加一筆還沒有 PR 的任務，內文引用同樣的圖。登記的情境名稱：「文章裡的圖：任務內文與留言」，`how` 寫開哪一個網址、點哪裡、手機網址。

寫之前查過（4.5）：`preview.scenarios` 有「文章裡的圖：各處接上」，但它自己寫明任務內文、留言、規格頁沒有圖可錄，所以沒有現成情境。畫面從 `seed/` 的任務資料與 `seed/evidence/pr-*/` 讀，改這些資料畫面真的會變，所以只改初始資料，不改預覽專用的程式。

## 7. Data Models

沒有持久資料，沒有新的 API，沒有新的型別放進 `src/shared/`。

| 型別 | 在哪 | 說明 |
|---|---|---|
| `number \| undefined` | `pullSource.tsx` 的 context | 這一篇文章用哪一個 PR 的證據資料夾 |

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 任務頁等外層
  participant S as 來源
  participant T as Text
  participant E as 證據讀取
  P->>S: 任務的 PR 清單
  S->>S: 取編號最大的
  T->>S: 沒收到 pull，問來源
  S-->>T: PR 編號或沒有
  T->>E: 圖改寫成 /api/pulls/N/evidence/
  E-->>T: 讀得到就放大鈕，讀不到就壞圖
```

| 流程 | 多久一次 | 一次做多少事 |
|---|---|---|
| 算最新 PR | 每次外層畫一次（輪詢重畫時） | 掃一個任務的 PR 清單取最大值，通常不到十筆 |
| 規格頁查任務 | 每次規格頁畫一次 | 在任務清單裡找一個編號。清單用 `Map` 查，一次一筆，不是每個 `Text` 各查一次 |

沒有新的輪詢、計時器、路由，沒有新的請求；圖的請求走既有的證據讀取。所以不排請求預算測試（4.6）。

## 9. Testing Strategy

| 層 | 測什麼 | 對到 |
|---|---|---|
| 單元 | `latestPullNumber`：多個取最大、開著與合併與關掉不影響、空的回 `undefined` | R1.3 |
| 元件 | `Text` 不傳 `pull`、外層有來源：圖載成 `/api/pulls/N/evidence/…`，有放大鈕 | R1.1、R1.2、R3.2 |
| 元件 | `Text` 傳了 `pull`、外層來源是別的號碼：用傳的那個 | R1.5 |
| 元件 | 來源沒有 PR：顯示「圖片未載入」，沒有放大鈕 | R1.4 |
| 元件 | 外部網址、`//`、`/` 開頭、含 `..`、反斜線：不載入，顯示「圖片未載入」 | R4.2、R4.3 |
| 元件 | 圖載入失敗：壞圖，沒有放大鈕 | R4.1 |
| 元件 | 點圖開光箱；兩張以上有切換與側欄 | R3.1、R3.3 |
| 元件 | 任務內文、留言、待裁決的提問、規格頁各一次（電腦版與手機版） | R2.1–R2.4 |
| 元件 | `SpecDocs` `issue` 是 `null` 或對不到任務 | R2.5 |
| 元件 | 手機寬度開光箱沿用現有做法 | R3.4 |
| 元件 | 整個 `src/` 沒有新的外部請求位址（沿用現有靜態檢查，沒有就查 `fetch` 呼叫只指向 `/api/`） | R4.4 |
| 驗證站證據 | 預覽的情境「文章裡的圖：任務內文與留言」：內文、留言、待裁決的提問、規格頁，各點圖開光箱；沒有 PR 的那一筆顯示「圖片未載入」；手機寬度各看一次 | R1–R4 |

## 10. Integration & Migration Notes

順序：B1 與 B3 可以並行；B2 等 B1。

每一筆合併後 CI 都是綠的：B1 只在 `pull` 沒傳時才改行為，而沒人提供來源時值是 `undefined`，跟現在一樣；B2 之前沒有人提供來源；B3 只加資料與情境。B3 的情境在 B2 合併前錄不到，所以 B3 的驗證站證據項目寫在 B2 之後的那一筆（見 tasks）。

沒有資料搬移，沒有設定，上線後立刻有效。

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| 已關掉任務的精簡版（`slim`）可能不帶 `pulls` | 實作站先查 `mergeSlim` 與 `Task.pulls` 在精簡版有沒有。沒有的話，那種任務退成「圖片未載入」，並在 PR 內文寫明；不為這個新增 API |
| 最新 PR 的證據資料夾沒有那一張圖（圖在較早的 PR） | 照規格：只用編號最大的，讀不到就是壞圖（R4.1）。不往前找 |
| 某處畫任務文字的外層漏包 | B2 的完成狀態要求列出所有 `Text` 呼叫端的檢查結果；漏的會顯示「圖片未載入」，不會壞 |

沒有還沒決定的事。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| R1.1 任務內文載圖與影片 | B1、B2 |
| R1.2 留言載圖與影片 | B1、B2 |
| R1.3 只用編號最大的 PR | B1 |
| R1.4 沒有 PR 照舊 | B1 |
| R1.5 已帶 PR 編號的不被取代 | B1 |
| R2.1 任務內文，電腦與手機 | B2 |
| R2.2 留言，電腦與手機 | B2 |
| R2.3 待裁決的提問，電腦與手機 | B2 |
| R2.4 規格頁 | B2 |
| R2.5 規格頁對不到任務 | B1、B2 |
| R3.1 點圖開光箱 | B1 |
| R3.2 放大按鈕 | B1 |
| R3.3 兩張以上切換與側欄 | B1 |
| R3.4 手機用現有做法 | B2 |
| R4.1 讀不到顯示壞圖 | B1 |
| R4.2 外部網址等不載入 | B1 |
| R4.3 `..`、反斜線不載入 | B1 |
| R4.4 不對外網路 | B1 |
| 預覽情境（支撐驗證站證據） | B3 |

B3 沒有對到驗收條件：它是證據的前提（驗證站要有東西可以錄），不是需求。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/App.tsx`），加的是不同的情境與不同的東西（這一筆在 `App.tsx` 加提供者，對方是把清單交給判放手） | 不用等 |
| #2877 browser-tab-product | 不是，只是改同一個檔案（`src/web/App.tsx`），加的是不同的東西 | 不用等 |
