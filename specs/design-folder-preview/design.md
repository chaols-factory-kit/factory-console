# 技術設計 — design-folder-preview

## 1. Overview

改 `specs/task-design-preview/` 的延伸。任務頁的設計稿區現在遇到資料夾路徑寫「不支援預覽」。這一筆讓資料夾多成一種列：點開才列這一層，裡面的檔案與資料夾各是一列，各自照現有方式展開。

三件事：一，路徑解析認得結尾 `/` 的資料夾，也認得舊任務路徑後面帶說明、一行多個路徑的寫法。二，`ReadSource` 多一個「列一層」的方法，控制台多一條讀取路由。三，`DesignPreview` 的列可以遞迴。

單一檔案的列、`.html` 的隔離框、圖片與 `.md` 的讀取都不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 結尾 `/` 的路徑是資料夾列，展開才讀那一層 | 一進頁面就攤平、頁籤（需求已排除） |
| 內層資料夾也是可展開的列 | 「…其餘 N 個」省略 |
| 列清單只讀預設分支 | 讀未合併 PR 分支 |
| 舊寫法（說明、多路徑）認出路徑 | 動 `fac-intake` 的寫法 |
| 資料夾裡的檔案沿用單一檔案的展開 | 改 `.html`、圖片、`.md` 的讀取路由 |

## 3. Boundary Commitments

| # | Boundary | 範圍 |
|---|---|---|
| 1 | 讀資料夾 | 路徑解析（資料夾、舊寫法）、`ReadSource.listDesignDir`（GitHub 與 seed）、`GET /api/design-dir`、初始資料、預覽情境登記 |
| 2 | 任務頁資料夾列 | `DesignPreview` 的資料夾列：展開、縮排、標籤、遞迴、各種狀態、手機寬度 |

Boundary 2 等 Boundary 1。Boundary 1 沒有畫面，驗證站不錄影，證據指向測試。初始資料在 Boundary 1，所以 Boundary 2 錄得到東西。

## 4. Architecture

```mermaid
flowchart LR
  A[任務頁 資料夾列] -->|展開時一次| B[控制台 /api/design-dir]
  A -->|展開檔案| C[既有 /api/design-file 與方案 port]
  B --> D[ReadSource listDesignDir]
  D --> E[預設分支 docs/design]
```

| 節點 | 說明 |
|---|---|
| 資料夾列 | 解析內文得到路徑，結尾 `/` 就畫資料夾列。展開才呼叫讀取路由，結果記在這一列的 state |
| `/api/design-dir` | 同源，回這一層的清單。只認 `docs/design/` 底下 |
| `listDesignDir` | 唯一列資料夾的地方。預設分支，不讀 PR 分支 |
| 檔案列 | 資料夾列展開後，每個檔案是一個既有的檔案列，路徑是「資料夾路徑加檔名」 |

資安：不新增憑證出口。路由與檔案路由同一條安全邊界（`isDesignPath`），清單裡的檔名只當資料，檔名組成的路徑再過一次 `isDesignPath` 才畫成可展開。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/design-paths.ts` | 改。`parseDesignPaths` 認舊寫法；`designKind` 加 `"folder"` | 1 |
| `src/shared/design-paths.test.ts` | 改 | 1 |
| `src/shared/model.ts` | 改。加 `DesignDirResponse` | 1 |
| `src/server/source/types.ts` | 改。`ReadSource` 加 `listDesignDir` | 1 |
| `src/server/source/github.ts` | 改。實作 `listDesignDir` | 1 |
| `src/server/source/seed.ts` | 改。讀 `seed/design/` 的一層 | 1 |
| `src/server/source/cached.ts` | 改。穿過快取層，不快取 | 1 |
| `src/server/routes/read.ts` | 改。新增 `GET /api/design-dir` | 1 |
| `src/server/routes/design-dir.test.ts` | 新增。路由、來源、請求預算 | 1 |
| `seed/design/` | 改。加資料夾、內層資料夾、不能預覽的檔、很多檔的資料夾 | 1 |
| `seed/issues.json` | 改。#9113 的設計稿那一節加資料夾列與一行舊寫法 | 1 |
| `.factory/contract.json` | 改。`preview.scenarios` 加一條 | 1 |
| `src/web/task/design/DesignPreview.tsx` | 改。資料夾列、遞迴 | 2 |
| `src/web/task/design/DesignPreview.module.css` | 改。縮排、手機寬度 | 2 |
| `src/web/task/design/DesignPreview.test.tsx` | 改 | 2 |

## 6. Components & Interfaces

### 6.1 路徑解析（Full Block）

`src/shared/design-paths.ts`。

**`designKind`：** 路徑以 `/` 結尾，回 `"folder"`（在 http 判斷之後、副檔名之前）。沒有結尾 `/` 又沒有副檔名的，照舊是 `unsupported`。

**`isDesignPath`：** 不改。`docs/design/x/` 通過；`docs/design/` 本身（沒有任何一層）不是資料夾列，視為不合格：加一條「長度大於 `docs/design/`」。

**`parseDesignPaths` 取值：** 欄位那一行去掉開頭的 `-`、`*`、「在哪」或「路徑」之後，值照下表取路徑：

| 值的樣子 | 取法 |
|---|---|
| 有反引號包起來的片段 | 每一個片段，若含 `/` 或以 `http` 開頭，就收一個路徑。一個片段都沒有含 `/`，只收第一個片段 |
| 沒有反引號 | 從頭取到第一個空白、`（`、`(`、`、`、`，`、`,` 之前 |

收進來的路徑去掉前後空白，非空，重複只留第一次，順序照出現順序。段外不收、「名分」不收，不變。

| 任務 | 那一行 | 認出 |
|---|---|---|
| #2197 | `docs/design/article-annotate/` 加說明，說明裡有 `README.md`、`article.html` | 一列：資料夾。後兩個片段沒有 `/`，不收 |
| #2245 | `` `docs/design/article-annotate/README.md` `` 第一節 | 一列 |
| #1998 | 兩個片段用「、」隔開 | 兩列 |
| #1988 | 一個片段加括號裡的另一個片段 | 兩列 |

邊界條件：
- 同一行有 `docs/design/` 以外的片段（含 `/`）照收，畫面上那一列寫「路徑不在設計稿資料夾」，跟現在一樣。
- 沒有反引號的舊寫法（`路徑: docs/design/a.md`）結果不變。
- 反引號片段裡的空白不當分隔。

### 6.2 ReadSource 新方法（Full Block）

```
listDesignDir(path: string): Promise<DesignDirResult>
type DesignDirEntry = { name: string; type: "file" | "dir" }
type DesignDirResult = { kind: "found"; entries: DesignDirEntry[] } | { kind: "missing" }
```

| 情況 | 行為 |
|---|---|
| 路徑不過 `isDesignPath`、或不以 `/` 結尾 | 丟例外（第二道，呼叫端應已擋） |
| 預設分支上是資料夾且有項目 | `found`，`entries` 全部列出，不截斷，不分頁 |
| 沒有項目（git 不存空資料夾，所以實際上是不存在） | `missing` |
| GitHub 回 404 | `missing`。**只有 404 是 missing** |
| 路徑指到檔案（回的不是陣列） | `missing` |
| 其他錯誤（網路、額度、5xx） | 丟例外 |
| 項目的類型不是檔案或資料夾（symlink、submodule） | 略過，不列 |

排序：資料夾在前，同類照檔名排序。排序在來源裡做，路由與畫面照順序用。

`github.ts` 走 `defaultBranch()` 加 contents 介面（`get` 同一條路，條件式請求，沒變不耗額度）。一次展開一次請求。contents 介面一層最多回 1000 項，設計稿資料夾遠低於這個數，超過的部分看不到，列進第 11 節。`seed.ts` 用既有的 `walk(seed/design)` 取這一層：路徑含 `seed-fail/` 丟例外（訊息寫死）。`cached.ts` 穿過、不快取，缺這個方法的來源（舊的）`listDesignDir` 為 `undefined`。

### 6.3 控制台的讀取路由（Full Block）

`GET /api/design-dir?path=<路徑>`

| 情況 | 回應 |
|---|---|
| 路徑不過 `isDesignPath`、或 `designKind` 不是 folder | 400，內文「路徑不在設計稿資料夾」或「不支援預覽」 |
| 沒有 `reader` 或來源沒有 `listDesignDir` | 404「找不到」 |
| `missing` | 404「尚未合併，看不到」 |
| 例外 | 502「讀取失敗」，**不帶原始錯誤** |
| `found` | 200，JSON `{ entries: [{ name, type }] }`，`Cache-Control: no-store` |

回應型別 `DesignDirResponse` 放 `src/shared/model.ts`。清單裡的 `name` 回給前端之前，路由濾掉含 `/`、`\`、`..`、`%`、空字元的項目（GitHub 不會給，這是第二道）。

### 6.4 任務頁的資料夾列（Full Block）

`DesignPreview.tsx` 的 `Row` 多一種 `kind === "folder"`。

**畫面上每一個欄位從哪來：**

| 欄位 | 來源 |
|---|---|
| 資料夾路徑（頂層列） | `parseDesignPaths(task.body)`（6.1，改過） |
| 資料夾種類 | `designKind(path)`，`"folder"`（6.1，新增） |
| 展開箭頭 | 列自己的 `open` state（既有寫法） |
| 標籤文字 | 還沒讀到：「資料夾」。讀到：「資料夾 · N 個檔案」，N 是 `entries` 裡 `type === "file"` 的個數（`DesignDirResponse`，6.3，新增）。沒有檔案、只有資料夾，N 是 0 |
| 子列的路徑 | 資料夾路徑加 `entry.name`；子資料夾再加 `/`（`DesignDirEntry`，6.2，新增） |
| 子列顯示的字 | 只寫 `entry.name`（資料夾不加 `/`），完整路徑放 `title` |
| 子列種類與展開 | 子路徑照 `designKind`，沿用既有列：`.md`、`.html`、圖片可展開，其他寫「不支援預覽」沒有箭頭 |
| 縮排 | 每一層一個固定縮排，用 CSS 變數乘深度；手機寬度縮排縮小、檔名截斷加 `title`，不出現左右捲動 |
| 讀取中 | 既有的 `skeleton` |
| 「尚未合併，看不到」「讀取失敗」「重試」 | 既有的 `Status`，狀態對應：404 → missing、其他非 2xx 與例外 → failed |

行為：

| 項目 | 規則 |
|---|---|
| 讀的時機 | 資料夾列第一次展開才發一次請求。收起再開不再讀。內層資料夾一樣：外層展開不讀內層 |
| 重試 | 重設那一列的狀態並重讀那一層，不動別層 |
| 頂層路徑不合 `isDesignPath` | 不展開，寫「路徑不在設計稿資料夾」，不發請求（既有行為，資料夾列沿用） |
| 子路徑不合 `isDesignPath` | 不畫成可展開，同上 |

深度：沒有設上限，遞迴靠使用者一層一層點開，每層一次請求。`isDesignPath` 的長度上限 300 讓路徑不會無限長。

### 6.5 初始資料與預覽情境（Summary Only）

`seed/design/` 要造得出：一個含檔案、內層資料夾、一個不能預覽的檔（例如 `.zip` 或無副檔名）的資料夾；一個很多檔的資料夾（驗畫面不省略）；一個 `seed-fail/` 底下的資料夾（讀取失敗）；一個不存在的資料夾（尚未合併）。`seed/issues.json` 的 #9113 設計稿那一節加對應的資料夾列，並加一行舊寫法（路徑後面帶說明）當資料。

`.factory/contract.json` 的 `preview.scenarios` 加一條「設計稿資料夾讀取失敗」：seed 模式，開 #/task/9113，展開路徑含 `seed-fail/` 的資料夾列，寫「讀取失敗」與「重試」。`from` 寫 `specs/design-folder-preview/`。任務內文要寫明「改 `contract.json` 的 `preview.scenarios`」。已有的「設計稿讀取失敗」那一條不動。

## 7. Data Models

不存任何資料。新增 `DesignDirEntry`、`DesignDirResponse { entries: DesignDirEntry[] }` 放 `src/shared/model.ts`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant P as 任務頁
  participant S as 控制台 server
  participant G as 預設分支
  U->>P: 開任務頁
  P->>P: 解析內文，畫收起的資料夾列
  U->>P: 點開資料夾
  P->>S: 讀這一層
  S->>G: 列資料夾
  G-->>S: 項目或 404
  S-->>P: entries
  P-->>U: 縮排的子列，標籤寫 N 個檔案
  U->>P: 點開內層資料夾
  P->>S: 再讀那一層
```

**多久被叫一次 × 一次多貴：**

| 項目 | 多久一次 | 一次做多少 |
|---|---|---|
| `/api/design-dir` | 只在使用者第一次點開一個資料夾列時一次，收起再開不再讀（前端記住）；重試才再一次。沒有輪詢、沒有計時器 | 一次 GitHub contents 請求（沒變是條件式請求） |
| 任務頁輪詢重畫 | 任務頁既有的輪詢；內文沒變不重新解析（`useMemo` 以內文為鍵），資料夾列的 state 不重設 | 掃一次內文字串 |

沒有「畫面開著每秒一次」的東西。

## 9. Testing Strategy

| 要驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 解析：#2197、#2245、#1998、#1988 四種寫法的列數與路徑；沒有反引號的舊寫法不變；一行多路徑；說明裡的 `README.md` 不收 | `design-paths.test.ts` | R4 |
| `designKind` 結尾 `/` 是 folder；`docs/design/` 本身不合格 | 同上 | R1.1、R2.3 |
| 讀取路由：found、missing（404 字樣）、例外 502 不含本機路徑、資料夾外 400、不是資料夾 400、含 `/` 的項目被濾掉 | `design-dir.test.ts` | R2.3、R3 |
| GitHub 來源：只有 404 是 missing；403、500、網路錯誤丟例外；回檔案不是陣列是 missing；排序資料夾在前；項目不截斷 | 同上，假的 octokit | R1.6、R3 |
| seed 來源：資料夾、內層、`seed-fail/`、不存在 | 同上 | R3 |
| 展開、縮排、標籤「資料夾」→「資料夾 · N 個檔案」（N 只算這一層檔案）、內層可展開、不能預覽的檔沒有箭頭、不省略 | `DesignPreview.test.tsx` | R1 |
| 檔案列照單一檔案方式展開（`.md`、`.html`、圖片） | 同上 | R1.3 |
| **請求預算**：畫一個有 3 個資料夾列的任務，沒點時 0 次讀取；點開 1 個 1 次；展開外層不讀內層；收起再開不增加；內文沒變的重畫不增加；重試恰好多 1 次 | 同上，數 `fetch`，寫死上限，跑在 `commands.test` | R2.1 |
| 空的與失敗字樣、重試 | 同上 | R3 |
| 手機寬度沒有左右捲動 | 同上，檢查每一列的 CSS 不撐出寬度（`min-width: 0`、截斷）；真正的版面由證據看 | R5.2 |
| 瀏覽器裡真的看到畫面 | **驗證站證據：** 情境「設計稿資料夾讀取失敗」與 `seed/design/` 的資料夾：電腦寬度與手機寬度各錄一段：展開資料夾、展開內層、展開檔案、尚未合併、讀取失敗按重試 | R1、R3、R5 |

## 10. Integration & Migration Notes

1. 先做 Boundary 1：解析、`listDesignDir`、路由、初始資料、情境登記。合併後解析認得資料夾，但畫面仍寫「不支援預覽」。
2. 再做 Boundary 2：畫面。
3. 沒有資料遷移。部署沿用既有更新程序。
4. 舊任務不用改：解析認出路徑的結果是同一份內文算出來的。

## 11. Open Questions / Risks

| 項目 | 說明 | 目前做法 |
|---|---|---|
| 沒有結尾 `/` 的資料夾路徑 | 內文寫 `docs/design/x`（沒有副檔名也沒有斜線）無法跟「不認得的檔」分辨 | 照舊 `unsupported`，寫「不支援預覽」。不為它多打一次請求探測。真的遇到再開一筆 |
| 一層超過 1000 項 | contents 介面的上限 | 設計稿資料夾遠低於它；超過的部分看不到，不另處理 |
| 舊寫法的解析寫太鬆 | 反引號片段含 `/` 就收，說明裡若出現別的帶 `/` 的片段會多出一列 | 多一列只是多一個可以收著的列，不影響其他。範圍界定只保證四個已知任務的結果 |
| 子列只寫檔名 | 兩個同名檔在不同層時看不出來 | 縮排與資料夾列已分層；完整路徑在 `title` |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 資料夾列可展開 | 6.1、6.4 |
| R1.2 列出這一層 | 6.2、6.3、6.4 |
| R1.3 檔案照現有方式展開 | 6.4 |
| R1.4 內層資料夾 | 6.4 |
| R1.5 不能預覽的檔 | 6.4 |
| R1.6 全部列出 | 6.2、6.4 |
| R1.7 標籤 | 6.4 |
| R2.1 沒展開不讀 | 6.4、第 8 節 |
| R2.2 讀預設分支 | 6.2 |
| R2.3 資料夾外拒絕 | 6.1、6.3 |
| R2.4 合併後重新整理再展開看到新檔 | 6.2、6.4（不快取，每次展開讀預設分支最新版） |
| R3.1 讀取中佔位 | 6.4 |
| R3.2 尚未合併 | 6.2、6.3、6.4 |
| R3.3 讀取失敗 | 6.2、6.3、6.4 |
| R3.4 重試 | 6.4 |
| R4.1 說明不算路徑 | 6.1 |
| R4.2 多路徑各一列 | 6.1 |
| R4.3 #2197 | 6.1 |
| R4.4 #2245、#1998、#1988 | 6.1 |
| R5.1 手機排版 | 6.4 |
| R5.2 不左右捲動 | 6.4、第 9 節 |

塊對不到驗收條件的檢查：6.1 到 6.4 各自都出現在上表。6.5 是初始資料與情境，服務 R1、R3、R5 的證據。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與它自己的情境，這一筆只在 `preview.scenarios` 加一條 | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`src/server/source/seed.ts`、`seed/issues.json`）。它搬任務資料的位置，這一筆在 `seed.ts` 加 `listDesignDir`、在 #9113 加設計稿列。#2598 先合併的話，#9113 就在它搬去的新位置，實作時照當時的位置改 | 不用等 |
| #2602 review-clean-at-gate | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`）。它補四筆任務與情境，這一筆只改 #9113 與加一條情境 | 不用等 |
| #2634 subtask-title-format | 不是，只是改同一個檔案（`seed/issues.json`）。它加合成主任務與子任務，這一筆只改 #9113 | 不用等 |
