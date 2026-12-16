# 設計文件 — update-log

## 1. Overview

把「規格書」頁換成「更新日誌」。資料來源只用控制台已經在讀並快取的三樣：任務清單（`listTasks`）、PR 清單（`listPulls`）、規格檔案（`listSpecFiles`）。新增一支唯讀 API `GET /api/update-log`，在 server 把它們合成一份已上線的清單；前端依廠主本機時區分組、篩選、搜尋。

一則的白話標題與說明是檔案，跟著各站的 PR 進預設分支：有規格的放 `specs/<名稱>/update.json`，沒規格的放 `docs/update-log/<任務編號>.json`。不存狀態，不新增任何寫入動作。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `GET /api/update-log`、更新日誌頁（桌面、手機、內頁）、改名 | 圖（Requirement 3 第 7 條，要廠主答的那一處） |
| `update.json` 與 `docs/update-log/<N>.json` 的格式與讀取 | 編輯一則的入口（Requirement 8 第 5 條） |
| `CLAUDE.md` 寫「誰寫、什麼時候寫」 | 改 `fac-*`、新增站、關卡、工人 |
| 舊資料補寫與抽查清單 | 機械檢查「舊的一則被改」（另開一筆） |
| 預覽初始資料、展示版 | 為了它多打 GitHub 的請求 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 資料與 API | `update.json` 與 `docs/update-log/` 的格式、讀取來源放寬、`GET /api/update-log`、預覽初始資料、展示版放行 | 無 |
| 2 | 更新日誌頁（桌面） | 改名、清單、篩選與搜尋、展開、內頁、`#/specs` 導向、規格功能頁上一層連結 | 1 |
| 3 | 手機 | 手機分頁列改名、手機清單、手機內頁 | 1、2（共用清單的篩選邏輯） |
| 4 | 名詞與規則 | `CONTEXT.md` 三個新詞與移除「規格書頁」、`CLAUDE.md` 寫第 7 條規則 | 無 |
| 5 | 舊資料補寫 | 約 134 則 `update.json`、約 40 個 `docs/update-log/<N>.json`、PR 內文抽查清單 | 1（格式） |

第 5 塊最後做，一個 PR 一次合併（Requirement 9 第 6 條）。第 2、3 塊畫面要錄的資料靠第 1 塊的預覽初始資料，所以第 1 塊排在畫面前。

## 4. Architecture

```mermaid
flowchart LR
  A[listTasks] --> D[update-log 合成]
  B[listPulls] --> D
  C[listSpecFiles] --> D
  D --> E[GET /api/update-log]
  E --> F[更新日誌頁]
  C --> G[GET /api/specs/名稱]
  G --> H[內頁的三份文件]
  F --> H
```

| 元件 | 說明 |
|---|---|
| 合成 | server 純函式。輸入三份既有資料，輸出扁平的一則清單。不打任何新請求 |
| `/api/update-log` | 唯讀。讀取失敗回 502 與原因 |
| 前端 | 拿到扁平清單，在本機時區分日、篩選、搜尋。內頁的文件沿用 `/api/specs/:feature` |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/server/update-log/update-log.ts` | 新增：合成函式、`update.json` 與 `<N>.json` 的解析 | 1 |
| `src/shared/update-log.ts` | 新增：`UpdateLogItem`、`UpdateLogResponse` 型別 | 1 |
| `src/server/routes/read.ts` | 改：加 `GET /api/update-log` | 1 |
| `src/server/source/github.ts` | 改：`listSpecFiles` 與 `listSpecFilesLight` 的樹篩選多收 `docs/update-log/` | 1 |
| `src/server/source/seed.ts` | 改：seed 來源同樣收 `docs/update-log/` | 1 |
| `seed/` 底下的初始資料 | 改：加多天、同一天超過 8 則、只有小事的一天、漏寫、一個空的類型 | 1 |
| `src/web/updatelog/UpdateLog.tsx` | 新增：頁面、日組、一則、小事 | 2 |
| `src/web/updatelog/useUpdateLog.ts` | 新增：讀 API、篩選、搜尋、分日 | 2 |
| `src/web/updatelog/UpdateLogDetail.tsx` | 新增：內頁 | 2 |
| `src/web/specs/SpecIndex.tsx` | 刪：被更新日誌取代。`SpecItem` 型別搬到 `src/shared/update-log.ts` 或留在原處的共用檔 | 2 |
| `src/web/route.ts` | 改：加 `update-log` 與其內頁的路由；`#/specs` 導向更新日誌 | 2 |
| `src/web/App.tsx` | 改：`SpecIndex` 換成更新日誌 | 2 |
| `src/web/nav/NavBar.tsx` | 改：標籤改「更新日誌」 | 2 |
| `src/web/nav/navModel.ts` | 改：麵包屑「規格書」改「更新日誌」，規格功能頁的上一層指向更新日誌 | 2 |
| `src/web/specs/SpecPage.tsx` | 改：上一層連結文字 | 2 |
| `src/web/mobile/MobileShell.tsx` | 改：分頁列標籤 | 3 |
| `src/web/mobile/MobileSpecs.tsx` | 改：清單換成手機更新日誌；內頁沿用，返回鈕寫「更新日誌」 | 3 |
| `CONTEXT.md` | 改：加「更新日誌」「一則」「小事」，移除「規格書頁」 | 4 |
| `CLAUDE.md` | 改：加「更新日誌誰寫」一段 | 4 |
| `specs/<名稱>/update.json` | 新增（約 134 個） | 5 |
| `docs/update-log/<N>.json` | 新增（約 40 個） | 5 |

### 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是。這一筆不改合約宣告，檔案清單已拿掉；原本寫「不改」被比對誤認 | 不用等 |

## 6. Components & Interfaces

### 6.1 資料與 API（Full Block）

**一則的檔案。**

| 檔案 | 誰寫 | 欄位 |
|---|---|---|
| `specs/<名稱>/update.json` | 規格站 | `title`（白話標題）、`summary`（一兩句）、`minor`（畫面上看不出差別就 `true`） |
| `docs/update-log/<任務編號>.json` | 實作站 | `title`（白話標題）。沒有 `summary`，沒有 `minor`：它本來就是小事 |

兩種都只在上線前由工人寫一次，上線後不改（Requirement 8）。解析失敗、欄位缺、型別不對，都當成「漏寫」處理，不丟例外。

**讀取來源。** `listSpecFiles` 現在只收 `specs/`。放寬成也收 `docs/update-log/`，這樣一則的檔案跟規格同一次讀、同一份快取，不多打請求（Requirement 10 第 3 條）。`listSpecs`、`readSpec` 與標註畫面都用 `specs/<名稱>/` 的前綴挑檔，不會讀到 `docs/update-log/`。

**API 回應。**

```ts
interface UpdateLogItem {
  issue: number;            // 主任務編號
  title: string;            // 白話標題；漏寫時是任務原本的標題
  summary: string;          // 漏寫與小事是 ""
  kind: "feature" | "bug" | "copy";
  shipped_at: string;       // 任務關掉的時間，ISO 8601
  spec: string | null;      // 有規格才有名稱，內頁用它讀文件
  minor: boolean;           // 收進小事
  missing: boolean;         // 漏寫
}
type UpdateLogResponse = { items: UpdateLogItem[] };
```

| 欄位 | 在伺服器側從哪裡來 |
|---|---|
| `issue`、`shipped_at` | `IssueRef.number`、`IssueRef.closed_at` |
| `kind` | `IssueRef.labels` 的 `fac-kind-*`。沒有類型標籤的任務不放（拿不到類型就沒法篩，列進第 11 節） |
| `title`、`summary`、`minor` | 該功能的 `update.json`，或 `docs/update-log/<N>.json` |
| `spec` | `spec.json` 的 `issue` 等於這一筆，取目錄名 |
| 已上線 | `state === "closed"` 且 `matchPulls(issue, pulls)` 有 `state === "merged"` 的一筆 |

**合成規則。**

1. 候選：已關、有已合併的 PR、不帶 `fac-kind-chore`。
2. 排除子任務：有規格的功能，其子任務標題是 `<功能> 第 <K> 塊：…`（規格站開子任務的固定格式）；候選裡標題符合 `第 \d+ 塊：` 的不放。
3. 有規格的功能，要等 `spec.json` 的 `phase` 是 `done` 才放（Requirement 2 第 4 條）。`phase` 還不是 `done` 的，即使主任務沒關也不出現；主任務關了而 `phase` 不是 `done` 時照樣不放，列進第 11 節。
4. 有規格：`update.json` 有、`minor` 不是 `true` → 一般的則；`minor: true` → 小事；沒有 → 漏寫，仍當一般的則（Requirement 8 第 2 條）。
5. 沒規格：`<N>.json` 有 → 小事，標題用它；沒有 → 漏寫，小事，標題用任務原本的標題（Requirement 8 第 3 條）。
6. 輸出依 `shipped_at` 由新到舊。

**錯誤。** 三份來源任何一份讀失敗，回 502 與原因，不回部分資料（Requirement 10 第 4 條）。

**展示版。** `/api/update-log` 在快照白名單的預設放行裡，欄位掃機密樣式；不放圖，本來就沒有。要在 `scripts/showcase/` 的樣本加這支，由第 1 塊處理（Requirement 10 第 1 條）。

**預覽初始資料。** `seed/` 加足夠的任務與規格，涵蓋：多天、某一天超過 8 則、只有小事的一天、漏寫的一則（有規格與沒規格各一）、某個類型一則都沒有（Requirement 10 第 5 條）。

### 6.2 更新日誌頁（桌面）（Full Block）

畫面欄位與來源：

| 畫面上的 | 從哪裡來 |
|---|---|
| 日期標題、分組 | `UpdateLogItem.shipped_at`，前端用本機時區換算 |
| 標題、說明 | `UpdateLogItem.title`、`summary` |
| 類型標籤 | `UpdateLogItem.kind` |
| 編號 | `UpdateLogItem.issue` |
| 小事的件數、一筆一行 | `minor === true` 的項目，類型、標題、編號同上 |
| 內頁的需求、設計、拆單 | 既有 `GET /api/specs/:feature` 的 `SpecFeature.files`，用 `UpdateLogItem.spec` 當 `:feature` |
| 內頁「連到任務」 | `UpdateLogItem.issue` 組出任務頁網址（既有 `#/tasks/<N>` 路由） |

**狀態。** 篩選（全部、功能、修錯、文案）、搜尋字串、各日展開狀態都放前端狀態，不存任何東西（Requirement 4 第 8 條）。

**邊界條件。**

| 情況 | 行為 |
|---|---|
| 清單是空的 | 「還沒有更新」 |
| 篩選或搜尋後沒有符合 | 「沒有符合的更新」 |
| 一天一般的則超過 8 則 | 先顯示 8 則，「再看 N 則」 |
| 篩選或搜尋有字 | 有符合的那一天的小事自動展開，N 是符合的件數；沒符合的那天不顯示 |
| 一天只有小事 | 標題寫「修了 N 件小事」，沒有「另外」 |
| 讀取中、讀取失敗 | 照控制台其他頁（`useReadyWhen` 與 `role="alert"` 帶原因） |
| 內頁的某一份文件讀不到 | 那個分頁寫讀不到與原因，不畫成空的（Requirement 5 第 6 條） |

**返回。** 內頁的篩選與搜尋放在網址的查詢參數，返回鈕回到同一個網址（Requirement 5 第 5 條）。

**路由。** `#/specs` 導向更新日誌（Requirement 6 第 3 條）。`#/specs/<名稱>` 是規格功能頁，不動；內頁用另一個路徑，例如 `#/update-log/<任務編號>`，不跟規格功能頁混。

**內頁唯讀。** 三份文件只用既有的 markdown 渲染元件，不放 `ApprovalBar`、`SpecEditor`（Requirement 5 第 3 條）。

### 6.3 手機（Summary Only）

同一個 `useUpdateLog` 與同一份篩選邏輯，用手機的排版。內頁沿用 `MobileSpecs` 現有的三份文件排法，返回鈕寫「更新日誌」。不放核准、退回、編輯。`#/m/spec/<名稱>`（關卡頁）不動。

### 6.4 名詞與規則（Summary Only）

`CONTEXT.md`「這個產品」那一節加三個詞，各帶定義與 `_避免_`，並把用到「規格書頁」的條目改指更新日誌或規格功能頁。`CLAUDE.md` 的「這個產品」底下加一段，寫 Requirement 7 第 1 到 5、8 條：誰寫、什麼時候寫、放哪裡、規格站收尾前讀什麼、雜務與子任務不寫、上線後不改。不碰 `fac-*`。

### 6.5 舊資料補寫（Summary Only）

一個 PR 一次做完。讀規格與任務原文改寫成白話，語氣照 `docs/design/update-log/README.md` 的範例。PR 內文列各類筆數與抽出的 10 則（編號、原標題、補寫的標題與說明）。做的是一次性的寫檔，不留腳本進 repo。

## 7. Data Models

見 6.1 的 `update.json`、`<N>.json` 與 `UpdateLogItem`。沒有資料庫，沒有新的狀態檔。

## 8. System Flows

```mermaid
sequenceDiagram
  participant B as 瀏覽器
  participant S as server
  participant C as 既有快取
  B->>S: GET /api/update-log
  S->>C: listTasks、listPulls、listSpecFiles
  C-->>S: 快取內容
  S-->>B: items 清單
  B->>S: GET /api/specs/名稱 開內頁才打
```

**多久被叫一次 × 一次多貴（4.6）。** 路由只在開頁時打一次，不輪詢、不計時器。一次做的事：讀三份已快取的清單、解析約 175 個小 JSON、合成一份。沒有任何新的 GitHub 請求。開著頁不會每秒重讀。時鐘與資料分開：頁面上的日期分組是用已拿到的 `shipped_at` 在本機算，不隨時間重讀。

**預覽造情境。** 這一筆不新增網址參數或造情境的方法，只靠初始資料，所以不改 `contract.json` 的 `preview.scenarios`。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 合成函式 | 已上線的判斷、`fac-kind-chore` 排除、子任務標題排除、`phase` 不是 `done` 不放、`minor` 進小事、漏寫（有規格、沒規格）、壞掉的 `update.json`、沒有類型標籤 |
| API | 三份來源任一失敗回 502 與原因 |
| 請求預算 | 一次 `GET /api/update-log` 對 GitHub 的請求數是 0（用已快取的 stub，數呼叫次數，超過就紅）；開頁後 10 秒內 `GET /api/update-log` 只被叫 1 次。跑在 `checks.json` 的 `commands.test` 裡 |
| 前端 | 本機時區分日（含跨午夜的時間）、篩選、搜尋、一天 8 則、小事自動展開、無符合、只有小事的一天、返回帶回篩選 |
| 名詞 | `src` 底下除了指文件本身，不再有「規格書」字樣（grep 測試）；`CONTEXT.md` 沒有「規格書頁」 |
| 補寫 | 每個已上線、有規格的功能有 `update.json`；每個已上線、沒規格的任務有 `<N>.json`；子任務與雜務沒有 |
| 驗證站證據 | 桌面清單、內頁、手機清單、篩選與搜尋、一天超過 8 則、只有小事的一天、漏寫、讀取失敗、展示版 |

## 10. Integration & Migration Notes

順序：第 1 塊先，第 2、3 塊接著，第 4 塊可以與第 1 塊並行，第 5 塊最後。第 5 塊合併之前，更新日誌只有初始資料以外的少數則，這段時間廠主會看到大部分任務是「漏寫」，這是預期的；第 5 塊一次補齊。

第 1 塊放寬 `listSpecFiles` 的樹篩選，會讓快取多存約 40 個小檔，不改現有消費者的行為。

## 11. Open Questions / Risks

| # | 風險 | 處理 |
|---|---|---|
| 1 | 子任務靠標題 `第 K 塊：` 排除。舊的子任務標題若不是這個格式，會被當沒規格的任務放進小事 | 補寫時全部掃一遍，不符格式的列進 PR 內文；實作站規則也寫「子任務不寫那一行」 |
| 2 | `phase` 不是 `done` 但主任務關了的功能不會出現 | 預期是規格站漏了收尾；這種功能當天不顯示。若補寫時發現，列進 PR 內文 |
| 3 | 沒有 `fac-kind-*` 標籤的已關任務拿不到類型，現在不放 | 補寫時列出筆數；要放成「其他」是另一個決定 |
| 4 | 放寬 `listSpecFiles` 的篩選動到共用的讀取來源，標註與規格頁都在用 | 6.1 說明前綴都帶 `specs/<名稱>/`；測試覆蓋 `listSpecs`、`readSpec` 不受影響 |
| 5 | 補寫 174 筆靠一次性改寫，白話品質不一 | Requirement 9 第 5 條的 10 則抽查 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊（第 6 節） |
|---|---|
| Req 1.1–1.4 | 6.2（頁面標題、導覽列）、6.3（分頁列）、6.2 內頁返回鈕 |
| Req 1.5–1.6 | 6.4 |
| Req 2.1–2.6 | 6.1 合成規則 |
| Req 2.7 | 6.2 狀態（前端用本機時區分日） |
| Req 3.1–3.2 | 6.1 `UpdateLogItem.kind`、`title`、`summary` |
| Req 3.3–3.6 | 6.1 合成規則第 4、5 點；6.2 邊界條件 |
| Req 3.7 | 6.1（欄位不含圖） |
| Req 4.1–4.8 | 6.2 狀態與邊界條件 |
| Req 5.1–5.6 | 6.2 內頁、返回、唯讀 |
| Req 6.1–6.2 | 6.2 路由（`#/specs/<名稱>` 不動） |
| Req 6.3–6.4 | 6.2 路由、`navModel.ts`、`SpecPage.tsx` |
| Req 6.5 | 6.3 |
| Req 7.1–7.8 | 6.4；6.1 兩種檔案的格式 |
| Req 8.1–8.3 | 6.1 合成規則第 4、5 點 |
| Req 8.4–8.5 | 6.4（上線後不改）；6.2（沒有編輯入口） |
| Req 9.1–9.6 | 6.5 |
| Req 10.1–10.2 | 6.1 展示版 |
| Req 10.3 | 6.1 讀取來源、第 8 節、第 9 節請求預算 |
| Req 10.4 | 6.1 錯誤 |
| Req 10.5 | 6.1 預覽初始資料 |
| Req 11.1–11.3 | 6.3 |
