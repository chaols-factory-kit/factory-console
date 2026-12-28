# 設計文件 — design-preview-open

## 1. Overview

改 `specs/design-folder-preview/` 的延伸。任務頁的設計稿區現在每一列都收著。這一筆改四件事：第一個資料夾與它的 `README.md` 進頁面就打開；整條都能點；打開後的內容是灰底；資料夾與檔案那一條貼在頂端。

全部在畫面這一側。讀取路由與讀取來源不改。另外補預覽的初始資料，驗證站才錄得到。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 照原稿 `docs/design/design-preview-open/` | 打開第一個資料夾以外的東西 |
| 電腦版、手機版、抽屜裡的任務頁一起改 | 改讀取路由、讀取來源、路徑解析 |
| 收起來的狀態記到離開這一筆為止 | 存進瀏覽器或伺服器 |
| 補初始資料與預覽情境 | 改任務內文、規格、證據的樣式 |
| 只在內文那一步讓手機外殼貼得住 | 改手機頂端那一條與目錄按鈕現在的行為 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 深度 | 依賴 |
|---|---|---|---|---|
| 1 | 預覽內容 | 初始資料與預覽情境登記 | Summary Only | 無 |
| 2 | 打開與點擊 | 自動打開、記住收合、整條能點 | Full Block | 預覽內容 |
| 3 | 灰底與貼在頂端 | 灰底、貼住的列、收合後的捲動、手機外殼 | Full Block | 打開與點擊 |

依序做。2 與 3 改同一支元件，不並行。

## 4. Architecture

```mermaid
flowchart LR
  A[任務頁 內文那一步] --> B[DesignPreview]
  M[記住收起的路徑] --> B
  B --> C[第一個資料夾列]
  C -->|掛上就讀| D[api design-dir]
  C --> E[README 列]
  E -->|掛上就讀| F[api design-file]
```

| 節點 | 說明 |
|---|---|
| 記住收起的路徑 | 放在任務頁那一層。換步驟時設計稿區會卸掉，這份記錄不會 |
| 第一個資料夾列 | 內文順序裡第一個合格的資料夾 |
| README 列 | 那一層的清單讀到、裡面有 `README.md` 才自動打開 |

資安：不新增路由、不新增憑證出口。讀取照舊只認 `docs/design/` 底下。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `seed/issues/9116.json` | 新增。第一個資料夾有 `README.md` 的任務 | 1 |
| `seed/issues/9117.json` | 新增。第一個資料夾讀取失敗的任務 | 1 |
| `seed/design/open-demo/README.md` | 新增。長文件 | 1 |
| `seed/design/open-demo/mock.html` | 新增 | 1 |
| `seed/design/open-demo/shot.svg` | 新增 | 1 |
| `seed/design/open-demo/inner/long.md` | 新增。長文件 | 1 |
| `.factory/contract.json` | 改。`preview.scenarios` 加一條 | 1 |
| `src/web/task/design/designClosed.ts` | 新增。記住收起路徑的 context | 2 |
| `src/web/task/design/DesignPreview.tsx` | 改。自動打開、整條能點、收合後捲動 | 2、3 |
| `src/web/task/design/DesignPreview.module.css` | 改。整條按鈕、灰底、貼住 | 2、3 |
| `src/web/task/design/DesignPreview.test.tsx` | 改 | 2、3 |
| `src/web/task/TaskPage.tsx` | 改。提供記錄 | 2 |
| `src/web/mobile/MobileTask.tsx` | 改。提供記錄 | 2 |
| `src/web/task/design/collapseStuck.ts` | 新增。收合貼住的列之後捲回原位 | 3 |
| `src/web/task/design/collapseStuck.test.ts` | 新增 | 3 |
| `src/web/task/design/designPreviewCss.test.ts` | 新增。檢查樣式規則 | 3 |
| `src/web/mobile/mobile.css` | 改。內文那一步的外殼 | 3 |

## 6. Components & Interfaces

### 6.1 預覽內容（Summary Only）

讓驗證站看得到每一種情況。

| 任務 | 內文的設計稿那一節 | 看得到什麼 |
|---|---|---|
| `#9116`（新） | 依序：`docs/design/open-demo/`、`docs/design/seed-demo/`、單一檔案 `docs/design/open-demo/inner/long.md` | 有 `README.md`、多個資料夾、單一檔案、內層、貼在頂端 |
| `#9117`（新） | `docs/design/seed-fail/folder/` | 自動打開的資料夾讀取失敗 |
| `#9113`（現有，不改） | 第一個資料夾是 `docs/design/seed-demo/`，前面排著單一檔案 | 沒有 `README.md` |

兩筆新任務跟 `#9113` 一樣是已關的任務。`#9117` 的內文寫一次 `#9116`，按它可以開抽屜。`#9116` 的內文至少三個標題，目錄按鈕才會出現；內文要長到可以捲。

`open-demo/README.md` 至少三個畫面高，裡面有標題、行內程式碼、程式碼區塊、6 欄表格、引用。`inner/long.md` 至少兩個畫面高。

登記的情境名稱定為 **設計稿預設打開**。

### 6.2 打開與點擊（Full Block）

#### 記住收起的路徑

```
DesignClosedContext: Context<Set<string> | null>
useDesignClosed(): Set<string>   // 沒有 context 時回元件自己的一份
```

| 誰提供 | 活多久 |
|---|---|
| `TaskPage.tsx` 的 `TaskPageBody` | 它以任務編號重掛。離開這一筆就丟掉 |
| `MobileTask.tsx` 的 `TaskBody` | 同上 |

集合裡是「廠主收起來的、本來會自動打開的路徑」。收起時加入，再打開時拿掉。其他列不記，照現在。

#### 哪一列自動打開

```
autoFolder = paths.find(p => designKind(p) === "folder" && isDesignPath(p))
```

`Row` 多一個 `auto?: boolean`。

| 列 | `auto` 什麼時候是真 |
|---|---|
| 頂層列 | 路徑等於 `autoFolder` |
| 子列 | 上層是那一個自動打開的資料夾，且 `entry.type === "file"`、`entry.name === "README.md"` |
| 其他 | 否 |

| 時間點 | 行為 |
|---|---|
| 列掛上 | 打開的初始值是 `auto && !closed.has(path)`。打開就開始讀，一列一次 |
| 使用者按那一條 | 照現在切換。`auto` 的列同時更新集合 |
| 重試讀到清單 | 子列這時才掛上，`README.md` 照上表打開 |
| 輪詢帶來新內文 | 已經掛上的列不重設 |

讀取中、讀取失敗、尚未合併沿用現有的畫法。這幾個讀取不登記「這一欄還在讀」，任務頁其他內容不等它。

#### 整條能點

| 列 | 那一條是什麼 |
|---|---|
| 資料夾、可以預覽的檔案 | 一整個按鈕，裡面是箭頭、路徑、標籤 |
| 不能預覽、路徑不在設計稿資料夾 | 照舊不是按鈕 |
| 連結 | 照舊是連結 |

按鈕寬度撐滿、字靠左，留鍵盤聚焦的外框。`data-design-toggle` 與 `aria-expanded` 移到這個按鈕上。`aria-label` 是「展開」或「收合」加上那一列顯示的字。

高度用一個 CSS 變數 `--head-h`：電腦 38px；寬 600px 以下與手機外殼裡 44px。

#### 畫面上的欄位從哪裡來

| 欄位 | 來源 |
|---|---|
| 資料夾與檔案路徑 | `parseDesignPaths(task.body)`，現有 |
| 子列名稱與種類 | `DesignDirResponse.entries` 的 `name`、`type`，現有 |
| 標籤與檔案數 | 現有的 `KIND_LABEL` 與 `entries` |
| `README.md` 內容 | `/api/design-file`，現有 |
| 收起的路徑 | `DesignClosedContext`，新增（`designClosed.ts`） |

### 6.3 灰底與貼在頂端（Full Block）

#### 灰底

只有內容畫出來了才是灰底。

| 種類 | 什麼時候灰底 |
|---|---|
| 文件 | 讀到了 |
| 圖片 | 圖正常畫著 |
| 網頁 | 拿到預覽的來源，框與下面那行小字一起 |
| 讀取中、讀取失敗、尚未合併、沒有設計稿預覽 | 不加，照現在 |
| 資料夾、檔案那一條 | 不加 |

| 項目 | 規則 |
|---|---|
| 底色 | `--mantine-color-default-hover` |
| 留白 | 上下 16px、左右 20px。寬 600px 以下四邊 12px |
| 行內程式碼與程式碼區塊 | 底色換成 `--mantine-color-body` |
| 灰色小字 | 灰底裡改 `--mantine-color-dimmed`：亮色用 `gray-7`，深色用 `dark-1` |
| 深色的框線 | 灰底裡改 `--mantine-color-default-border` 為 `dark-3`，表格的線才看得見 |
| 圖片與網頁框裡面 | 不動 |

顏色全部用 Mantine 的變數，不寫色碼。

#### 貼在頂端

設計稿區加 `isolation: isolate`。裡面的層級不跟目錄按鈕、決定列比，整區一律在它們下面。

| 項目 | 規則 |
|---|---|
| 哪些貼 | 打開中的那一條 |
| 貼的位置 | `top: calc(var(--sticky-base) + var(--head-h) * var(--depth))` |
| 層級 | `z-index: calc(100 - var(--depth))`，外層蓋內層 |
| 高度 | 固定 `--head-h`，上下兩條中間不留縫 |
| 底色 | `--mantine-color-body`，不透 |
| 分隔線 | 打開中的那一條畫下框線；檔案內容不再畫上框線 |
| 放開 | 靠列自己當範圍。捲過那一列，那一條跟著離開 |

`--sticky-base` 預設 0。抽屜裡的任務頁自己捲，而且有 12px 內距，那裡設成 `-12px`。偏移量要在真瀏覽器量，原則是那一條貼在標頭正下方，上面不露出捲過的內容。

灰底裡的標題加 `scroll-margin-top: calc(var(--sticky-base) + var(--head-h) * (var(--depth) + 1))`。按目錄跳過去時，標題不會藏在貼住的列下面。

#### 目錄按鈕

```
.reading-toc-float ~ 設計稿區 { padding-right: 44px }
```

跟任務內文現在的留白一樣。按鈕與貼住的列左右錯開，誰都不蓋誰。

#### 收合貼住的列

```
measureStuck(row, head): { scroller, line } | null   // 收合之前量
restoreRow(row, anchor): void                        // 收合畫完之後捲
```

| 步驟 | 做什麼 |
|---|---|
| 找捲動的那一層 | 往上找第一個直向可捲、而且內容比它高的。找不到就是整個視窗 |
| `line` | 那一層的上緣，加它的上內距，加這一條的 `top` |
| 有沒有貼住 | 列的上緣比 `line` 高超過 1px |
| 貼住才做 | 收合畫完後，捲動 `列的上緣 - line` |
| 沒貼住 | 什麼都不做 |

捲完之後那一條留在原位，下一個檔案緊接在下面。

#### 手機外殼

`.m-shell` 的 `overflow-x: hidden` 讓它自己變成捲動的範圍，裡面的 `sticky` 不會作用。這是照 CSS 規則推的，沒有在真瀏覽器量過。

只在畫面上有設計稿區時改，也就是內文那一步：

| 選到誰 | 改成 | 為什麼 |
|---|---|---|
| 有設計稿區的 `.m-shell` | `overflow-x: clip` | 照樣不橫向捲，但 `sticky` 作用得了 |
| 它的 `.m-header` | `position: relative` | 不改的話，頂端那一條會跟著開始固定。現在它跟著頁面捲走 |
| 它的 `.reading-toc-float` | `position: relative; top: 0` | 同上，手機的目錄按鈕維持現在的行為 |

所以手機上 `--sticky-base` 是 0。貼住的時候頂端那一條已經捲走，兩邊不重疊。原本的 `.m-shell` 規則不改。

#### 畫面上的欄位從哪裡來

沒有新的欄位。深度是 `Row` 現有的 `depth` 與 `--depth`。

## 7. Data Models

沒有改。收起的路徑只在記憶體裡。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant P as 任務頁
  participant S as 控制台 server
  U->>P: 打開內文那一步
  P->>P: 先畫內文與各列
  P->>S: 讀第一個資料夾
  S-->>P: 清單
  P->>S: 讀 README
  S-->>P: 內容
  U->>P: 捲到一半按收合
  P->>P: 收合並捲回原位
```

**多久被叫一次 × 一次多貴：**

| 項目 | 多久一次 | 一次做多少 |
|---|---|---|
| 讀資料夾 | 內文那一步每畫出來一次，換步驟再回來算一次。收起過的不讀 | 一次條件式 GitHub 請求 |
| 讀 `README.md` | 同上。收起資料夾再打開，也讀一次 | 一次條件式 GitHub 請求 |
| 任務頁輪詢重畫 | 照現有輪詢 | 0 次讀取 |
| 收合時量位置 | 按一下一次 | 量兩個元素 |

沒有新增輪詢、計時器、捲動監聽。貼住全靠 CSS。

## 9. Testing Strategy

測試環境算不出版面，所以分兩半。

**測試看得到的（實作站）**

| 要驗什麼 | 在哪 | 對到 |
|---|---|---|
| 第一個資料夾與 `README.md` 打開，其他收著 | `DesignPreview.test.tsx` | R1.1 到 R1.3、R1.6、R1.7 |
| 沒有 `README.md`、單一檔案、前面排著單一檔案 | 同上 | R1.4、R1.5 |
| 收起後卸掉再掛（同一份記錄）不打開；換一份記錄又打開 | 同上 | R2 |
| 讀取中、失敗、尚未合併、重試後打開 `README.md` | 同上 | R3 |
| 按那一條的路徑與標籤也能開收；不能預覽的沒有按鈕 | 同上 | R6.1、R6.4 |
| **請求預算**：3 個資料夾列，掛上時剛好 1 次列清單加 1 次讀檔；重畫不增加；收起過再掛是 0 次 | 同上，數 `fetch`，寫死上限 | R1.8 |
| 只有內容畫出來才掛灰底的 class | 同上 | R4.1、R4.2 |
| 灰底、貼住、手機外殼的樣式規則都在 | `designPreviewCss.test.ts` | R4、R5、R6.3 |
| 貼住與沒貼住時捲多少 | `collapseStuck.test.ts`，假的位置 | R5.7、R5.8 |

`specs/design-folder-preview/design.md` 第 9 節的「沒點時 0 次讀取」不再成立。現有的那一條測試照上面的預算改。

**要真瀏覽器的（驗證站）**

情境都是「設計稿預設打開」。

| 視窗 | 看什麼 |
|---|---|
| 1920 × 1080，亮色與深色 | `#/task/9116/body` 進頁面就打開。灰底與留白。文件、圖片、網頁三種。表格、程式碼、小字看得清楚 |
| 同上 | 捲到 `README.md` 一半，兩條貼住；按收合，下一個檔案緊接在下面。內層資料夾疊三條。捲過尾端跟著離開 |
| 同上 | 目錄按鈕跟貼住的列不重疊；按目錄跳到的標題看得到 |
| 360 寬手機 | `#/m/task/9116` 的內文。貼得住、整頁不左右捲、頂端那一條與底部分頁列照舊 |
| 抽屜 | `#/task/9117/body` 按內文的 `#9116`。抽屜裡那一條貼在抽屜標頭正下方 |
| 1920 × 1080 | `#/task/9113/body` 只列檔案。`#/task/9117/body` 寫「讀取失敗」與「重試」，其他內容照常 |

## 10. Integration & Migration Notes

| 順序 | 合併後看得到什麼 |
|---|---|
| 1 預覽內容 | 只有預覽多兩筆任務。生產不變 |
| 2 打開與點擊 | 進頁面就打開。還沒有灰底，不貼頂 |
| 3 灰底與貼在頂端 | 全部到位 |

沒有資料遷移。退回就是退回那一個 PR。

## 11. Open Questions / Risks

| 事情 | 說明 | 目前做法 |
|---|---|---|
| 手機頂端那一條 | 照 CSS 規則推，它現在不固定。沒有量過 | 照現在的行為，不讓它開始固定。想要它固定是另一件事 |
| 舊版 Safari | 16 以前不認 `overflow-x: clip` | 那裡手機貼不住，其他照常 |
| 抽屜的 12px | 偏移量跟抽屜的內距綁在一起 | 抽屜內距改了要一起改 |
| 窄視窗的「資訊」鈕 | 電腦版中間欄 900px 以下，固定在視窗右上角的那顆鈕會壓到貼住列的右端。它現在也壓著內文 | 不處理。整條其他地方照樣能點 |
| 目錄多出標題 | `README.md` 預設打開，它的標題進目錄。現在手動打開也是這樣 | 不處理 |
| 內層很深 | 每一層貼住都佔一條高度 | 不設上限。設計稿資料夾很少超過兩層 |
| 資料夾收起再打開 | `README.md` 重讀一次 | 條件式請求，沒變不耗額度 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 做法 |
|---|---|---|
| 1.1 | 打開與點擊 | `autoFolder` |
| 1.2 | 打開與點擊 | 子列 `auto` |
| 1.3 | 打開與點擊 | 其他子列 `auto` 是假 |
| 1.4 | 打開與點擊、預覽內容 | 沒有符合的子列。`#9113` |
| 1.5 | 打開與點擊 | `autoFolder` 只找資料夾 |
| 1.6 | 打開與點擊、預覽內容 | 只有一個 `autoFolder` |
| 1.7 | 打開與點擊 | 內層資料夾 `auto` 是假 |
| 1.8 | 打開與點擊 | 打開才讀 |
| 1.9 | 打開與點擊 | 內容不設高度上限 |
| 2.1 | 打開與點擊 | 照現在切換 |
| 2.2 | 打開與點擊 | 收起的集合 |
| 2.3 | 打開與點擊 | 收起的集合 |
| 3.1 | 打開與點擊 | 現有的佔位 |
| 3.2 | 打開與點擊、預覽內容 | 現有的畫法。`#9117` |
| 3.3 | 打開與點擊 | 現有的畫法 |
| 3.4 | 打開與點擊 | 掛上後才讀，不登記欄位忙碌 |
| 3.5 | 打開與點擊 | 重試後子列掛上 |
| 4.1 | 灰底與貼在頂端 | 灰底那張表 |
| 4.2 | 灰底與貼在頂端 | 列與資料夾不加 |
| 4.3 | 灰底與貼在頂端 | 底色變數 |
| 4.4 | 灰底與貼在頂端 | 電腦留白 |
| 4.5 | 灰底與貼在頂端 | 手機留白 |
| 4.6 | 灰底與貼在頂端 | 框與圖裡面不動 |
| 4.7 | 灰底與貼在頂端 | 程式碼底色 |
| 4.8 | 灰底與貼在頂端 | 灰色小字與框線 |
| 5.1 | 灰底與貼在頂端 | `top` |
| 5.2 | 灰底與貼在頂端 | `top` 加深度 |
| 5.3 | 灰底與貼在頂端 | 深度 0 只有一條 |
| 5.4 | 灰底與貼在頂端 | 深度遞增 |
| 5.5 | 灰底與貼在頂端 | 列當範圍 |
| 5.6 | 灰底與貼在頂端 | 不透的底色與固定高度 |
| 5.7 | 灰底與貼在頂端 | 收合貼住的列 |
| 5.8 | 灰底與貼在頂端 | 收合貼住的列 |
| 5.9 | 灰底與貼在頂端 | `isolation`、目錄留白、手機 `--sticky-base` |
| 5.10 | 灰底與貼在頂端 | 同上 |
| 5.11 | 灰底與貼在頂端 | 手機外殼 |
| 6.1 | 打開與點擊 | 整條按鈕 |
| 6.2 | 打開與點擊、灰底與貼在頂端 | 貼住的就是那個按鈕 |
| 6.3 | 打開與點擊 | `--head-h` 44px |
| 6.4 | 打開與點擊 | 不能預覽的不是按鈕 |
| 7.1 | 打開與點擊、灰底與貼在頂端 | 同一支元件 |
| 7.2 | 灰底與貼在頂端 | `overflow-x: clip` 與現有截斷 |
| 8.1 | 灰底與貼在頂端 | 灰底不限寬，寬表格在自己裡面捲。後合併的那一筆驗 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3068 article-wide-blocks | 目錄按鈕的 44px 是同一件事：它讓按鈕後面的每一個元素留白，設計稿區也在內。其他只是改同一個檔案（`src/web/task/TaskPage.tsx`、`.factory/contract.json`） | 不用等。兩邊數值一樣，疊起來不加倍。#3068 先合併的話，這一筆不用另寫那一條 |
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與它自己的情境，這一筆只加一條情境 | 不用等 |
| #3061 station-drawer-card | 不是，只是改同一個檔案（`.factory/contract.json`）。各加各的情境，名稱不同 | 不用等 |
| #3071 spec-criteria-table | 不是，只是改同一個檔案（`.factory/contract.json`）。各加各的情境 | 不用等 |
| #3076 task-split-order | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/TaskPage.tsx`）。它把 `relations` 傳給規格站，這一筆在任務頁那一層提供收起的記錄 | 不用等 |
| #3079 drawer-run-position | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/TaskPage.tsx`、`src/web/mobile/MobileTask.tsx`）。它加定位畫面，這一筆只提供收起的記錄 | 不用等 |
