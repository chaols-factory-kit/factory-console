# 設計文件 — browser-tab-product

## 1. Overview

分頁標題改寫產品名稱，分頁圖示改用產品的底色、形狀、縮寫。名稱取 `Console.repo` 最後一個 `/` 之後那一段，樣式由 #2876 已上線的 `productStyle` 算出，這一筆不另寫一份算法。

圖示是一張用程式拼出來的 SVG，由瀏覽器載入時才換上。還沒讀到產品名稱就維持原樣：標題 `Factory Console`，圖示是瀏覽器預設的。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 標題函式多收一個產品名稱 | 改頭像元件、改 `productStyle`（#2876 的事） |
| 一支純函式把樣式拼成 SVG 文字 | 外圈與花紋（圖示只有 16px，廠主已定） |
| App 在讀到名稱時換標題與圖示 | 新 API、改伺服端、存任何東西 |
| 「(N) 」前綴照舊 | 改 N 的算法 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 可以獨立合併的理由 |
|---|---|---|---|
| 1 | 標題與圖示的產生 | `pageTitle` 多收名稱；新增 `tabIcon()` 純函式，名稱進、SVG 文字出；測試 | 只加參數（不傳就是舊行為）與新函式，還沒有人用圖示，CI 照綠 |
| 2 | App 接上 | `App.tsx` 讀到 `info.repo` 就換標題與圖示；新增一個換圖示的 hook | 要等第 1 塊 |

順序：1 → 2。第 2 塊 `--blocked-by` 第 1 塊。

## 4. Architecture

```mermaid
flowchart LR
  Style[productStyle 已有] --> Icon[tabIcon]
  Icon --> Hook[useTabIcon]
  Name[productName 已有] --> Title[pageTitle]
  Name --> Hook
  Title --> App[App.tsx]
  Hook --> App
```

| 部分 | 說明 |
|---|---|
| `tabIcon(name)` | 呼叫 `productStyle`，只取 `base`、`shape`、`ink`，拼出 SVG 文字。沒有 DOM、沒有時間 |
| `pageTitle(owner, name?)` | 有名稱就用名稱，沒有就 `Factory Console`；`owner > 0` 前面加 `(N) ` |
| `useTabIcon(repo)` | 名稱不是空的才動作：把 SVG 做成 blob 網址，放進 `<link rel="icon">`；名稱變了或卸載時收回舊網址 |

用 blob 網址，是因為目前的 CSP 是 `img-src 'self' blob:`，不允許 `data:`。不改 CSP，不加伺服端路由。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/notify/title.ts` | `pageTitle` 加第二個參數 | 1 |
| `src/web/notify/title.test.ts` | 補測試 | 1 |
| `src/web/avatar/tabIcon.ts` | 新增 | 1 |
| `src/web/avatar/tabIcon.test.ts` | 新增 | 1 |
| `src/web/avatar/useTabIcon.ts` | 新增 | 2 |
| `src/web/avatar/useTabIcon.test.tsx` | 新增 | 2 |
| `src/web/App.tsx` | 標題那個 `useEffect` 傳入名稱，並呼叫 `useTabIcon` | 2 |
| `src/web/notify/App.gate.test.tsx` | 補指到產品時的標題 | 2 |

## 6. Components & Interfaces

### 6.1 tabIcon（Full Block）

型別：`tabIcon(name: string): string`，回傳一段 SVG 文字，`viewBox="0 0 32 32"`，沒有外部資源、沒有 `<script>`、沒有 `<image>`、沒有 `href`。

| 畫面欄位 | 從哪裡來 |
|---|---|
| 底色 | `productStyle(name).base`（已有） |
| 形狀 | `productStyle(name).shape`（已有） |
| 字色 | `productStyle(name).ink`（已有） |
| 縮寫 | `repoInitials(name)`（已有，`src/web/nav/repoInitials.ts`） |
| 外圈、花紋 | 不畫。`ring`、`pattern`、`patternColor` 不讀 |

形狀對照（32 × 32 之內，與頭像同一個形）：

| `shape` | 畫法 |
|---|---|
| 0 圓 | 圓，半徑 16 |
| 1 圓角方 | 方形，圓角 `28%`，即 9 |
| 2 六角 | 多邊形，與頭像同一組百分比：`50% 0, 96% 25%, 96% 75%, 50% 100%, 4% 75%, 4% 25%` |
| 3 水滴 | 右下角是直角，其餘三角是圓弧（對應 `border-radius: 50% 50% 0 50%`） |

字：置中、粗體，大小隨縮寫長度（兩個字 14、一個字 18），不連外部字型。名稱含 `<`、`&`、`"` 時縮寫要跳脫，不讓名稱變成標記。

| 狀況 | 行為 |
|---|---|
| 名稱是空字串 | 不呼叫；呼叫端先擋掉（見 6.2） |
| 縮寫含特殊字元 | 跳脫後再放進 SVG |
| 同名 | 永遠同一段文字 |

Full Block 的理由：它是產品名稱進來、拼成標記的地方，跳脫錯了就是注入；形狀錯了就跟頭像對不起來。

### 6.2 useTabIcon 與標題（Full Block）

型別：`useTabIcon(repo: string): void`。`repo` 取 `ready?.info.repo ?? ""`，與 App 其他地方同一個來源（已有）。

| 狀況 | 行為 |
|---|---|
| `repo` 是空字串，或最後一段是空字串 | 不動圖示、不放 `<link>`，瀏覽器用預設圖示。標題寫 `Factory Console` |
| 讀到名稱 | 找 `<link rel="icon">`，沒有就新增；`type="image/svg+xml"`，`href` 是 blob 網址 |
| 名稱換了 | 先收回舊的 blob 網址，再換新的 |
| 卸載 | 收回 blob 網址，把自己加的 `<link>` 拿掉 |
| 兩個 repo 只有 org 不同 | 名稱相同，標題與圖示相同 |

標題：`document.title = pageTitle(titleOwner, name)`，`name` 是 `productName(repo)`，空字串視同沒有。`(N) ` 前綴與 `titleOwner` 的來源不動。

### 6.3 App 接上（Summary Only）

`App.tsx` 現有的標題 `useEffect` 多把名稱放進依賴；另外呼叫一次 `useTabIcon`。電腦與手機共用同一個 `App`，標題與圖示是 `document` 層級，所以手機版不另做。

## 7. Data Models

沒有新資料。沒有新 API，不改伺服端，不存任何東西。

## 8. System Flows

```mermaid
sequenceDiagram
  participant A as App
  participant T as pageTitle
  participant H as useTabIcon
  participant I as tabIcon
  A->>T: 筆數、名稱
  T-->>A: 標題
  A->>H: repo
  H->>I: 名稱
  I-->>H: SVG 文字
  H-->>A: link 的 href 換成 blob 網址
```

**會被反覆叫的東西：**

| | 多久一次 | 一次做多少 |
|---|---|---|
| 標題 `useEffect` | 筆數或名稱變時，不輪詢 | 拼一個字串 |
| `useTabIcon` | 只有名稱變時（通常整個工作階段一次） | 拼一段 SVG、建一個 blob 網址 |
| 請求、讀檔、計時器 | 0 | 0 |

名稱不變時 `useEffect` 不重跑，所以不會因為每輪重讀而重建網址。沒有新增輪詢，不需要請求預算測試。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 標題：有名稱、沒名稱、有 N、沒 N 四種組合（R1.1、1.3、1.4） | `title.test.ts` |
| `shop-admin` 是紫底 `#7f28bd`、六角、寫 SA、字白；`factory-console` 是綠底 `#52bd28`、水滴、寫 FC、字黑（R2.3、2.4） | `tabIcon.test.ts` 對 SVG 文字斷言 |
| 四種形狀各一個；不含外圈與花紋的元素、不含 `href`、`<script>`、`<image>`（R2.2、2.5） | `tabIcon.test.ts` |
| 縮寫含 `<`、`&` 時跳脫 | `tabIcon.test.ts` |
| 同名同圖、org 不同同圖（R2.1） | `tabIcon.test.ts` |
| 與頭像一致：同一個名稱，`tabIcon` 的底色、形狀、字色等於 `productStyle` 的（R2.1） | `tabIcon.test.ts` |
| 空 repo 不放 `<link>`、讀到後放、名稱變了換掉並收回舊網址、卸載收回（R2.6） | `useTabIcon.test.tsx`，檢查 `document.head` 與 `URL.revokeObjectURL` |
| App 指到 `shop-admin` 時 `document.title` 是 `shop-admin`；有 N 時 `(N) shop-admin`；還沒讀到時 `Factory Console`（R1.2、1.3、1.4） | `App.gate.test.tsx` |

驗證站證據（要真瀏覽器才看得到的部分，不用核取方塊）：

- 驗證站證據：seed 模式預設的種子 repo，分頁列上的標題與圖示。用既有初始資料，種子 repo 名稱由初始資料決定，不新造情境。
- 驗證站證據：頁面剛載入、還沒讀到名稱的那一瞬間，標題是 `Factory Console`。讀得到的時間很短，錄不到就寫成測試看得到的那一半，不自己造情境。
- 驗證站證據：手機寬度（390）下，分頁標題與圖示同一份。

## 10. Integration & Migration Notes

先合併第 1 塊。合併後畫面不變，沒有人用圖示。第 2 塊合併後，標題與圖示才換。原本的 `Factory Console` 標題在 `index.html`，不動，它是還沒讀到名稱時的樣子。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| blob 網址當圖示 | Chrome 與 Firefox 接受；Safari 對 `blob:` 圖示的支援不確定。不確定時圖示維持預設，標題仍然正確。真的不行就改成伺服端一條只回 SVG 的路由，那要另開一筆任務 |
| 16px 的縮寫看不看得清 | 設計稿已定只留底色、形狀與縮寫。寬的縮寫（例如 `WM`）在六角形內可能擠，以驗證站的截圖為準，請廠主在證據上確認 |
| 現有測試寫死 `Factory Console` | `App.gate.test.tsx` 有多條斷言標題是 `(N) Factory Console`。它們的 repo 若是空的照舊過；若有 repo，要在第 2 塊改成產品名稱 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2806（`next-decision`） | 不是，只是改同一個檔案（`src/web/App.tsx`）。它加的是每一輪新清單交給 `reconcile`，這裡改的是標題那個 `useEffect` 並多呼叫一個 hook | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 標題寫產品名稱 | 6.2 |
| R1.2 兩個控制台各自的名稱 | 6.2 |
| R1.3 保留「(N) 」 | 6.2 |
| R1.4 還沒讀到寫 `Factory Console` | 6.2 |
| R2.1 同一份算法 | 6.1 |
| R2.2 不畫外圈與花紋 | 6.1 |
| R2.3 `shop-admin` 紫底六角 SA 白字 | 6.1 |
| R2.4 `factory-console` 綠底水滴 FC 黑字 | 6.1 |
| R2.5 不連外部資源、不帶憑證 | 6.1、4（blob 網址） |
| R2.6 還沒讀到用預設圖示 | 6.2 |

| Boundary 內容 | 對到哪幾條 |
|---|---|
| 6.1 tabIcon | R2.1–2.5 |
| 6.2 useTabIcon 與標題 | R1.1–1.4、R2.6 |
| 6.3 App 接上 | R1.1–1.4、R2.6 |
