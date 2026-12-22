# 技術設計 — owner-quote

## 1. Overview

控制台所有 Markdown 都經 `src/web/Text.tsx` 畫。這一筆在那裡加一個 remark 外掛，認出「最後一行是『—— 廠主，<出處>』」的引用，把記號行拿掉、出處記在引用上。`blockquote` 元件看到出處，就畫名牌列加原話；沒有就照舊。樣式寫在 `src/web/styles.css`。不加依賴、不碰資料、不碰 server。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 認記號、畫名牌列、明暗兩種主題、每一個用 `Text` 的地方自動生效 |
| Non-Goals | 改各站怎麼寫記號（腳手架 #310，已做完）；改 `docs/evidence-article.md`；改引用以外的內文；別人的引用換樣式 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 深度 |
|---|---|---|---|
| 1 | 名牌列 | 辨認記號的 remark 外掛、`Text` 的 `blockquote` 元件分支、`.text` 底下的樣式、測試 | Full Block |

只有一塊：外掛、元件、樣式缺一個都看不到成果，拆開沒有一塊單獨有意義。

## 4. Architecture

```mermaid
flowchart LR
  A[Markdown 文字] --> B[remarkGfm]
  B --> C[remarkOwnerQuote]
  C --> D[blockquote 元件]
  D -->|有出處| E[名牌列]
  D -->|沒有| F[一條線]
```

| 步驟 | 說明 |
|---|---|
| remarkOwnerQuote | 走訪語法樹的每一個引用，符合記號的就刪掉記號行，在引用上記 `data-owner` |
| blockquote 元件 | 讀 `data-owner`。有值畫名牌列，沒有值走原本的 `<blockquote>` |

外掛接在 `Text` 的四組外掛清單最後面，四組都加。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/docs/remarkOwnerQuote.ts` | 新增。外掛 |
| `src/web/docs/remarkOwnerQuote.test.ts` | 新增。外掛的單元測試 |
| `src/web/Text.tsx` | 改。外掛清單加它；`blockquote` 元件加名牌列分支；`lineMarks` 開著時的 `blockquote` 也要走同一個分支 |
| `src/web/styles.css` | 改。`.text` 底下加名牌列樣式 |
| `src/server/source/seed.ts` | 改。預覽的初始資料裡，至少一則任務內文或留言加一個帶記號的引用，與一個不帶記號的引用，驗證站才錄得到兩種長相。實作站先讀這支檔案找到內文資料放在哪，只加不改既有的字 |
| `src/web/Text.test.tsx` | 改。加畫面測試 |
| `src/web/markdownStyles.test.ts` | 改。加樣式測試 |

## 6. Components & Interfaces

### 6.1 remarkOwnerQuote（Full Block）

| 項目 | 規格 |
|---|---|
| 輸入 | mdast 樹 |
| 記號 | 引用的最後一個段落、其最後一行，以「—— 廠主，」開頭，後面接出處（去頭尾空白，不可為空） |
| 命中時 | 從那個段落刪掉最後一行（含前面的換行）。段落因此變空就整個拿掉。引用上設 `data.hProperties["data-owner"] = <出處>` |
| 沒有原話 | 刪掉記號行之後引用裡沒有任何內容，就**不動**這個引用（照舊一條線，驗收 1.6） |
| 巢狀引用 | 每一個引用各自判斷，只看自己的最後一個段落 |
| 不命中 | 樹不改。記號在中間、不是最後一行、前面不是「—— 廠主，」，都不命中 |
| 出處怎麼拿 | 記號行的第一個文字節點。記號行含連結或粗體等行內元素時，出處取純文字，其餘行內格式丟掉 |
| 副作用 | 無。純函式，不讀檔、不打請求 |

### 6.2 blockquote 元件（Full Block）

| 項目 | 規格 |
|---|---|
| 輸入 | react-markdown 傳來的 props，含 `data-owner` 與 `node` |
| 有 `data-owner` | 輸出 `<blockquote class="owner-quote" data-owner=…>`，裡面先放名牌列 `<div class="owner-quote-who">`（圓點、「廠主」、「·」、出處），再放原話 |
| 沒有 | 輸出與現在完全一樣的 `<blockquote>` |
| `lineMarks` 開著 | 兩種輸出都帶 `data-src`，與現在相同 |
| 出處當純文字放進去 | 不當 HTML、不當連結，避免終端使用者寫的字進到 DOM 裡成為標記 |
| 圓點 | 純樣式的 `::before`，螢幕報讀器只讀得到「廠主」與出處 |

畫面上每一個欄位從哪來：

| 欄位 | 從哪來 |
|---|---|
| 「廠主」 | 固定字串，寫在元件裡 |
| 出處 | 外掛從記號行取出，放在 `data-owner` |
| 原話 | 引用本來的子節點，不改 |

### 6.3 樣式（Summary Only）

名牌列的外框、淡藍底、字小一號、圓點，照 `docs/design/owner-quote/README.md`「樣子」那張表。顏色一律吃主題變數，不寫死色碼。明暗兩種主題同一份規則，底色與框線取主題的色階，兩種下都要能和背景分辨（驗收 2.1、2.2）。`.three-col-mid .text` 底下只准放尺寸（既有測試守著），所以名牌列不在那裡加顏色。先讀 `docs/design-system.md` 取用變數。

## 7. Data Models

沒有新資料。出處只活在畫面一次 render 裡，不存、不傳。

## 8. System Flows

一次 render：`Text` 把文字交給 Markdown，外掛走一遍語法樹，元件畫出來。

| | |
|---|---|
| 多久被叫一次 | 每次 `Text` 重畫。外掛在 `useMemo` 外，但它是模組層級的常數，不隨 render 重造 |
| 一次做多少事 | 走訪一份已經解析好的樹，每個引用看最後一個段落。不讀檔、不打請求、不加計時器 |

成本跟引用數成正比，沒有新的輪詢或請求，所以不需要請求預算測試。`components` 仍用 `useMemo`，不新增依賴參數，不會讓 DOM 重建、選字不會消失。

## 9. Testing Strategy

| 測試 | 檔案 | 驗什麼 |
|---|---|---|
| 外掛單元 | `remarkOwnerQuote.test.ts` | 命中、不命中、只有記號行、記號在中間、巢狀、出處前後有空白、記號行同段落有原話的最後一行 |
| 畫面 | `Text.test.tsx` | 命中時有名牌列且不出現記號行文字；沒命中維持 `<blockquote>`；`lineMarks` 兩種都帶 `data-src`；引用以外的內文輸出不變；出處含 `<script>` 之類的字當純文字 |
| 樣式 | `markdownStyles.test.ts` | `.text .owner-quote` 有框線與圓角；名牌列有 `background:`；沒有寫死色碼；既有「`.three-col-mid .text` 只留尺寸」仍過 |
| 每個用 `Text` 的地方 | `Text.test.tsx` | 以 `spec`、`shortPaths`、`taskLinks` 組合各跑一次，名牌列都出現 |

明暗兩種主題的實際長相由驗證站錄影證據看。

## 10. Integration & Migration Notes

只有一塊，一個 PR。上線後舊的內文自動生效，不需要搬資料。沒有記號的引用外觀不變。

## 11. Open Questions / Risks

| | |
|---|---|
| 工人寫的引用還沒統一帶記號 | 照 requirements 的採用建議：有記號的畫名牌列，沒有的照舊 |
| 記號行含行內格式 | 出處取純文字。罕見，退一步也只是少了格式 |
| 出處很長 | 名牌列內自動換行，不撐破外框。樣式要寫 `overflow-wrap` |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 | 6.1 記號與命中時；6.2 有 `data-owner` |
| 1.2 | 6.2 沒有 `data-owner`；6.1 不命中 |
| 1.3 | 6.1 命中時刪掉記號行 |
| 1.4 | 6.2 原話為本來的子節點；6.3 |
| 1.5 | 6.3 |
| 1.6 | 6.1 沒有原話 |
| 1.7 | 第 4 節：外掛清單四組都加；第 9 節最後一列 |
| 1.8 | 6.1 不命中時樹不改；6.2 沒有時輸出與現在一樣 |
| 2.1 | 6.3 |
| 2.2 | 6.3 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2377 | 不是，只是改同一個檔案 `src/web/styles.css`。我加的是 `.text .owner-quote` 一組，對方加的是 `.info-*` | 不用等 |
| #2378 | 不是，只是改同一個檔案 `src/web/styles.css`。對方加 `.info-facts` 與 chip | 不用等 |
| #2380 | 不是，只是改同一個檔案 `src/web/styles.css`。對方加 `.decided-*`、`.decision-row*` | 不用等 |
