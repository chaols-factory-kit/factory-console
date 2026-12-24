# 技術設計 — triage-tags

## 1. Overview

把任務頁的等級、類型、路線做成帶圖示的標籤。做法是新增一個共用的「標籤元件」與一份「值對標籤」的表，中欄的路線說明、右欄、手機版任務頁都從同一處取。順便把控制台自己寫的「簡單」「複雜」換成「直接實作」「先寫規格」。

只改畫面與控制台自己導出的字。GitHub 留言與工人的 skill 不動。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 等級、類型、路線三種標籤；三處長相一致；舊詞換掉；認不得的值照原文 |
| Non-Goals | 右欄的問號與說明視窗（#2743）；決定頁、產線頁、歷史頁、產線抽屜的等級；GitHub 留言原文；工人的 skill |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 標籤元件與對照表 | 圖示、顏色、類型與路線的值對名稱；等級標籤元件 |
| B. 中欄路線說明 | 解析工人寫的路線說明，把等級、類型、路線三格畫成標籤 |
| C. 右欄與手機版 | 右欄、手機版任務頁的等級、類型改用 A |
| D. 舊詞 | 控制台自己導出的「簡單」「複雜」換掉 |
| E. 預覽情境 | 初始資料加路線說明留言，涵蓋所有的值；在 `contract.json` 登記情境。預覽現在沒有這一類情境，要先於 B、C 做 |

## 4. Architecture

```mermaid
flowchart LR
  A[標籤元件與對照表] --> B[中欄路線說明]
  A --> C[右欄與手機版]
  D[舊詞] --> B
```

| 箭頭 | 意思 |
|---|---|
| A 到 B、C | B、C 都用 A 的元件，長相因此一樣 |
| D 到 B | 「直接實作的檢查：」與路線詞在 B 顯示時用同一份名稱 |

B 在畫面上換字，不改留言原文。`Text` 元件照舊負責其他行。

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/icons/index.ts` | 新增圖示名：等級一般、留意（IconCircle、IconEye）；類型四種；路線三種 | A |
| `src/web/task/tags/tagTable.ts` | 新增：類型、路線的值對名稱與圖示；認不得回 null | A |
| `src/web/task/tags/SeverityTag.tsx` | 新增：等級標籤，後面接「好撤銷 × 小範圍」 | A |
| `src/web/task/tags/KindTag.tsx` | 新增：類型標籤 | A |
| `src/web/task/tags/RouteTag.tsx` | 新增：路線標籤 | A |
| `src/web/styles.css` | 新增標籤的樣式（不折行、兩行間距），只用現有變數 | A |
| `src/web/task/tags/routeNote.ts` | 新增：把路線說明文字拆成「等級、類型、路線、其餘」 | B |
| `src/web/task/tags/RouteNote.tsx` | 新增：畫兩行標籤與其餘的字 | B |
| `src/web/task/stations/Triage.tsx` | 改：「路線說明」那一步改用 RouteNote | B |
| `src/web/task/InfoRail.tsx` | 改：等級、類型兩列改用 A | C |
| `src/web/mobile/MobileTaskHead.tsx` | 改：等級、類型兩列改用 A | C |
| `src/shared/task-stations.ts` | 改：「簡單任務，跳過」寫成「直接實作，跳過」 | D |
| `src/server/line/derive.ts` | 改：三處的「簡單」「複雜」換成「直接實作」「先寫規格」的說法 | D |
| `seed/issues/`（#2598 合併後的位置，一筆一檔） | 新增：加幾個新編號的任務檔，路線說明留言涵蓋四等級、四類型、三路線與認不得的值。#2598 還沒合併前，現在的檔是 `seed/issues.json`，不在這裡改 | E |
| `.factory/contract.json` | 改：`preview.scenarios` 登記新情境 | E |

## 6. Components & Interfaces

### A. 標籤元件與對照表（Full Block）

碰解析與認不得的值，寫清楚。

| 介面 | 內容 |
|---|---|
| `kindTag(raw: string)` | 吃類型的任何寫法：`feature`、`fac-kind-feature`、「新功能」「雜務」等。回 `{ name, icon }` 或 null。括號補充不在這裡處理 |
| `routeTag(raw: string)` | 「簡單」回直接實作，「複雜」回先寫規格，「退回」回退回；其他回 null |
| `SeverityTag({ severity })` | `severity` 是現有的 `SeverityView`。有等級：圖示加名稱，後面接 `SEVERITY[level].reversibility` 與 `scope`，中間「 × 」。`level` 是 null：照現在的字（「還沒分級」「標籤互相矛盾」），不畫圖示 |
| `KindTag({ labels })` | `labels` 是 `task.kind_labels`。用現有的 `kindName` 認得的轉成標籤，一個都認不得畫「還沒分類」 |

標籤形狀照現有 `Chip`。等級的圖示與顏色：

| 等級 | 圖示 | 顏色變數 |
|---|---|---|
| 一般 | IconCircle | `--sev-sub` 的框與字，無底色 |
| 留意 | IconEye | `--sev-s1` |
| 重要 | IconAlertTriangle | `--sev-s2` |
| 重大 | IconAlertTriangleFilled | `--sev-s3` |

類型與路線用 `Chip` 的 `queue`（灰），退回用 `wait`（紫）。圖示照 README 的表。

**畫面上每個欄位的來源**

| 欄位 | 來源 |
|---|---|
| 等級名稱、可逆性、範圍 | 現有 `task.severity` 與 `SEVERITY`（`src/shared/severity.ts`） |
| 類型（右欄、手機版） | 現有 `task.kind_labels` 與 `KIND_NAME`（`src/shared/kind-name.ts`） |
| 類型、路線（中欄） | 路線說明留言的文字，由 B 解析 |
| 圖示 | A 新增的圖示名 |

不需要新增資料欄位或介面。

邊界條件：

- 等級在中欄來自留言文字，在右欄與手機版來自 `task.severity`。中欄用文字裡的等級名稱對 `SEVERITY`，對不到照原文。
- 「退回待裁決」：拆成〔退回〕與現有的〔待裁決〕框名標籤。

### B. 中欄路線說明（Full Block）

碰解析，寫清楚。

| 介面 | 內容 |
|---|---|
| `splitRouteNote(body: string)` | 輸入留言全文。先跳過第一行的 `<!-- fac-station: … -->`。回一串列：每一列是「標籤列」（等級、類型）、「路線列」，或「其他的字」 |

規則：

| 規則 | 內容 |
|---|---|
| 認列 | 只認行首是「類型：」「等級：」「路線：」的行。工人留言可能同一行寫「類型：feature。等級：好撤銷 × 小範圍」 |
| 順序 | 畫出來等級在前、類型在後，第二行路線。不管留言怎麼排 |
| 等級 | 留言寫的是「好撤銷 × 小範圍」這類字，反查成等級名稱再畫標籤；反查不到照原文 |
| 類型 | 用 `kindTag`。後面括號的補充接在標籤後面 |
| 路線 | 只換「路線：」後面第一個詞。「因為」之後的字不動 |
| 「簡單任務檢查：」 | 行首換成「直接實作的檢查：」，後面不動 |
| 其他行 | 照原樣，交給現有 `Text` |
| 認不得的值 | 照原文顯示，不消失，不猜 |

排版：等級那一組（「等級：〔一般〕好撤銷 × 小範圍」）用不折行的容器；類型一組也是；兩組放在可以換行的列，放不下時類型整組換行。兩行之間留行距，標籤的框不碰。標籤自己不折行。

### C. 右欄與手機版（Summary Only）

兩處原本的等級、類型各自畫。改成用 A 的 `SeverityTag` 與 `KindTag`，去掉原本的文字寫法。右欄的問號與說明視窗這一筆不動。決定頁、產線頁、歷史頁、產線抽屜繼續用現有 `SeverityBadge`。

### D. 舊詞（Summary Only）

只換控制台自己導出的字：左欄跳過的原因，以及導出的站說明與跳過說明。

## 7. Data Models

沒有新的資料。對照表是常數。

## 8. System Flows

```mermaid
flowchart LR
  L[分辨站留言] --> S[拆成列]
  S --> T[對照表]
  T --> R[標籤]
  S --> O[其餘的字]
```

被叫的頻率：路線說明只在任務頁畫的時候解析一次，隨畫面重畫才再做。一次做的事是對一則留言做字串比對，不讀檔、不發請求。沒有新的輪詢或計時器。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `kindTag`、`routeTag` | 單元測試：各種寫法、認不得的值回 null |
| `splitRouteNote` | 單元測試：驗收的各個例子，包括「類型：feature」「路線：簡單」「簡單任務檢查：全部成立」、理由裡的「複雜」不動、「退回待裁決」、「類型：研究」、類型後的括號 |
| 元件 | 渲染測試：三處同一筆任務長得一樣；沒有 `feature` 字樣；四個等級的圖示與顏色變數 |
| 沒有寫死色碼 | 測試掃新增的樣式與元件，找不到色碼 |
| 排版 | 寫 CSS 的不折行與間距規則，測試檢查規則存在；實際的 1280 與 390 並排由驗證站錄 |
| 舊詞 | 左欄與導出文字的測試改成新詞 |

因為沒有新的輪詢，不排請求預算測試。

## 10. Integration & Migration Notes

順序：E 先（B、C 要錄的畫面靠它），A 次之，B、C 接著（可並行），D 與它們無關可並行。D 改的字被現有測試引用，同一筆改測試。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 工人留言的寫法 | 等級、類型常寫在同一行、用「。」隔開。拆法已依這一點寫，認不得的照原文，風險小 |
| 預覽的畫面 | 中欄要有路線說明的留言才畫得出來。預覽的初始資料要有四個等級、四種類型、三種路線，見 tasks 的證據項目 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| R1.1、R1.2、R1.3、R1.4 | B（用 A 的 kindTag） |
| R1.5 | A（SeverityTag）、B |
| R2.1 | A、C |
| R2.2、R2.3 | A |
| R2.4 | C（不動現有 SeverityBadge） |
| R3.1、R3.2、R3.3、R3.4 | B |
| R3.5、R3.6 | D |
| R4.1、R4.2 | B |
| R4.3 | A、C |
| R5.1、R5.2、R5.3 | A（樣式）、B |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2670 article-lightbox | 不是，只是改同一個檔案 `src/web/styles.css`。它加的是燈箱按鈕的位置與 `user-select`，這一筆加的是標籤的樣式 | 不用等 |
