# 設計文件 — warning-above-breadcrumb

## 1. Overview

桌機外殼 `Shell` 現在依序畫「閘門提示、麵包屑、關聯讀取失敗警告、內容」。把警告移到麵包屑前面，並在警告底下留 12px。麵包屑與標題之間維持現在的 16px，沒有警告時不畫任何東西，畫面與現在一樣。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 桌機外殼警告畫在麵包屑上面 | 手機版（`MobileBanners` 等）的警告位置 |
| 警告與麵包屑之間 12px | 警告的文字、顏色、出現條件 |
| 沒有警告時不留空白 | 閘門提示的位置 |
| 任務頁與規格內頁一致（兩頁共用 `Shell`） | 只改任務頁 |

## 3. Boundary Commitments

只有一塊：

| Boundary | 內容 |
|---|---|
| 警告移到麵包屑上面 | 改 `Shell` 的順序，加警告底下的間隔，補測試 |

## 4. Architecture

不新增元件、不新增資料來源。順序由 `Shell` 的子元素排列決定，間隔由樣式決定。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/Shell.tsx` | `RelationsBar` 移到 `Breadcrumb` 前面（仍在 `GateTip` 後面） |
| `src/web/styles.css` | `.relations-bar` 在外殼裡的下外距 12px。只加在外殼那一份，不影響手機版畫的同一個元件 |
| `src/web/Shell.test.tsx` | 新增或補順序與空白的測試（檔案已存在） |

## 6. Components & Interfaces

### 警告位置與間隔（Summary Only）

`RelationsBar` 沒有變動：它在沒有警告或讀取中時回 `null`，所以沒有警告時不會多出任何節點，也就沒有外距。間隔掛在警告自己身上（下外距 12px），不掛在麵包屑上，這樣沒有警告時沒有東西可以留白。

麵包屑與標題之間的 16px 是現況，實作時先確認它來自哪裡（`.shell-main` 內距或內容區自己的外距）並維持不動。如果它其實是靠警告撐出來的，就改成不靠警告也有 16px，沒有警告時的畫面要跟現在一樣。

畫面上沒有新的欄位，所有文字沿用 `RelationsBar` 現有的內容。

手機版：`MobileBanners`、`MobileTask`、`MobileDone` 畫自己的 `RelationsBar`，樣式選擇器必須只套用在 `.shell-main` 底下，手機外框不吃到新的外距。

## 7. Data Models

無。

## 8. System Flows

`Shell` 每次畫面更新時：`GateTip`（有才畫）→ `RelationsBar`（有才畫）→ `Breadcrumb` → 內容。

沒有新增輪詢、計時器或請求。多久被叫一次：跟 `Shell` 重畫一樣。一次做多少事：讀一個 context 值，不讀檔不打請求。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 有警告時，警告在麵包屑前面 | 渲染 `Shell`，警告 context 設成失敗，斷言輸出裡警告的位置早於麵包屑 |
| 沒有警告時，輸出沒有警告節點 | 同上，context 不設，斷言沒有 `relations-bar` |
| 間隔數字 | 讀樣式表，斷言外殼底下 `.relations-bar` 的下外距是 12px，而且選擇器含 `.shell-main` |
| 手機版不變 | 既有 `PagerRelationsBar.test.tsx` 與手機測試照舊綠 |

這一塊不碰輪詢與路由，不需要請求預算測試。

## 10. Integration & Migration Notes

一次上線，沒有順序問題，沒有資料遷移。好撤銷：還原兩個檔案即可。

## 11. Open Questions / Risks

- 麵包屑與標題之間現在確實是 16px 嗎？需求寫的是現況，實作站要量一次，量出來不同就回報，不要自己改需求的數字。
- 規格內頁一起變，是需求照建議走的決定（需求範圍界定已寫明猜錯了要改哪裡）。

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1 條：警告在麵包屑上面 | 警告移到麵包屑上面（`Shell.tsx`） |
| Requirement 1 第 2 條：12px 與 16px | 警告移到麵包屑上面（`styles.css`） |
| Requirement 1 第 3 條：任務頁與規格內頁一致 | 警告移到麵包屑上面（兩頁共用 `Shell`） |
| Requirement 1 第 4 條：沒有警告不留空白 | 警告移到麵包屑上面（`RelationsBar` 回 `null`，間隔掛在警告上） |
| Requirement 1 第 5 條：手機版不變 | 警告移到麵包屑上面（樣式只套外殼，不碰手機檔案） |

塊都對得到驗收條件，驗收條件都對得到塊。
