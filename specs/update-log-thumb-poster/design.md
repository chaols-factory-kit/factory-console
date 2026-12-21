# 技術設計 — update-log-thumb-poster

## 1. Overview

錄影縮圖現在是 `<video preload="none">`，沒有任何地方載入它，格子是空的。播放記號的三角形用 `data:` 內嵌圖片畫，被回應的 `Content-Security-Policy`（`img-src 'self' blob:`，見 `src/server/guard.ts`）擋掉，只剩圓底。這一次：

- 伺服器替每一段錄影找出同資料夾排序最前的截圖，帶在證據項目的 `poster` 欄位裡。
- 縮圖遇到錄影，有 `poster` 就畫那張截圖，沒有就只畫灰底。不再畫 `<video>`。
- 播放記號的三角形改用樣式（`clip-path`）畫，不用 `data:` 圖片。安全標頭不動。

推論已確認：`guard.ts` 的 `img-src` 沒有 `data:`，CSS 背景圖也受它管，所以 `.ul-thumb.play::after` 的內嵌 SVG 載不進來。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 兩處（更新日誌、任務頁驗證那一步）同一套規則 | 讓每段錄影都有截圖（腳手架 #305） |
| 沒有截圖只放播放記號 | 從錄影取一格、載入錄影 |
| 三角形用樣式畫 | 放寬 `Content-Security-Policy` |
| 格子大小、間距、`+N`、燈箱不動 | 新增 API 路由、按鈕 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 找截圖 | 伺服器算出每段錄影的 `poster`，兩條路（更新日誌、證據清單）都帶出去 |
| 2 | 縮圖畫法 | 縮圖用 `poster` 或灰底，三角形改用樣式畫。兩處共用同一個元件 |

順序：2 等 1（要用 1 新增的 `poster` 欄位與型別）。1 單獨合併時欄位是選填，CI 照綠。

## 4. Architecture

```mermaid
flowchart LR
  A[證據檔清單] --> B[posterFor]
  B --> C[pickEvidence 更新日誌]
  B --> D[toEvidenceIndex 任務頁]
  C --> E[EvidenceRef.poster]
  D --> F[files.poster]
  E --> G[Thumb]
  F --> H[VerifyThumbs 轉成 EvidenceRef] --> G
```

| 步驟 | 說明 |
|---|---|
| A→B | 同一個 commit 資料夾那一輪的檔案（`latestRound`） |
| B | 純函式，兩條路共用，是「兩處同一組規則」的來源 |
| G | `Thumb` 只看 `kind` 與 `poster`，不看是哪一頁 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/server/evidence/layout.ts` | 加 `posterFor` | 1 |
| `src/server/update-log/pick-evidence.ts` | 錄影項目帶 `poster` | 1 |
| `src/server/routes/read.ts` | `toEvidenceIndex` 錄影項目帶 `poster` | 1 |
| `src/shared/update-log.ts` | `EvidenceRef` 加選填 `poster` | 1 |
| `src/shared/model.ts` | `EvidenceIndexResponse` 的 `files` 項目加選填 `poster` | 1 |
| `src/web/updatelog/Thumbs.tsx` | `Thumb` 的錄影分支改畫 `poster` 或不畫 | 2 |
| `src/web/task/stations/VerifyThumbs.tsx` | 轉成 `EvidenceRef` 時帶 `poster` | 2 |
| `src/web/updatelog/updatelog.css` | 三角形改用樣式，拿掉 `data:` 圖片 | 2 |

## 6. Components & Interfaces

### 6.1 `posterFor`（Full Block）

`posterFor(rel: string[], round: RoundFile[]): string | null`

| 項目 | 規則 |
|---|---|
| 輸入 | 一段錄影去掉 commit 資料夾後的路徑，與同一輪的全部檔案 |
| 同資料夾 | 路徑去掉檔名之後相同（`run1/<情境>/` 或 `run1/`） |
| 算截圖的 | 副檔名 `.png` `.jpg` `.jpeg` `.webp`；檔名不含 `diff`、`expected`、`actual`（那是比對圖，不是截圖）；不在 `isSkipped` 的資料夾裡 |
| 選哪一張 | 檔名排序最前的一張 |
| 回傳 | 那一張的 `file.name`（跟 `path` 同一種寫法，給 `/api/pulls/:n/evidence/*` 讀）。沒有就 `null` |
| 邊界 | 只有錄影本身在資料夾裡：`null`。大小寫不分副檔名。不跨資料夾找 |

### 6.2 證據項目帶 `poster`（Summary Only）

更新日誌：`pickEvidence` 對 `kind: "video"` 的項目加 `poster`（字串或缺）。圖片項目不帶。證據清單：`toEvidenceIndex` 同樣。截圖本身是否出現在清單裡，規則不變（例如任務頁清單仍只留 `-diff.png`），`poster` 指向的檔案不需要在清單裡，因為讀檔的路由本來就讀得到同一個 PR 資料夾底下的檔。

### 6.3 `Thumb`（Full Block）

畫面上的每個欄位與來源：

| 欄位 | 來源 |
|---|---|
| 截圖的網址 | `evidenceSrc({ pull, path: poster })`，`pull` 取自既有 `EvidenceRef.pull` |
| 錄影的名字（無障礙標籤） | 既有 `EvidenceRef.name`，由按鈕的 `aria-label` 帶 |
| 要不要畫截圖 | 新增 `EvidenceRef.poster`（選填），本設計第 5 節 `src/shared/update-log.ts` |
| 任務頁的 `poster` | 新增 `EvidenceIndexResponse.files[].poster`，`VerifyThumbs` 轉成 `EvidenceRef` 時帶上 |

| 情況 | 畫什麼 |
|---|---|
| 圖片 | 照舊 `<img loading="lazy">` |
| 錄影，有 `poster` | `<img loading="lazy" alt="">` 指向截圖，按鈕仍是 `ul-thumb play`（蓋播放記號） |
| 錄影，沒有 `poster` | 不畫任何媒體元素，灰底加播放記號 |

`Thumb` 不再產生 `<video>`。燈箱（`Lightbox.tsx`）的播放不動；燈箱下方的小格也用 `Thumb`，同一套規則。

### 6.4 播放記號（Summary Only）

`.ul-thumb.play::after` 保留圓底（半透明黑）；三角形用 `::before` 加 `clip-path: polygon(...)` 畫白色，置中，疊在圓底上。小事那一列的小格（52×32）用同一組樣式，三角形尺寸跟圓底按比例，不另寫一套。樣式檔裡不再有 `url(` 的內嵌圖片。

## 7. Data Models

| 型別 | 變動 |
|---|---|
| `EvidenceRef` | 加 `poster?: string`。只有錄影可能有。值跟 `path` 同一種寫法 |
| `EvidenceIndexResponse["files"][number]` | 加 `poster?: string`。同上 |

舊的、沒有 `poster` 的資料（例如磁碟上存的更新日誌）照沒有截圖處理，畫灰底加播放記號。不需要搬資料。

## 8. System Flows

| 流程 | 多久一次 | 一次多貴 |
|---|---|---|
| 更新日誌重建時算 `poster` | 跟更新日誌重建同頻率，不新增輪詢 | 每個 PR 多掃一次已經在記憶體的檔案清單，每段錄影掃一次同資料夾 |
| 證據清單算 `poster` | 每個 PR 進任務頁驗證那一步請求一次，不跟輪詢 | 同上 |
| 縮圖載入截圖 | 縮圖進到畫面附近才載（`loading="lazy"`） | 每格一張圖。比現在少了 `<video>`，不再有錄影的中繼資料請求 |

沒有新增輪詢、計時器或每次請求都跑的路由。

## 9. Testing Strategy

| 測 | 怎麼測 |
|---|---|
| `posterFor` | 單元測試：有一張、有多張取排序最前、只有 diff 圖不算、沒有、不同資料夾不算、跳過的資料夾不算、副檔名大小寫 |
| 兩條路同一組規則 | 同一份檔案清單餵給 `pickEvidence` 與 `toEvidenceIndex`，錄影項目的 `poster` 相同 |
| `Thumb` | 元件測試：錄影有 `poster` 畫 `<img>` 且沒有 `<video>`；沒有 `poster` 沒有任何 `<img>`、`<video>`；整份 DOM 沒有 `video` 元素（驗收 1.3） |
| 兩處同一個元件 | `VerifyThumbs` 的測試：清單帶 `poster` 時畫出截圖 |
| 播放記號 | 樣式檔測試：`.ul-thumb.play` 的規則不含 `data:`、`url(`；有三角形的規則；小格沒有另寫一份 |
| 安全標頭 | 既有 `console-csp.test.ts` 與 `app.test.ts` 的 `default-src 'self'` 斷言不動，仍要綠 |
| 不改別的 | 既有 `UpdateLog.test.tsx` 的格子大小、`+N` 斷言不動；舊的「`video` 有 `preload="none"`」斷言要改成新規則 |

### 預覽看不到「有截圖」那一種

初始資料裡兩段錄影（`seed/evidence/pr-9532/run1/flow-only.webm`、`pr-9533/run1/flow.webm`）的同資料夾都沒有截圖，預覽只看得到「沒有截圖，灰底加播放記號」這一種。「有截圖」那一種靠測試驗。要預覽也看得到，得加一對錄影與截圖的二進位檔，實作站寫不出來，要有人補（見 `tasks.md`）。

## 10. Integration & Migration Notes

先合併 Boundary 1（只新增選填欄位，畫面不變），再合併 Boundary 2。不搬資料。更新日誌的磁碟快取若有舊資料，下一次重建才帶 `poster`；在那之前錄影顯示灰底加播放記號。

## 11. Open Questions / Risks

| # | 事 | 處理 |
|---|---|---|
| 1 | 「截圖」不含 `diff`、`expected`、`actual` 的檔：requirements 沒寫這條，這是設計對「截圖」的解讀 | 比對圖不是操作當下拍的畫面，當截圖會讓縮圖變成差異圖。照這個解讀做，猜錯了改 `posterFor` 一個函式 |
| 2 | 磁碟快取的舊更新日誌沒有 `poster` | 照沒有截圖處理，重建後補上 |
| 3 | 預覽沒有「有截圖」的初始資料 | 見第 9 節。測試驗，驗證站只錄得到灰底那一種 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2199 media-annotate | 不是，只是改同一個檔案。它在 `VerifyThumbs.tsx` 加傳給燈箱的 `annotate`，在 `updatelog.css` 加標註版面的樣式；這一份在 `VerifyThumbs.tsx` 轉換時多帶 `poster`，在 `updatelog.css` 改播放記號的樣式。名字與值都不同 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 有截圖就顯示並蓋播放記號 | 6.1、6.3 |
| 1.2 沒有截圖只顯示灰底與播放記號 | 6.3 |
| 1.3 不載入錄影檔 | 6.3（不再畫 `<video>`） |
| 1.4 兩處同一組規則 | 第 4 節、6.1、6.2、6.3 |
| 1.5 多張取排序最前 | 6.1 |
| 2.1 圓底中間畫出白色三角形 | 6.4 |
| 2.2 `Content-Security-Policy` 不放寬 | 第 1 節、6.4（不動 `guard.ts`） |
| 2.3 小格同樣畫出三角形 | 6.4 |
| 3.1 格子大小、間距、`+N` 不變 | 6.3、6.4（只換格子裡面） |
| 3.2 不新增 API 路由與按鈕 | 6.2（只加欄位） |
| 3.3 點下去開燈箱 | 6.3（按鈕與 `onOpen` 不動） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1、6.2 | 1.1、1.4、1.5 |
| 6.3 | 1.1、1.2、1.3、1.4、3.1、3.3 |
| 6.4 | 2.1、2.2、2.3 |
