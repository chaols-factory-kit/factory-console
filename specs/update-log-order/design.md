# 設計文件 — update-log-order

## 1. Overview

更新日誌每一天裡的重點，改成依「新增、改進、修正」三層排。每一則左邊的標籤換成這三層，重大、重要的標題後多一個等級標示，「類型」篩選換成同一組詞。

做法是兩個新欄位，從伺服器一路帶到畫面：

| 欄位 | 從哪來 | 畫面用它做什麼 |
|---|---|---|
| `tier` | `specs/<名稱>/update.json` 多的一欄 | 排序、標籤、篩選 |
| `severity` | 主任務與子任務身上的 `fac-sev-*` 標籤，取最高 | 標題後面的等級標示 |

沒有規格的任務沒有 `tier`，畫面用 `kind` 對應。舊的則沒有 `tier`，標籤與順序不變。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一天裡依三層排，同一層由新到舊 | 分組標題（廠主看過畫面稿，定案不加） |
| 標籤、篩選換成三層 | 等級參與排序 |
| 重大、重要多一個等級標示 | 舊的則補上 `tier`（上線之後不改） |
| `CLAUDE.md` 寫明這一欄怎麼填 | 改 `fac-*` |
| 預覽的初始資料涵蓋各種情況 | 改內頁（`UpdateLogDetail`）的標籤：需求只管列表與篩選 |
| 舊規格那一條標明被取代 | 改日期分組、一頁一週、縮圖、燈箱、搜尋、證據篩選 |

## 3. Boundary Commitments

| # | Boundary | 一句話 | 等誰 |
|---|---|---|---|
| 1 | 資料 | `update.json` 多一欄、API 多兩個欄位 | 無 |
| 2 | 初始資料 | 預覽的初始資料與它的涵蓋檢查 | 1 |
| 3 | 列表畫面 | 排序、標籤、篩選、等級標示 | 1、2 |
| 4 | 文件 | `CLAUDE.md` 規則、舊規格標明被取代 | 3 |

順序的理由：

- 2 排在 3 前面：畫面那一塊到驗證站要有東西可以錄（初始資料要先在）。
- 2 等 1：涵蓋檢查用伺服器的組裝函式算，要先有新欄位。
- 4 等 3：Requirement 7 第 2 條是「實作做完」才標，而且寫的規則要對得上實際做出來的樣子。

每一塊合併之後 CI 都綠：1 只加欄位，舊畫面不讀它們；2 只加資料與檢查；3 換畫面；4 只動文件。

## 4. Architecture

```mermaid
flowchart LR
  A[update.json 的 tier] --> C[組裝更新日誌]
  B[任務與子任務的 fac-sev 標籤] --> C
  C --> D[GET /api/update-log]
  D --> E[model.ts 排序與篩選]
  E --> F[UpdateLog 畫面]
```

| 節點 | 說明 |
|---|---|
| 組裝更新日誌 | 既有的純函式 `composeUpdateLog`。輸入沒有變，只多讀兩樣已經在手上的東西 |
| `model.ts` | 前端的純邏輯。排序、對應、篩選都放這裡，不放元件裡 |
| 畫面 | 只畫 `model.ts` 給的結果 |

## 5. File Structure Plan

| 檔案 | 新增或改 | 哪一塊 |
|---|---|---|
| `src/shared/update-log.ts` | 改：`UpdateLogItem` 多 `tier`、`severity`；多 `UpdateLogTier` 型別 | 1 |
| `src/server/update-log/update-log.ts` | 改：解析 `tier`、算 `severity` | 1 |
| `src/server/update-log/update-log.test.ts` | 改：補測試 | 1 |
| `seed/specs/ulog-t*/spec.json`、`seed/specs/ulog-t*/update.json` | 新增：新的初始資料 | 2 |
| `seed/issues.json` | 改：新增那幾筆任務與等級標籤 | 2 |
| `scripts/seed-verify.mjs` | 改：涵蓋檢查多數幾種情況 | 2 |
| `scripts/seed-verify.test.mjs` | 改 | 2 |
| `src/web/updatelog/model.ts` | 改：層的對應、排序、篩選 | 3 |
| `src/web/updatelog/model.test.ts` | 改 | 3 |
| `src/web/updatelog/UpdateLog.tsx` | 改：標籤、篩選選單、等級標示 | 3 |
| `src/web/updatelog/updatelog.css` | 改：三層標籤的顏色 | 3 |
| `src/web/updatelog/UpdateLog.test.tsx` | 改 | 3 |
| `CLAUDE.md` | 改：「更新日誌誰寫」 | 4 |
| `specs/update-log-redesign/requirements.md` | 改：標明被取代 | 4 |

資料夾 `seed/specs/` 的新名稱用 `ulog-t1`、`ulog-t2` 這樣的前綴，跟現有的 `ulog-a*`、`ulog-b*` 分開，不動舊的初始資料。

## 6. Components & Interfaces

### 6.1 資料（Full Block）

**型別。**

| 欄位 | 型別 | 說明 |
|---|---|---|
| `tier` | `"added" \| "improved" \| "fixed" \| null` | `update.json` 寫明的那一層。沒有規格、舊的、值不合法都是 `null` |
| `severity` | `SeverityLevel \| null` | 這一則的等級。讀不到是 `null` |

`UpdateLogTier` 是新型別，放在 `src/shared/update-log.ts`。三個值對到畫面詞：`added` 新增、`improved` 改進、`fixed` 修正。

**每個欄位的來源**（4.4）：

| 欄位 | 從哪來 |
|---|---|
| `tier` | `parseSpecUpdate` 讀 `update.json` 新增的 `tier` 欄 |
| `severity` | `IssueRef.labels` 經既有的 `deriveSeverity`（`src/shared/severity.ts`） |

兩個都是伺服器端組裝時就有的資料，不新增請求，不新增介面。

**`update.json` 的新欄位：** `tier`，值是 `"added"`、`"improved"`、`"fixed"` 之一。

**邊界條件：**

| 情況 | 結果 |
|---|---|
| `tier` 不是三個值之一（含型別不對、空字串） | `tier` 是 `null`，這一則其他欄位照讀，**不當成漏寫**。`title`、`summary`、`minor` 沒問題就照原本顯示 |
| `update.json` 解析失敗、其他欄位缺 | 照現在：整份當漏寫，`tier` 是 `null` |
| 有規格 | `severity` 取主任務與所有子任務（`parent` 等於主任務）裡最高的 |
| 沒有規格 | `severity` 只看它自己 |
| 某一筆讀不到等級（沒標籤、標籤互相矛盾） | 那一筆不參與比較。全部都讀不到就是 `null` |
| 最高要怎麼比 | 用 `compareSeverity`，不另寫一份大小 |

`parseSpecUpdate` 現在遇到壞的 `update.json` 回 `null`。多一欄之後，`tier` 壞掉不能讓整份回 `null`，不然一個壞值就讓整則變成「漏寫」（Requirement 1 第 3 條）。

### 6.2 初始資料（Summary Only）

加幾筆規格、`update.json` 與任務，涵蓋 Requirement 8 的五種情況。`seed-verify.mjs` 已有「更新日誌涵蓋」那一段，用同一個組裝函式從 `seed/` 算出清單再數；這一塊在那裡多數幾種情況，數字從 `seed/` 讀，不寫死。

### 6.3 列表畫面（Full Block）

純邏輯放 `model.ts`，元件只畫結果。

**層的對應。**

| 輸入 | 輸出 |
|---|---|
| `tier` 不是 `null` | 就是它 |
| `tier` 是 `null`，`kind` 是功能或文案 | 改進 |
| `tier` 是 `null`，`kind` 是修錯 | 修正 |

這個對應只用在排序與篩選。**標籤另外判**（見下表），因為舊的則排序時當成改進或修正，標籤卻不能變。

**左邊的標籤。**

| 這一則 | 標籤 |
|---|---|
| `tier` 不是 `null` | 新增（綠）、改進（藍）或修正（灰） |
| `tier` 是 `null`，有規格 | 舊的標籤：功能、修錯、文案 |
| 沒有規格（`spec` 是 `null`） | 照上面的對應：功能與文案是改進，修錯是修正 |

**每一天裡的順序**（`dayGroups` 的結果）：

| 情況 | 順序 |
|---|---|
| 這一天沒有任何一則的 `tier` 不是 `null` | 照現在的順序，不套對應 |
| 其他 | 一般的則依「新增、改進、修正」排，同一層保持輸入的順序（輸入已經是由新到舊）。小事照舊收在最後，不參與 |

「這一天有沒有任何一則有這一欄」只看 `tier`。沒有規格的任務標籤是新的，但不算有這一欄，所以一天只有它們時順序照舊。

排序用穩定排序。等級不是排序鍵。篩選或搜尋進行時，所有則直接列出，小事也在最後。

**篩選。** 「類型」選單只有三個選項：新增、改進、修正。多選，同組任一符合。比對用上面的對應。選項後面的數字是全部資料裡落在那一層的則數。

| 網址的 `kind` | 處理 |
|---|---|
| `added`、`improved`、`fixed` | 套用 |
| 舊的 `feature`、`bug`、`copy` | 丟掉。已經存的舊網址就是沒有篩選，不報錯 |
| 其他 | 丟掉（跟現在壞的值一樣） |

`Filter.kinds` 的型別從 `UpdateLogKind[]` 換成 `UpdateLogTier[]`。

**畫面上的每一個欄位**（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 左邊的標籤 | `UpdateLogItem.tier`、`UpdateLogItem.kind`、`UpdateLogItem.spec`（都已經在回應裡或由 1 新增） |
| 標題後的等級標示 | `UpdateLogItem.severity`（1 新增） |

**等級標示。** 只有 `severity` 是 `major` 或 `important` 才畫，放在標題後面，用現有的 `SeverityBadge`（傳入 `{ level, labels: [], conflict: false }`），不新寫樣式。`null`、`notice`、`normal` 不畫。

**手機。** 同一份邏輯。手機一列是「標籤在上、標題一行」，等級標示跟在標題後面。

### 6.4 文件（Summary Only）

`CLAUDE.md`「更新日誌誰寫」：

- 有規格的功能，規格站寫 `update.json` 多填 `tier`，並寫三層各自怎麼判（新增是以前做不到或看不到、現在可以；改進是以前就有、現在更快更清楚更順；修正是以前壞掉，或只調了外觀）。
- 沒有規格的任務不填，由類型對應。
- 欄位表多一列。

`specs/update-log-redesign/requirements.md` 的 Requirement 3 第 4 條，在類型選項那裡加一行註記：已被 `update-log-order` 取代。只加註記，不改原條文。

## 7. Data Models

只多兩個欄位，見 6.1。沒有新的儲存，沒有資料搬移。

## 8. System Flows

一次請求怎麼走：

1. 畫面開啟更新日誌，打 `GET /api/update-log`（既有）。
2. 伺服器讀快取好的清單。快取背後的重算由既有機制決定（`snapshot.ts`），**這一筆不改它的節奏**。
3. 重算時 `composeUpdateLog` 對每一則多讀一個欄位、多比一次等級。
4. 畫面用 `model.ts` 排序與篩選，全部在瀏覽器裡。

**多久一次 × 一次多貴**（4.6）：

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 重算 | 跟現在一樣，這一筆不改 | 多的是：每一則遍歷它的子任務、做幾次標籤比對。資料已經在記憶體裡，沒有新的讀取或請求 |
| 前端排序與篩選 | 篩選、搜尋改變時 | 對目前這一週的則（或篩選時全部）排一次，是 `useMemo` 裡的一個穩定排序 |

這一筆不新增路由、輪詢或計時器，所以不排請求預算的測試。

## 9. Testing Strategy

| 層 | 怎麼驗 |
|---|---|
| 組裝（單元測試） | `tier` 三個合法值、不合法值、缺；壞的 `tier` 不讓整則變漏寫；`severity` 取主任務與子任務最高、沒有規格只看自己、讀不到的那一筆被略過 |
| 純邏輯（單元測試） | 對應、標籤判斷、一天裡的順序（三層齊、新舊混合、整天都沒有這一欄、小事在最後、同一層由新到舊）、篩選含舊的則被對應、舊網址參數被丟掉 |
| 畫面（元件測試） | 三種標籤與顏色的 class、重大與重要有標示而留意與一般沒有、手機同樣成立、「類型」選單只有三個 |
| 初始資料 | `seed-verify` 數出 Requirement 8 的五種情況 |
| 證據 | 驗證站在預覽裡錄：一天有三層、寫入順序與顯示順序不同；新舊混合的一天；篩選選改進時舊的功能與文案也在 |

## 10. Integration & Migration Notes

上線順序就是 3 的順序：1、2、3、4。

- 1 上線後，API 多兩個欄位，舊畫面不讀，照常。
- 3 上線後排序與標籤才變。
- 已經存在瀏覽器裡的舊篩選（`feature`、`bug`、`copy`）：`viewState` 只在記憶體裡，重新整理就沒了；網址裡的由 6.3 的表處理。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 規格站忘了填 `tier` | 那一則維持舊標籤與舊的排序位置，不會消失（Requirement 6 第 4 條）。`CLAUDE.md` 的規則是唯一的提醒，沒有程式擋。新的則漏填要看更新日誌才發現 |
| 「這一天沒有任何一則有這一欄」的判法 | 沒有規格的任務不算有這一欄。這是照工人建議定的（requirements 第 4 題），猜錯了只改 6.3 的順序那一格 |
| 內頁還是舊標籤 | 列表與內頁的詞暫時不一致。需求沒有包含內頁，要改另開一筆 |
| 舊的 `kind` 網址 | 丟掉篩選而不是對應。猜錯了改 6.3 的網址表 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1、2、3 條 | 6.1 資料 |
| Requirement 1 第 4、5、6 條 | 6.4 文件（`CLAUDE.md` 的判斷寫法） |
| Requirement 2 第 1、2、3、4、5、7 條 | 6.3 列表畫面（順序） |
| Requirement 2 第 6 條 | 6.3 列表畫面（不動 `weeksOf`、`weekLabel`） |
| Requirement 3 第 1、2、3、4 條 | 6.3 列表畫面（標籤） |
| Requirement 4 第 1、3、4 條 | 6.3 列表畫面（等級標示） |
| Requirement 4 第 2、5 條 | 6.1 資料（`severity`） |
| Requirement 5 第 1、2、3、4 條 | 6.3 列表畫面（篩選） |
| Requirement 6 第 1、2、3 條 | 6.4 文件 |
| Requirement 6 第 4 條 | 6.1 資料（`tier` 缺或壞） |
| Requirement 7 第 1、2 條 | 6.4 文件 |
| Requirement 7 第 3 條 | 這份設計沒有寫 code 以外的檔案；規格站只寫 `specs/` |
| Requirement 8 第 1、2、3、4、5 條 | 6.2 初始資料 |
