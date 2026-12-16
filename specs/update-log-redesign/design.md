# 設計文件 — update-log-redesign

## 1. Overview

把更新日誌、已上線的規格頁、任務頁的規格站換成同一套版面，並拿掉舊的規格功能頁。畫面照 `docs/design/update-log-redesign/` 的原稿，不重畫。

要改的有四件事：

- **資料。** `GET /api/update-log` 的每一則多帶證據清單；server 留上一次的結果（快取），進來馬上回，背景再查有沒有新的。
- **文件顯示。** 控制台唯一的 markdown 元件 `Text` 加上表格、流程圖、範本中文標題、驗收條件編號。
- **三個畫面。** 更新日誌（列、小事、分週、篩選、搜尋、縮圖、燈箱）、已上線的規格頁（上半標題與證據、下半四個分頁、右側目錄）、任務頁規格站（同一套文件區、底部固定的核准與退回、拆單）。
- **拿掉舊頁。** 標註先搬進規格站的「畫面」分頁，再拿掉 `#/specs/<名稱>` 與編輯，舊網址導向新頁。

不存狀態，不新增寫入動作。核准與退回照舊走既有的規格動作。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `UpdateLogItem` 加證據、server 結果快取與背景更新 | 證據說明改白話（驗證站的事，Requirement 6 第 7 條、待開的任務） |
| `Text` 加表格、流程圖、中文標題、編號 | 錄影解析度、規格文件編輯 |
| 更新日誌、規格頁、規格站三個畫面，桌面與手機 | 手機規格頁 `#/m/spec`、`#/m/specs` 拿掉 |
| 標註搬家、舊頁拿掉、舊網址導向 | 展示版放證據檔、燈箱、證據篩選 |
| 預覽初始資料（含小的證據檔） | 導覽列、任務頁上半部、七站的樣子 |
| 舊規格 `specs/update-log/` 標明被取代、`CONTEXT.md` | 改 `fac-*`、改 `SPEC.md` 不變量 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 依賴 |
|---|---|---|---|
| 1 | 證據挑選、API、快取 | 證據挑選函式、`UpdateLogItem.evidence`、server 結果快取與背景更新、`GET /api/update-log` 新回應 | 無 |
| 2 | 預覽初始資料 | `seed/` 的多週資料、證據檔、有流程圖與表格的文件、有畫面方案的規格、三種狀態的規格站 | 1（欄位形狀） |
| 3 | 文件顯示 | `Text` 的表格、流程圖、中文標題、驗收條件編號；共用的文件區元件（分頁、右側目錄） | 無 |
| 4 | 更新日誌（桌面） | 一列、小事、分週、篩選、搜尋、縮圖、燈箱、讀取畫面、返回位置 | 1、2 |
| 5 | 已上線的規格頁 | 上半標題與證據、下半四個分頁、拆單、`#/update-log/<N>` 的新版面（含手機版型） | 3、4（燈箱與返回） |
| 6 | 任務頁規格站 | 文件區換成共用元件、狀態分頁、底部固定列、拆單加子任務、畫面分頁與標註 | 3 |
| 7 | 拿掉舊頁 | 刪舊頁與編輯、舊網址導向、卡片連結改連規格站、舊規格註記、`CONTEXT.md` | 5、6 |
| 8 | 手機 | 手機更新日誌一列、手機規格站固定底部、燈箱雙指縮放 | 4、5、6 |
| 9 | 展示版 | 展示版的更新日誌唯讀、縮圖整格不顯示、不放燈箱與證據篩選 | 1、4、5 |

第 2 塊排在畫面前：第 4、5、6 塊要錄的情況全靠它。第 1 塊先放一個最小的新回應（`evidence` 先是空陣列），合併後 CI 照樣綠。第 7 塊最後，因為它要等標註在規格站能用。

## 4. Architecture

```mermaid
flowchart LR
  A[listTasks / listPulls / listSpecFiles] --> B[composeUpdateLog]
  L[本機證據資料夾] --> P[pickEvidence]
  P --> B
  B --> S[結果快取 snapshot]
  S --> R[GET /api/update-log]
  R --> UI[更新日誌]
  UI --> D[規格頁]
  T[任務頁規格站] --> DOC[共用文件區]
  D --> DOC
  DOC --> X[Text 文件顯示]
```

| 元件 | 說明 |
|---|---|
| `pickEvidence` | 純函式。輸入一個 PR 的證據檔名清單與合併的 head commit，輸出放進一則的圖與影片 |
| snapshot | server 記憶體裡的上一次結果，副本。也寫進既有的磁碟快取，重啟後還在；丟了只是慢 |
| 背景更新 | 進更新日誌時起一次，重用既有的讀取（`listTasks`、`listPulls`、`listSpecFiles`），不開新路徑 |
| 共用文件區 | 四個分頁與右側目錄，規格頁與規格站共用，差在有沒有證據與底部列 |
| `Text` | 一個元件。風險說明、證據說明、任務內文、規格都經過它 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/server/update-log/pick-evidence.ts` | 新增：證據挑選純函式 | 1 |
| `src/server/update-log/update-log.ts` | 改：每一則帶 `evidence` | 1 |
| `src/server/update-log/snapshot.ts` | 新增：結果快取、背景更新、整份替換 | 1 |
| `src/server/local/evidence-files.ts` | 改：能列出某個 commit 資料夾底下的檔案 | 1 |
| `src/server/source/types.ts` | 改：`listEvidence` 的回傳帶 commit 資料夾 | 1 |
| `src/server/source/seed.ts` | 改：seed 的證據用同樣的資料夾形狀 | 1 |
| `src/server/routes/read.ts` | 改：`GET /api/update-log` 走 snapshot | 1 |
| `src/shared/update-log.ts` | 改：`EvidenceRef`、`UpdateLogResponse` 加欄位 | 1 |
| `seed/issues.json` | 改：加多週、一週空、一天重點加小事、一天只有小事的任務 | 2 |
| `seed/pulls.json` | 改：對應的已合併 PR | 2 |
| `seed/evidence/` | 新增：小的圖與影片檔（多個 PR） | 2 |
| `seed/specs/` | 改：有流程圖與表格的文件、有畫面方案的規格、三種狀態的規格站 | 2 |
| `seed/update-log/` | 改：對應的小事檔 | 2 |
| `scripts/seed-verify.mjs` | 改：檢查上面各種情況都在 | 2 |
| `package.json` | 改：加 `remark-gfm`、`mermaid` | 3 |
| `package-lock.json` | 改：跟著 `package.json` | 3 |
| `src/web/Text.tsx` | 改：表格、流程圖、中文標題、編號 | 3 |
| `src/web/doc/titles.ts` | 新增：範本標題對照表與編號規則 | 3 |
| `src/web/doc/remarkSpecDisplay.ts` | 新增：只改顯示的 markdown 外掛 | 3 |
| `src/web/doc/MermaidBlock.tsx` | 新增：流程圖，載入時才取套件 | 3 |
| `src/web/doc/SpecDocs.tsx` | 新增：四個分頁、右側目錄的共用文件區 | 3 |
| `src/web/doc/Outline.tsx` | 新增：目錄 | 3 |
| `src/web/doc/TasksTab.tsx` | 新增：拆單分頁，一筆一列 | 5 |
| `src/web/doc/parseTasks.ts` | 新增：把 `tasks.md` 拆成列 | 5 |
| `src/web/updatelog/UpdateLog.tsx` | 改：新的一列、小事、分週 | 4 |
| `src/web/updatelog/model.ts` | 改：分週、篩選、搜尋、小事收合的純函式 | 4 |
| `src/web/updatelog/useUpdateLog.ts` | 改：讀 snapshot 回應、更新中輪詢 | 4 |
| `src/web/updatelog/Thumbs.tsx` | 新增：縮圖列與 `+N` | 4 |
| `src/web/updatelog/Lightbox.tsx` | 新增：燈箱 | 4 |
| `src/web/updatelog/viewState.ts` | 新增：返回位置的記憶體狀態 | 4 |
| `src/web/updatelog/UpdateLogDetail.tsx` | 改：規格頁新版面 | 5 |
| `src/web/load/pageNeeds.ts` | 改：更新日誌的讀取項目 | 4 |
| `src/web/task/stations/Spec.tsx` | 改：文件區換成共用元件 | 6 |
| `src/web/task/SpecBar.tsx` | 新增：固定在底部的核准與退回 | 6 |
| `src/web/task/TaskPage.tsx` | 改：規格站掛 `SpecBar` | 6 |
| `src/web/task/ActionDock.tsx` | 改：規格站的核准退回改由 `SpecBar` 做 | 6 |
| `src/web/specs/annotate/AnnotatePage.tsx` | 改：入口改掛在規格站的畫面分頁 | 6 |
| `src/web/specs/SpecPage.tsx` | 刪：舊的規格功能頁 | 7 |
| `src/web/specs/SpecEditor.tsx` | 刪：編輯 | 7 |
| `src/web/route.ts` | 改：舊網址導向 | 7 |
| `src/web/App.tsx` | 改：拿掉舊頁的掛載 | 7 |
| `src/web/nav/navModel.ts` | 改：拿掉舊頁的麵包屑 | 7 |
| `src/web/mobile/MobileHome.tsx` | 改：卡片連結確認不連舊頁 | 7 |
| `specs/update-log/requirements.md` | 改：被取代的條目標明 | 7 |
| `CONTEXT.md` | 改：拿掉「修了 N 件小事」，「規格功能頁」改指新頁 | 7 |
| `src/web/mobile/MobileSpecs.tsx` | 改：手機更新日誌與規格頁版型 | 8 |
| `src/web/mobile/MobileSpec.tsx` | 改：手機規格站固定底部、共用文件區 | 8 |
| `src/web/mobile/mobile.css` | 改：手機的三處樣式 | 8 |
| `scripts/showcase/allowlist.mjs` | 改：更新日誌回應的證據欄位不進快照 | 9 |
| `scripts/showcase/snapshot.mjs` | 改：快照丟掉 `evidence` | 9 |
| `src/web/showcase/shim.ts` | 改：展示版不載縮圖、不放燈箱與證據篩選 | 9 |

### 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1562 | 不是，只是改同一個檔案 `src/server/routes/read.ts`。#1562 改的是 `/api/glossary`（種子模式的 `tip_order`），這一筆改的是 `/api/update-log` | 不用等 |

`update-log` 與 `update-log-shipped` 是已上線的規格，檔案已在 code 裡，不用等。Requirement 7 第 3 條說的關鍵詞說明元件由 #1562 做；這一筆只用現有的 `Tip`，不新增也不改它。

## 6. Components & Interfaces

### 6.1 證據挑選、API、快取（Full Block）

**證據來源。** 讀工廠目錄 `.factory/evidence/pr-<編號>/`，不打 GitHub（Requirement 6 第 8 條）。驗證站的產出路徑是 `pr-<編號>/<commit 前七碼>/`，底下有 `run1`、`run2`、`script`、`shots`。現在的 `createLocalEvidence` 只認 `pr-<編號>/shots` 與 `run1`，要放寬成認 commit 資料夾。

**`pickEvidence` 輸入與輸出。**

```ts
interface EvidenceRef {
  pull: number;         // 證據在哪個 PR 的資料夾
  path: string;         // 相對 pr-<編號>/，給既有的 /api/pulls/:n/evidence/* 讀
  kind: "image" | "video";
  name: string;         // 檔名，照顯示，不改寫
}
function pickEvidence(pull: number, headSha: string, files: EvidenceFile[]): EvidenceRef[];
```

**挑選規則。** 一個 PR 一個函式，名單由下面的規則依序刪（對應 Requirement 6）：

| 規則 | 怎麼判 |
|---|---|
| 只取最後那一版 | 路徑第一段是合併的 head commit 前七碼；沒有符合的資料夾，取檔案時間最新的那一個 commit 資料夾 |
| 不含退回過的舊版 | 其他 commit 資料夾整個丟掉 |
| 不含兩次比對 | `run2` 底下的丟掉，只留 `run1` 與 `shots` |
| 不含差異圖 | 檔名含 `diff`、`expected`、`actual` 的丟掉 |
| 不含畫面方案 | 路徑含 `ui/`、`plan`、`mockup` 的丟掉 |
| 不含同一件事第二次錄 | 去掉結尾 `-2`、`-retry`、`-again` 後同名的，只留第一個 |
| 不含首頁還打得開 | 檔名是 `home`、`smoke`、`landing`、`health` 開頭的丟掉 |
| 不含 `script/`、`snapshots/` | 腳本與基準圖，不是證據 |
| 只收圖與影片 | 副檔名 `.png .jpg .jpeg .webp .gif` 與 `.webm .mp4` |

規則靠檔名，是啟發式的。它的限制列在第 11 節。

**一則的證據怎麼湊。** 主任務與它每一個子任務（`IssueRef.parent` 等於主任務）各自找已合併的 PR（`matchPulls`，`state === "merged"`），每個 PR 跑一次 `pickEvidence`，接起來。順序：影片排在最後，圖在前（讓縮圖列先看到圖，錄影留一格）。

**API 回應。**

```ts
interface UpdateLogItem {   // 既有欄位不變
  evidence: EvidenceRef[];  // 新增。沒有就是 []
}
interface UpdateLogResponse {
  items: UpdateLogItem[];
  built_at: string;                  // 這份結果是什麼時候算的，ISO 8601
  refreshing: boolean;               // 背景正在更新
  refresh_error: { at: string; message: string } | null;
}
```

| 畫面上的 | 在畫面那一側從哪裡來 |
|---|---|
| 縮圖、`+N`、燈箱的清單 | `UpdateLogItem.evidence`（新增） |
| 縮圖的檔案 | 既有的 `GET /api/pulls/:number/evidence/*`，`pull` 與 `path` 來自 `EvidenceRef` |
| 「更新中」與上次讀到的時間 | `UpdateLogResponse.built_at`、`refreshing`（新增） |
| 更新失敗與時間 | `UpdateLogResponse.refresh_error`（新增） |
| 篩選的「有截圖、有錄影、沒有證據」 | 前端從 `evidence` 的 `kind` 算 |

**快取（Full Block）。** `snapshot.ts` 維護一份 `{ items, built_at }`。

1. 路由進來：有 snapshot，馬上回它，`refreshing` 依有沒有背景更新在跑；沒有 snapshot，同步算一份（走第 7 節的讀取畫面）。三份來源任一失敗而沒有 snapshot，回 502 與原因（沿用 `specs/update-log/` 的行為）。
2. 同時起一次背景更新，**一次只有一個在跑**，距離上一次起算不到 30 秒不重起。它用既有的 `listTasks`、`listPulls`、`listSpecFiles` 重算整份。
3. 算完與 snapshot 的內容比對。不同就**整份換掉**，包含被刪掉或改掉的舊則（Requirement 8 第 3 條）。相同只更新 `built_at`。
4. 背景失敗：snapshot 不動，`refresh_error` 記時間與原因，下一次進來清掉再試。
5. snapshot 也寫進既有的磁碟快取（`disk-store`）。讀不到或損毀當作沒有，重算。
6. 不新增 GitHub 讀取路徑：背景更新呼叫的就是 `GET /api/update-log` 原本呼叫的那三個，受既有的讀取預算約束（Requirement 8 第 7 條）。

**展示版。** 快照只留 `evidence` 以外的欄位，見 6.9。

### 6.2 預覽初始資料（Summary Only）

加足夠的任務、PR、規格與小的證據檔，涵蓋 Requirement 17 全部情況：多週、中間一週空、一天有重點也有小事、一天只有小事、有截圖、有錄影、只有錄影、沒有證據、多到出現 `+N`、一份有流程圖與表格、一份有畫面方案、規格站三種狀態。`seed-verify` 檢查每一種都在，並檢查檔案大小上限（單檔 ≤ 50 KB）。比對筆數一律從 `seed/` 讀出來。

### 6.3 文件顯示（Full Block）

`Text` 是唯一的 markdown 元件，改它，風險說明、證據說明、任務內文、規格就一起得到（Requirement 10 第 11 條）。

| 能力 | 做法 |
|---|---|
| 表格 | 加 `remark-gfm` |
| 流程圖 | 程式碼區塊語言是 `mermaid` 時，`MermaidBlock` 才用 `import("mermaid")` 動態載入；沒有流程圖的文件不載入。初始化 `securityLevel: "strict"` |
| 流程圖畫不出來 | 顯示原始碼，加一行「流程圖畫不出來」，原因照 mermaid 的錯誤訊息 |
| 原始 HTML | 照舊不加 `rehype-raw`，所以不執行 |
| 範本英文標題 | `remarkSpecDisplay` 外掛改標題節點的顯示字，對照表在 `titles.ts`，只在 `Text` 收到 `spec` 屬性時啟用（任務內文不被改字） |
| 驗收條件編號 | 同一個外掛：`Acceptance Criteria` 標題底下第一個有序清單，各項前面加上 `<需求編號>.<順序>`；需求編號從前面的 `Requirement N` 標題取 |
| 句子照原文 | 外掛只碰標題與清單的編號，不碰段落與清單項的文字 |

對照表（`titles.ts`）：

| 英文 | 顯示 |
|---|---|
| Overview | 概述 |
| Goals / Non-Goals | 做與不做 |
| Boundary Commitments | 邊界承諾 |
| Architecture | 架構 |
| File Structure Plan | 檔案結構規劃 |
| Components & Interfaces | 元件與介面 |
| Data Models | 資料模型 |
| System Flows | 系統流程 |
| Testing Strategy | 測試策略 |
| Integration & Migration Notes | 整合與遷移備註 |
| Open Questions / Risks | 待決問題與風險 |
| Requirements Traceability | 需求對照 |
| Acceptance Criteria | 驗收條件 |
| User Story | 使用者故事 |
| `Requirement N: <標題>` | `需求 N：<標題>` |

只改顯示：外掛作用在渲染用的語法樹，原文字串不被改寫（Requirement 10 第 10 條）。

**共用文件區 `SpecDocs`。** 輸入四份文件的內容與狀態，輸出四個分頁（需求、畫面、設計、拆單）與右側目錄。目錄由標題節點算出；窄螢幕時放在文件上方、預設收合。

| 欄位 | 從哪裡來 |
|---|---|
| 各分頁文件全文 | 既有 `SpecFeature.files`（`GET /api/specs/:feature`） |
| 分頁狀態：已核准、等你核准、還沒寫 | 既有 `gateStates(spec)`（`ApprovalBar.tsx`），讀 `spec.json` 的 `generated` 與 `approved` |
| 有沒有畫面分頁 | `SpecFeature.files` 裡有沒有 `ui/*.html` |
| 讀不到的那一份 | 該分頁寫讀不到與原因 |

### 6.4 更新日誌桌面（Full Block）

**純函式在 `model.ts`**（好測）：

| 函式 | 做什麼 |
|---|---|
| `weeksOf(items, tz)` | 依本機時區把則分成週，一週一頁，一天一組，空週不產生 |
| `filterItems(items, query)` | 類型（功能、修錯、文案）、證據（有截圖、有錄影、沒有證據）各自多選；搜尋比對標題、說明、任務編號 |
| `dayGroups(items, filtering)` | 一天的重點與小事。有重點也有小事：小事收在最後一則重點下方；沒有重點，或 `filtering` 為真：直接列 |

**畫面欄位與來源：**

| 畫面上的 | 從哪裡來 |
|---|---|
| 類型、標題、說明 | `UpdateLogItem.kind`、`title`、`summary` |
| 看規格、看任務 | `UpdateLogItem.spec`：有就是「看規格」進 `itemHref`；沒有是「看任務」進 `#/tasks/<issue>` |
| 縮圖列 | `UpdateLogItem.evidence` |
| 日期分組 | `UpdateLogItem.shipped_at`，本機時區 |
| 讀取畫面 | 既有的 `LoadingScreen`、`Tip`（首頁同一套），讀取項目由 `pageNeeds.ts` 加上更新日誌 |

**縮圖與延遲讀取。** `Thumbs` 量容器寬度，一格固定寬度，放得下幾張就放幾張，其餘 `+N`；有錄影就保留一格給它。縮圖用 `loading="lazy"`；錄影用 `preload="none"`，進到畫面附近才取。離開畫面不取消已讀的（Requirement 4 第 5 條，第 4 題的建議）。窄螢幕格子少，不橫向捲動。

**燈箱 `Lightbox`（Full Block）。**

| 項目 | 規則 |
|---|---|
| 開啟 | 從點的那一張的索引開始；索引是 `evidence` 的順序 |
| 切換 | 左右鍵與按鈕；側欄列全部，點了跳過去 |
| 縮放與拖曳 | 圖與影片都包在同一個可變形的容器，滾輪與雙指縮放，拖曳平移；縮放範圍 1 到 8 倍；切換時重置 |
| 影片播放列 | 影片的控制列放在容器外，固定在畫面下方，不跟著縮放 |
| 關閉 | Esc 與點燈箱外面；關閉後焦點回到點的那個縮圖，列表不動 |
| 讀不到 | `onError` 時那一格寫「讀不到」，不留空白 |

**狀態。** 分頁、篩選、搜尋放網址查詢參數（沿用 `parseQuery`）。展開的列與捲動位置放 `viewState.ts` 的記憶體物件。**不寫任何儲存**（Requirement 3 第 8 條）。從規格頁或任務頁返回時，從 `viewState` 還原頁、篩選、搜尋、展開與捲動（Requirement 3 第 9 條）。

**背景更新的顯示。** 回應 `refreshing` 為真時顯示「更新中」與 `built_at`；前端每 2 秒再讀一次，直到 `refreshing` 為假或超過 15 次。`refresh_error` 非空：顯示更新失敗與時間，繼續顯示舊資料。舊資料不標成剛讀到的：時間永遠是 `built_at`。

**邊界條件：**

| 情況 | 行為 |
|---|---|
| 沒有任何一則 | 「還沒有更新」 |
| 篩選或搜尋後沒有 | 「沒有符合的更新」 |
| 某則沒有證據 | 縮圖位置整格不留 |
| 某則 `spec` 為空 | 動作鈕寫「看任務」 |
| 讀取失敗 | 沿用控制台其他頁的 `role="alert"` 帶原因，不畫成空清單 |

### 6.5 已上線的規格頁（Full Block）

路由維持 `#/update-log/<任務編號>`。上半：標題、類型、上線日、任務編號、說明（`UpdateLogItem`）與證據（縮圖列加同一個燈箱）。下半：`SpecDocs`。唯讀：不放 `ApprovalBar`、不放編輯。沒有 `ui/*.html` 就不顯示「畫面」分頁。

**拆單分頁。** `parseTasks` 把 `tasks.md` 拆成列：每一個頂層項目（`- [ ] 1. …`）一列，底下的子項、完成狀態、`_偏離原計畫_` 是列的內容。點一列在原地展開。有 `_偏離原計畫_` 的列加標記。已上線的規格頁沒有子任務資料，只顯示 `tasks.md` 的列。

**返回。** 返回鈕回 `#/update-log`，帶原本的查詢參數；`viewState` 還原其餘。

### 6.6 任務頁規格站（Full Block）

`Spec.tsx` 的文件區換成 `SpecDocs`，不放證據。

| 項目 | 規則 |
|---|---|
| 分頁狀態 | 每個分頁標題後面寫「已核准」「等你核准」「還沒寫」，來自 `gateStates` |
| 進來先開哪個 | `approvableGate` 有就開它；沒有就開最後一份 `generated` 的 |
| 還沒寫 | 該分頁 `disabled`，不能點 |
| 固定在底部 | `SpecBar`：`position: sticky; bottom: 0`，文件捲動時不消失 |
| 退回 | 按「退回」才顯示原因輸入欄；原因空白時送出鈕 `disabled` |
| 全文 | `SpecBar` 標明正在處理哪一道；文件區在它旁邊。若廠主切到別的分頁，`SpecBar` 顯示「看這一道的全文」連結，點了切回那個分頁（`SPEC.md` 不變量 8） |
| 其他東西 | 決定過的（`decisionsFor(task,"spec")`、`Decided`）、其他動作照舊保留 |
| 拆單 | 分頁內容是 `tasks.md` 的列，每一列對上子任務（`RelationView.children`，用 `第 K 塊：` 的標題對）與進度（子任務開或關、標籤） |

**畫面分頁與標註。** `SpecFeature.files` 有 `ui/*.html` 就顯示「畫面」分頁，內容放 `AnnotateEntry`（沿用 `plan-annotate` 的行為，不改它的內部）。入口的條件跟現在一樣：requirements 在等核准、有來源任務。

核准與退回呼叫的是既有的規格動作 `POST /api/specs/:n/:action`，不新增。

### 6.7 拿掉舊頁（Full Block）

順序嚴格：6.6 的畫面分頁能標註之後才刪。

**舊網址導向（Requirement 13 第 4 條）。** 在 `route.ts` 把 `#/specs/<名稱>` 解成「導向」：

| 條件 | 導到 |
|---|---|
| 該功能的來源任務還開著 | `#/tasks/<任務>`，規格站 |
| 已上線（任務關了、`UpdateLogItem.spec` 對得上） | `#/update-log/<任務>` |
| 找不到對應 | `#/update-log` |

判斷用 `SpecFeature.issue` 與 `listTasks` 的開關狀態，都是既有資料。`#/m/spec/<名稱>` 與 `#/m/specs/<名稱>` 不動。

**卡片連結。** 產線與待決定的規格卡片（桌面）連到規格站。現在的桌面碼沒有直接建 `#/specs/<名稱>` 的連結，這一塊的工作是確認並以測試守住：全站不再出現指向舊頁的連結（grep 測試）。

**舊規格與詞彙。** `specs/update-log/requirements.md` 被取代的條目（Requirement 3 第 7 條、Requirement 4 的四個篩選鈕與 8 則、Requirement 6 第 1 與第 4 條）後面加「已被 `update-log-redesign` 取代」。`CONTEXT.md` 去掉「修了 N 件小事」，「規格功能頁」改指新頁。

**需要確認：** 改 `specs/` 底下別的功能的檔案，規格站不准，實作站（改 `CONTEXT.md` 與 `specs/update-log/requirements.md`）可以。這一塊的 `tasks.md` 寫明由實作站做；若實作時發現做不到（例如該檔受保護），停下來問（第 4 題）。

### 6.8 手機（Summary Only）

手機更新日誌一列：類型放上、標題獨立一行、看規格放右上角，沿用同一組 `model.ts` 的函式。手機規格頁：目錄在文件上方預設收合。手機規格站（`MobileSpec`）：改用 `SpecDocs`，`SpecBar` 固定底部。燈箱加雙指縮放與單指拖曳。三處不橫向捲動。

### 6.9 展示版（Summary Only）

展示版的快照丟掉 `evidence`，前端判斷是展示版就不渲染 `Thumbs`、`Lightbox` 與證據篩選，一列沒有動作。規格頁唯讀、沒有證據區。它走既有的快照白名單，`/api/update-log` 已在固定路徑裡；證據路由本來就在拒絕清單（`DENY_RULES`），不動。

## 7. Data Models

見 6.1 的 `EvidenceRef` 與 `UpdateLogResponse`。沒有資料庫，沒有新的狀態檔。snapshot 是磁碟快取裡的一個副本：丟了重算，不是錯。

## 8. System Flows

```mermaid
sequenceDiagram
  participant B as 瀏覽器
  participant S as server
  participant G as 既有讀取
  B->>S: GET /api/update-log
  S-->>B: snapshot 與 refreshing
  S->>G: 背景重算
  G-->>S: items
  B->>S: refreshing 為真時再讀
  S-->>B: 新的 snapshot
  B->>S: 縮圖與錄影進到畫面才讀
```

**多久被叫一次 × 一次多貴（4.6）。**

| 路徑 | 多久 | 一次做多少 |
|---|---|---|
| `GET /api/update-log` | 進頁一次；背景更新在跑時每 2 秒一次，最多 15 次 | 回記憶體裡的 snapshot：不讀檔、不打 GitHub |
| 背景重算 | 一次進頁最多起一次，兩次之間至少 30 秒 | 重用 `listTasks`、`listPulls`、`listSpecFiles`（既有預算），加每個已合併 PR 讀一次證據資料夾的清單（走 `fs-cache`） |
| 縮圖與錄影 | 進到畫面附近才取 | 一個檔案一次，錄影 `preload="none"` |

時鐘與資料分開：畫面上的日期分組用 `shipped_at` 在本機算；「上次讀到的時間」是 `built_at`，只在 snapshot 換時變，不隨時間重算。

**預覽造情境。** 這一筆不新增網址參數或造情境的方法，只靠初始資料，所以不改 `contract.json` 的 `preview.scenarios`。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `pickEvidence` | 每條規則一個固定的檔名清單：最後一版、退回舊版、`run2`、差異圖、畫面方案、重複錄、首頁、腳本、非圖影片 |
| snapshot | 有快取馬上回；整份替換（舊的被刪掉的則不見）；背景失敗保留快取且帶 `refresh_error`；一次只有一個背景更新；30 秒內不重起；損毀的磁碟快取當作沒有 |
| API | 沒有 snapshot 且來源失敗回 502 與原因 |
| 請求預算 | 數呼叫次數：一次 `GET /api/update-log` 在有 snapshot 時對 GitHub 的請求是 0、讀檔是 0；進頁後 60 秒內，背景重算最多 2 次，`GET` 最多 16 次，超過就紅。跑在 `checks.json` 的 `commands.test` 裡 |
| `model.ts` | 分週（含空週、跨午夜、時區）、篩選多選與清除、搜尋含編號、小事收合與篩選時直接列 |
| `Text` | 表格畫成表格；有流程圖才載入 mermaid（沒有時不載入）；流程圖壞掉顯示原始碼；原始 HTML 不執行；標題對照；驗收條件編號；句子不被改；原文字串不變 |
| 前端 | 縮圖 `+N` 與錄影留格、沒有證據不留位、燈箱切換與縮放與 Esc、讀不到的檔案、返回還原位置、更新中與更新失敗標示 |
| 規格站 | 三種分頁狀態、預設開哪一份、還沒寫不能點、退回原因空白不能送出、底部固定列、畫面分頁與標註 |
| 舊頁 | 舊網址三種導向；全站沒有指向舊頁的連結；`#/m/spec` 與 `#/m/specs` 還在 |
| 初始資料 | `seed-verify` 檢查 Requirement 17 的每一種情況與檔案大小 |
| 驗證站證據 | 桌面清單、展開、小事、篩選、縮圖與燈箱（含影片放大）、規格頁四個分頁、規格站三種狀態與底部列、手機三處、展示版；有沒有可操作的畫面照 `fac-verify` 3.4 |

## 10. Integration & Migration Notes

順序：1、2、3 可以先做（3 與 1 不互相依賴），4 在 1、2 之後，5 在 3、4 之後，6 在 3 之後，7 在 5、6 之後，8 在 4、5、6 之後，9 在 1、4、5 之後。

`package.json` 加兩個依賴，`package-lock.json` 與它同一個 PR，不單獨動 lockfile（`check:lockfile`）。

snapshot 是新的磁碟快取檔。舊版沒有它，第一次進來沒有 snapshot，走同步算一份，之後才有。

## 11. Open Questions / Risks

| # | 風險 | 處理 |
|---|---|---|
| 1 | 證據挑選靠檔名與資料夾，是啟發式的。驗證站換命名，規則會漏或多留 | 規則集中在 `pick-evidence.ts` 一個檔，測試用固定清單；證據說明改白話那一筆（待開的任務）可以順便定命名 |
| 2 | 驗證站的產出路徑 `pr-<編號>/<commit>/…` 與現在 `createLocalEvidence` 只認 `shots`、`run1` 不一致 | 第 1 塊放寬；先在預覽初始資料與測試用新形狀，老形狀（`shots`、`run1` 直接在 PR 底下）照舊能列 |
| 3 | 已合併的 PR 沒有 head commit 對得上的資料夾（證據已被清掉） | 取最新的 commit 資料夾；都沒有就是沒有證據，一列不留縮圖位置 |
| 4 | `mermaid` 套件大。載入時才取，但初次載入有延遲 | 只有文件含流程圖才載入；載入前先顯示原始碼，載好換成圖 |
| 5 | 背景更新的 30 秒間隔：一天內真的有新上線，廠主在 30 秒內第二次進來看到舊的 | 可接受，`built_at` 讓他看得出是舊的；下一次進來就補上 |
| 6 | `SpecBar` 與 `ActionDock` 的規格站按鈕重複 | 6.6 把規格站的核准退回搬到 `SpecBar`，`ActionDock` 只留其他站的動作；測試守「規格站只有一組核准退回」 |
| 7 | 改 `specs/update-log/requirements.md` 與 `CONTEXT.md` 是不是實作站做得到 | 實作站只受 `fac-implement` 的任務範圍限制，這兩個檔不是共用層；做不到就停下來問（第 4 題） |
| 8 | 手機沒有「任務頁規格站」，`MobileSpec` 是決定頁 | Requirement 14 第 3 條對到 `MobileSpec`，用同一個 `SpecDocs` 與 `SpecBar` |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊（第 6 節） |
|---|---|
| Req 1.1–1.7 | 6.4（欄位表、邊界條件） |
| Req 2.1–2.5 | 6.4（`dayGroups`） |
| Req 3.1–3.3、3.6–3.7 | 6.4（`weeksOf`、`filterItems`、邊界條件） |
| Req 3.4–3.5 | 6.4（`filterItems`、清除） |
| Req 3.8–3.9 | 6.4（狀態、`viewState`）、6.5（返回） |
| Req 4.1–4.6 | 6.4（縮圖與延遲讀取） |
| Req 5.1–5.6 | 6.4（燈箱） |
| Req 6.1–6.6 | 6.1（挑選規則、湊法） |
| Req 6.7 | 6.1（`EvidenceRef.name` 照檔名） |
| Req 6.8 | 6.1（證據來源）、第 8 節 |
| Req 7.1–7.4 | 6.4（讀取畫面、邊界條件） |
| Req 8.1–8.7 | 6.1（快取）、6.4（背景更新的顯示）、第 8 節 |
| Req 9.1–9.7 | 6.5 |
| Req 10.1–10.11 | 6.3 |
| Req 11.1–11.4 | 6.5（拆單分頁）、6.6（拆單） |
| Req 12.1–12.10 | 6.6 |
| Req 13.1 | 6.6（畫面分頁與標註） |
| Req 13.2–13.6 | 6.7 |
| Req 14.1–14.5 | 6.8 |
| Req 15.1–15.4 | 6.9 |
| Req 16.1–16.4 | 6.7（舊規格與詞彙） |
| Req 17.1–17.5 | 6.2 |
