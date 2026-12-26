# 設計文件 — product-avatar

## 1. Overview

右上角、點開後選單、手機頂端的頭像，改成代表「控制台正在看的那座工廠的產品」。樣式（底色、形狀、外圈、花紋、字色）由 `Console.repo` 最後一個 `/` 之後的名稱算出，不讀設定、不存。

算法照原稿 `docs/design/product-avatar/mock.html` 原樣搬進一支純函式。畫的部分做成一個共用元件，電腦版與手機版都用它，只傳尺寸不同。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一支算樣式的純函式，與一個共用的頭像元件 | 手動指定樣式、任何設定或儲存（需求「不包含」） |
| 電腦右上角（36px）、電腦選單（40px）、手機頂端（32px）、手機選單（40px）接上新元件 | 瀏覽器分頁圖示與標題（#2877） |
| 縮寫只取不含 org 的名稱 | 改 `repoInitials` 的規則（它收到什麼就縮什麼，只是改傳不含 org 的名稱） |
| 紅點、藍點壓在新樣式的右上角 | 改紅點優先的規則、改選單內容 |
| 測試固定 README 對照表的六個名稱 | 新 API、改伺服端 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 可以獨立合併的理由 |
|---|---|---|---|
| 1 | 算樣式與共用頭像元件 | `productStyle()` 純函式、`ProductAvatar` 元件與共用樣式、六個名稱的固定測試 | 只加不減，還沒有人用它，CI 照綠 |
| 2 | 電腦版接上 | `RepoChip` 的右上角按鈕與選單頭像換成 `ProductAvatar` | 要等第 1 塊 |
| 3 | 手機版接上 | `MobileAvatar` 的頂端按鈕與選單頭像換成 `ProductAvatar`，頂端 32px | 要等第 1 塊。與第 2 塊互不相干，可並行 |

順序：1 → 2、1 → 3。第 2、3 塊 `--blocked-by` 第 1 塊。

## 4. Architecture

```mermaid
flowchart LR
  Hash[productStyle] --> Avatar[ProductAvatar]
  Avatar --> Chip[RepoChip 右上角與選單]
  Avatar --> Mobile[MobileAvatar 頂端與選單]
  Init[repoInitials] --> Avatar
```

| 部分 | 說明 |
|---|---|
| `productStyle(name)` | 名稱進、樣式出。沒有 React、沒有 DOM、沒有時間，同名永遠同結果 |
| `ProductAvatar` | 收 repo 全名與尺寸，切出名稱，呼叫 `productStyle`，畫三層與縮寫與點 |
| `RepoChip`、`MobileAvatar` | 只把原本畫圓鈕內容的那一段換成 `ProductAvatar`。選單開關、用量、版本、憑證提示都不動 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/avatar/productStyle.ts` | 新增 | 1 |
| `src/web/avatar/productStyle.test.ts` | 新增 | 1 |
| `src/web/avatar/ProductAvatar.tsx` | 新增 | 1 |
| `src/web/avatar/ProductAvatar.test.tsx` | 新增 | 1 |
| `src/web/styles.css` | 第 1 塊：加頭像三層、形狀、花紋、點的共用規則。第 2 塊：右上角按鈕與選單頭像改用新元件，拿掉舊的圓框與 hover 灰底 | 1、2 |
| `src/web/nav/RepoChip.tsx` | 右上角按鈕與選單頭像換成 `ProductAvatar` | 2 |
| `src/web/nav/RepoChip.test.tsx` | 補測試 | 2 |
| `src/web/mobile/MobileAvatar.tsx` | 頂端按鈕與選單頭像換成 `ProductAvatar` | 3 |
| `src/web/mobile/MobileAvatar.test.tsx` | 補測試 | 3 |
| `src/web/mobile/mobile.css` | 頂端 44px 可點範圍裡放 32px 頭像；選單頭像 40px | 3 |

## 6. Components & Interfaces

### 6.1 productStyle（Full Block）

型別：`productStyle(name: string): { base: string; shape: 0 | 1 | 2 | 3; ring: string; pattern: 0 | 1 | 2 | 3; ink: "#000" | "#fff"; patternColor: string }`。`shape` 對應圓、圓角方、六角、水滴；`pattern` 對應素面、斜紋、點點、兩截。

算法逐字照 `mock.html`：

| 項目 | 算法 |
|---|---|
| `h` | `hash(name)`：FNV-1a 32 位元（初值 2166136261、乘 16777619），吃名稱的 UTF-8 位元組，最後混一次（`h ^= h >>> 16`、乘 2246822507、`h ^= h >>> 13`），回無號整數 |
| 底色 | HSL(`h % 360`, 65%, 45%)，轉成小寫 `#rrggbb`，每個通道 `Math.round` |
| 形狀 | `(h >>> 9) % 4` |
| 外圈 | HSL((底色相 + 90 + `(h >>> 12) % 181`) % 360, 70%, 50%) |
| 花紋 | `(h >>> 21) % 4` |
| 字色 | 算底色相對亮度 `l`（sRGB 線性化，係數 0.2126、0.7152、0.0722）。`1.05 / (l + 0.05) >= (l + 0.05) / 0.05` 取白，否則取黑 |
| 花紋色 | 白字：`#0004`（只變深）。黑字：`#fff7`（只變淺） |

邊界條件：

| 狀況 | 行為 |
|---|---|
| 名稱含非 ASCII | 照 UTF-8 位元組算，與 `TextEncoder` 一致 |
| 空字串 | 不呼叫；呼叫端先擋掉（見 6.2） |
| 要改算法 | 6 個固定名稱的測試會紅。這是刻意的：算法一改，所有產品的樣式都變 |

這一塊是 Full Block：樣式「同名同樣」是產品的承諾，算錯一個位元整個對照表就變。

### 6.2 ProductAvatar（Full Block）

型別：`ProductAvatar({ repo, size, ring, gap, fontSize, dot }: { repo: string; size: number; ring: number; gap: number; fontSize: number; dot?: "none" | "credential" | "new" })`。

| 畫面欄位 | 從哪裡來 |
|---|---|
| 名稱 | `repo` 最後一個 `/` 之後那一段。`repo` 就是 `Console.repo`（已有） |
| 縮寫 | `repoInitials(名稱)`，已有（`src/web/nav/repoInitials.ts`）。**傳不含 org 的名稱**，這是 R2.3 的修法 |
| 底色、形狀、外圈、花紋、字色 | `productStyle(名稱)`，第 1 塊新增 |
| 外圈與底色之間的縫的顏色 | CSS 的 `var(--mantine-color-body)`，亮暗跟著背景。亮暗兩個模式的其他顏色同一組（R4.4） |
| 紅點、藍點 | 呼叫端傳 `dot`。紅點優先的判斷留在呼叫端，不搬 |
| 尺寸 | 呼叫端傳：電腦 36／40、手機頂端 32 |

沒有任何欄位要新增。

結構：外層一個相對定位的容器，寬高 `size`。裡面三層同形狀、由外到內：外圈（inset 0）、縫（inset `ring`，底色是背景色）、本體（inset `ring + gap`，底色、花紋、字）。點壓在容器右上角，`top/right` 為 -1px，外面一圈 2px 的背景色縫。

| 狀況 | 行為 |
|---|---|
| `repo` 是空字串，或最後一段是空字串（例如 `a/`） | 不算樣式，畫灰圓（沿用 `--age-gray-bg`）。呼叫端原本就有停用的灰圓，這裡只多擋最後一段是空的那一種 |
| 兩個 repo 只有 org 不同 | 名稱相同，樣式相同（R2.2） |
| 形狀 | 圓：`border-radius: 50%`。圓角方：`28%`。六角：`clip-path: polygon(50% 0, 96% 25%, 96% 75%, 50% 100%, 4% 75%, 4% 25%)`。水滴：`border-radius: 50% 50% 0 50%` |
| 花紋 | 斜紋：45 度重複漸層。點點：徑向漸層，7px 間距。兩截：下半截一層色。素面：無。顏色用 `--p` |
| 外圈畫在尺寸之內 | 三層都在容器內，容器之外不長東西（R1.7） |
| 縮寫字體 | 吃 `fontSize`，不跟 `size` 縮。電腦 13px、手機頂端 13px（R5.2）。選單裡的 40px 頭像字體 14px，與現在同 |
| 縮寫與六角 | 手機頂端 32px，本體 26px。六角本體在 `WM` 之下仍要完整放得下；這是 R5.4，由驗證站在預覽錄到，單元測試只守字體大小與層的 inset |
| `aria` | 整顆 `aria-hidden`。按鈕自己有 `aria-label`（現有行為不變） |
| 滑鼠移上去 | 底色不變。按鈕本身不再有 hover 灰底（R4.5） |

按鈕的外框（`border`、`background`）原本是圓框與灰底。新元件已有自己的外圈，所以第 2、3 塊要把按鈕自己的框與底拿掉，不然外面會多一圈。

### 6.3 RepoChip 接上（Summary Only）

右上角：按鈕內容由縮寫改成 `<ProductAvatar size={36} ring={2.5} gap={1.5} fontSize={13} …>`（原稿的三層是 inset 0、2.5px、4px）。選單頭像：`<ProductAvatar size={40} … fontSize={14}>`。紅點與藍點的判斷、選單、`onOpenChange` 不動。停用狀態的灰圓不動。

### 6.4 MobileAvatar 接上（Summary Only）

頂端：按鈕仍是 44px × 44px 的可點範圍，裡面放 `<ProductAvatar size={32} ring={2} gap={1} fontSize={13}>`（R5.1、5.3）。選單頭像：`size={40}`，字體 14px。紅點與藍點、全螢幕選單、回上一頁關閉都不動。

## 7. Data Models

沒有新資料。沒有新 API，不改伺服端，不存任何東西。

## 8. System Flows

```mermaid
sequenceDiagram
  participant C as RepoChip／MobileAvatar
  participant A as ProductAvatar
  participant S as productStyle
  C->>A: repo、尺寸、點
  A->>S: 名稱
  S-->>A: 樣式
  A-->>C: 三層與縮寫
```

**會被反覆叫的東西：**

| | 多久一次 | 一次做多少 |
|---|---|---|
| `productStyle` | 每次頭像渲染一次。頭像不輪詢，只在 `info` 變、選單開關、版本或憑證狀態變時重畫，約每幾十秒內不超過數次 | 雜湊一個幾十個字元的名稱，加幾次算術。可忽略 |
| 請求、讀檔、計時器 | 0 | 0 |

這一塊沒有新增輪詢、計時器或請求。用 `useMemo` 以名稱為鍵，避免每次重畫都重算。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 六個固定名稱：底色、形狀、外圈、花紋、字色、縮寫（R1.10、R3.4） | `productStyle.test.ts`，對照 README 的表逐列斷言（`h` 也斷言） |
| 同名同樣、org 不同同樣（R1.2、R2.2） | `productStyle.test.ts` 與 `ProductAvatar.test.tsx`：`a/shop` 與 `b/shop` 輸出相同 |
| 縮寫不含 org（R2.3） | `ProductAvatar.test.tsx`：`chaols-factory-kit/shop-admin` 寫 SA |
| 黑字花紋變淺、白字花紋變深（R3.2、3.3） | `productStyle.test.ts` 斷言 `patternColor` |
| 空字串與最後一段為空：灰圓、不算樣式（R2.4） | `ProductAvatar.test.tsx` |
| 右上角 36px、選單 40px、手機頂端 32px 與外圈縫、字 13px、可點 44px（R4.1–4.3、R5.1–5.3） | 元件測試看傳給容器的尺寸與 inline 變數；樣式用既有的讀 css 檔斷言寫法 |
| 控制台指到 `factory-console` 是綠底點點藍圈水滴 FC；`shop-admin` 是紫底素面綠圈六角 SA（R1.8、R1.9） | `RepoChip.test.tsx`、`MobileAvatar.test.tsx` 各一條 |
| 紅點優先、四種組合（R6.3） | 沿用現有的測試，確認新元件下仍過 |
| hover 不變灰（R4.5） | css 斷言：按鈕 hover 規則沒有背景色 |
| 不讀請求 | 不需要請求預算測試：沒有輪詢、沒有請求，見第 8 節 |

驗證站證據（要真瀏覽器才看得到的部分，不用核取方塊）：

- 驗證站證據：預覽種子 repo 的名稱，電腦版右上角與選單、手機頂端與選單各一張，亮色與深色各一張。用 `preview.scenarios` 裡既有的初始資料：種子 repo 名稱由初始資料決定，不用新造情境。
- 驗證站證據：紅點（沒有憑證）與藍點（有新版本，`?seed-version=newer`）各一張，覆蓋四種形狀的至少兩種。
- 驗證站證據：手機頂端寫 `WM` 縮寫的六角形在 32px 內不超出邊（R5.4）。種子名稱算不出 `WM` 與六角形時，這一條寫進第 11 節的風險，不自己造情境。

## 10. Integration & Migration Notes

先合併第 1 塊。第 2、3 塊各自合併，順序不限。合併第 1 塊之後畫面不變（沒有人用）。第 2 塊合併後電腦版換新；第 3 塊合併後手機版換新。兩塊之間廠主可能看到電腦版已換、手機版還是灰的，這是暫時的，不是壞掉。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 手機頂端 `WM` 與六角形 | R5.4 的「完整留在裡面」只有真瀏覽器量得到。jsdom 沒有版面。種子資料的名稱不一定算出 `WM` 加六角形，所以驗證站可能只能錄到別的名稱。這時以原稿 `mobile-size.png` 為依據，請廠主在證據上確認 |
| `TextEncoder` | `productStyle` 用 `TextEncoder`。瀏覽器與 Node 都有；若測試環境沒有，改成手動 UTF-8 編碼，不改結果 |
| 最後一段為空的 repo（`a/`） | 需求只寫了空字串。這裡自己定：灰圓。實際上 GitHub 不會有這種名稱，列在這裡是讓審查站知道不是漏了 |
| 算法被改 | 所有產品的樣式會一起變，所以第 9 節用測試守六列。改它要另開一筆任務並更新對照表 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2806（`next-decision`，實作中） | 不是，只是改同一個檔案（`src/web/styles.css`）。它改下一筆那一條與灰卡的樣式，這裡改頭像的規則，是不同的規則 | 不用等 |
| 其他實作中的規格 | 比對過 `src/web/nav/RepoChip.tsx`、`src/web/mobile/MobileAvatar.tsx`、`src/web/mobile/mobile.css`：沒有重疊 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 由名稱算出、不存 | 6.1 |
| R1.2 同名同樣式 | 6.1、6.2 |
| R1.3 底色 | 6.1 |
| R1.4 形狀 | 6.1、6.2 |
| R1.5 外圈色 | 6.1 |
| R1.6 花紋 | 6.1、6.2 |
| R1.7 外圈在尺寸之內 | 6.2 |
| R1.8 `factory-console` 的樣子 | 6.1、6.3 |
| R1.9 `shop-admin` 的樣子 | 6.1、6.3 |
| R1.10 六個名稱的測試 | 6.1、第 9 節 |
| R2.1 只用最後一段 | 6.2 |
| R2.2 org 不同同樣式 | 6.2 |
| R2.3 縮寫不含 org | 6.2 |
| R2.4 沒資料灰圓 | 6.2、6.3、6.4 |
| R3.1 黑或白取對比高 | 6.1 |
| R3.2 黑字花紋變淺 | 6.1 |
| R3.3 白字花紋變深 | 6.1 |
| R3.4 `shop-admin` 白、`factory-console` 黑 | 6.1 |
| R4.1 電腦右上角 36px | 6.3 |
| R4.2 電腦選單 40px | 6.3 |
| R4.3 手機選單同樣式 | 6.4 |
| R4.4 亮暗同一組顏色 | 6.2 |
| R4.5 hover 不變灰 | 6.2、6.3 |
| R5.1 手機頂端 32px、外圈 2px、縫 1px | 6.4 |
| R5.2 字 13px | 6.2、6.3、6.4 |
| R5.3 可點 44px | 6.4 |
| R5.4 `WM` 留在六角形裡 | 6.2、6.4（真瀏覽器的證據） |
| R6.1 點壓在右上角、外面留縫 | 6.2 |
| R6.2 四種形狀都看得清楚 | 6.2 |
| R6.3 只畫紅點 | 6.3、6.4（判斷留在呼叫端） |
