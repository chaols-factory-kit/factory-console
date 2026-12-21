# 技術設計 — task-design-preview

## 1. Overview

任務頁在任務內文下面，為「廠主附的設計稿」那一節的每一個路徑畫一列，點了才展開。`.html` 放進隔離的框，圖片畫成圖，`.md` 畫成文章。

檔案由控制台的 server 從預設分支讀。`.html` 的框不指向控制台自己的來源，而是指向既有的「方案 port」（`annotate_port`，預設 4879）。那一個 port 本來就是為了「打開別人寫的 `.html`」開的：另一個 origin、`sandbox allow-scripts`、不送也不讀 cookie、沒有 `/api`（`specs/plan-annotate` design B1）。這一筆照搬它，不新做一套隔離。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 解析那一節的路徑（「在哪」「路徑」兩種） | 動 `fac-intake` 的寫法、腳手架 #307 的改名 |
| 讀預設分支 `docs/design/` 底下的 `.html`、圖片、`.md` | 讀未合併 PR 分支上的檔案 |
| `.html` 關在方案 port 的隔離框裡，仍可互動 | 外部網路資源、`http` 連結內嵌 |
| 展開才讀，一列一次 | 輪詢、預先讀、標註、編輯 |
| 手機版任務頁 | 見第 11 節 |

## 3. Boundary Commitments

| # | Boundary | 範圍 |
|---|---|---|
| 1 | 讀設計稿 | 共用的路徑解析、`ReadSource` 新方法（GitHub 與 seed 兩種實作）、控制台的讀取路由、方案 port 的 `.html` 路由、初始資料、預覽情境登記 |
| 2 | 任務頁畫面 | 任務內文下面的設計稿列：展開收起、四種內容、各種狀態 |

Boundary 2 等 Boundary 1。Boundary 1 不帶畫面，驗證站不錄影，證據指向測試。初始資料在 Boundary 1，所以 Boundary 2 錄得到東西。

## 4. Architecture

```mermaid
flowchart LR
  A[任務頁] -->|展開時一次| B[控制台 讀取路由]
  A -->|iframe src| C[方案 port 的 design 路由]
  B --> D[ReadSource 讀設計稿]
  C --> D
  D --> E[預設分支 docs/design]
```

| 節點 | 說明 |
|---|---|
| 任務頁 | 解析內文、畫列。圖片與 `.md` 走控制台路由；`.html` 的框直接指向方案 port |
| 控制台讀取路由 | 同源、有 Host 與 Origin 檢查。回圖片位元組或 `.md` 文字 |
| 方案 port 的 design 路由 | 另一個 origin。回 `.html`，帶 `planCsp`（`default-src 'none'`、`sandbox allow-scripts`、`connect-src 'none'`） |
| ReadSource 讀設計稿 | 唯一讀檔的地方。只認 `docs/design/` 底下 |

控制台的 CSP 已經有 `frame-src` 指向方案 port，不用改 `guard.ts`。

**隔離怎麼對到 Requirement 3：**

| 條件 | 做法 |
|---|---|
| 3.1 讀不到控制台內容與 cookie、呼叫不到介面 | 框的來源是方案 port，與控制台不同 origin；回應帶 `sandbox allow-scripts`（沒有 `allow-same-origin`）；方案 port 不讀不送 cookie，沒有 `/api` |
| 3.2 仍可互動 | `allow-scripts` |
| 3.3 不載入外部資源 | `planCsp` 的 `default-src 'none'`、`img-src data:`、`connect-src 'none'`、`form-action 'none'` |
| 3.4 框內沒有憑證 | 方案 port 不碰 GitHub 憑證，只呼叫 `ReadSource` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/design-paths.ts` | 新增。解析內文、判種類、驗路徑 | 1 |
| `src/shared/design-paths.test.ts` | 新增 | 1 |
| `src/server/source/types.ts` | 改。`ReadSource` 加 `readDesignFile` | 1 |
| `src/server/source/github.ts` | 改。實作 `readDesignFile` | 1 |
| `src/server/source/seed.ts` | 改。讀 `seed/design/` | 1 |
| `src/server/source/cached.ts` | 改。把新方法穿過快取層（不快取） | 1 |
| `src/server/routes/read.ts` | 改。新增讀取路由 | 1 |
| `src/server/annotate/plan-server.ts` | 改。新增 `/design/<路徑>` | 1 |
| `src/server/routes/design-file.test.ts` | 新增。路由與請求預算 | 1 |
| `src/server/annotate/plan-server.design.test.ts` | 新增 | 1 |
| `seed/design/` | 新增。每種一個、含長路徑與很大量的內容 | 1 |
| `seed/issues.json` | 改。加一筆內文有設計稿那一節的任務 | 1 |
| `.factory/contract.json` | 改。`preview.scenarios` 加一條 | 1 |
| `src/shared/model.ts` | 改。加回應型別 | 1 |
| `src/web/task/stations/Body.tsx` | 改。內文下面接設計稿區 | 2 |
| `src/web/task/design/DesignPreview.tsx` | 新增。一區、一列 | 2 |
| `src/web/task/design/DesignPreview.module.css` | 新增 | 2 |
| `src/web/task/design/DesignPreview.test.tsx` | 新增 | 2 |

## 6. Components & Interfaces

### 6.1 路徑解析（Full Block）

`src/shared/design-paths.ts`，server 與前端共用。

| 介面 | 行為 |
|---|---|
| `parseDesignPaths(body: string): string[]` | 找標題「廠主附的設計稿」（任一階 `#`）。取到下一個同階或更高階標題為止。這一段裡每一行，去掉開頭的 `-`、`*`，以「在哪」或「路徑」開頭、後接 `:` 或 `：`，值去掉前後空白與反引號，非空就收。其他行（含「名分」）不收。段外一律不收。重複的路徑只留第一次。沒有這一節回 `[]` |
| `designKind(path): "html" \| "image" \| "md" \| "link" \| "unsupported"` | 先看是不是 `http://` 或 `https://` 開頭（link）。再看副檔名（不分大小寫）：`.html` `.htm` 是 html；`.png` `.jpg` `.jpeg` `.gif` `.webp` `.svg` 是 image；`.md` 是 md；其他 unsupported |
| `isDesignPath(path): boolean` | 必須以 `docs/design/` 開頭；不含 `..`、`\`、`%`、空字元、連續 `/`、開頭 `/`；長度上限 300。不合就是「路徑不在設計稿資料夾」 |

邊界條件：
- 空內文、沒有那一節：`[]`。
- 一個路徑同時是 link 與不合格：link 先判，不進 `isDesignPath`。
- `.svg` 只用 `<img>` 載入，腳本不會執行。

### 6.2 ReadSource 新方法（Full Block）

```
readDesignFile(path: string): Promise<DesignFileResult>
type DesignFileResult = { kind: "found"; data: Uint8Array } | { kind: "missing" }
```

| 情況 | 行為 |
|---|---|
| 路徑不過 `isDesignPath` | 丟例外（呼叫端應已擋，這是第二道） |
| 預設分支上有這個檔 | `found` |
| GitHub 回 404 | `missing`。**只有 404 是 missing**，其他錯誤（網路、額度、5xx）一律丟例外 |
| 路徑指到資料夾 | `missing` |
| 檔案超過 1 MB | 丟例外，訊息「檔案太大」。GitHub 的 contents 介面超過 1 MB 不回內容 |

`github.ts` 用 `readDefaultBranchFile` 同一條路（預設分支、條件式請求、檔沒變不耗額度），但路徑不限於 `SettingsPath`。`seed.ts` 把 `docs/design/<x>` 對到 `seed/design/<x>`，檔不在就是 `missing`；路徑含 `seed-fail/` 就丟例外。`cached.ts` 直接穿過，不進快取：展開才讀，沒有重複讀的情況。

### 6.3 控制台的讀取路由（Full Block）

`GET /api/design-file?path=<路徑>`

| 情況 | 回應 |
|---|---|
| 路徑不過 `isDesignPath` 或種類不是 image、md | 400，內文「路徑不在設計稿資料夾」或「不支援預覽」 |
| `missing` | 404，內文「尚未合併，看不到」 |
| 例外 | 502，內文「讀取失敗」，**不帶原始錯誤**（可能含本機路徑） |
| `found` | 200。image 回對應的 `Content-Type`；md 回 `text/plain; charset=utf-8`。都帶 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`（`securityHeaders` 已帶）|

沒有 `reader` 時回 404。`.html` 不走這一條，走 6.4。

### 6.4 方案 port 的 `.html` 路由（Full Block）

`GET /design/<路徑>`，加在 `createPlanApp` 裡，沿用它的 Host 檢查（只收本機加方案埠）、只收 GET、回應帶 `planCsp`。

| 情況 | 回應 |
|---|---|
| 路徑不過 `isDesignPath` 或種類不是 html | 403 或 404（沿用 `reply`），純文字 |
| `missing` | 404「尚未合併，看不到」 |
| 例外 | 502「讀取失敗」 |
| `found` | 200，`text/html; charset=utf-8`，**原樣回，不注入腳本**（方案路由才注入標註腳本，設計稿不要） |

框裡看到的錯誤頁是純文字。畫面上的列要先知道狀態，所以前端在放框之前**不另外探測**：框自己載入失敗時顯示那段純文字。這讓「尚未合併」在 `.html` 那一列是框裡的字，不是列上的徽章；見第 11 節。

### 6.5 任務頁的設計稿區（Full Block）

`DesignPreview`，放在 `Body.tsx` 內文下面。輸入 `task.body`，沒有路徑就回 `null`（Requirement 1.5）。

每一個路徑一列，**畫面上每一個欄位從哪來：**

| 欄位 | 來源 |
|---|---|
| 路徑 | `parseDesignPaths(task.body)`（新增，6.1） |
| 種類標籤 | `designKind(path)`（新增，6.1） |
| 全文提示 | 路徑本身，放 `title` |
| 展開與否 | 列自己的 state，預設收起 |
| 圖片 | `<img src="/api/design-file?path=…">`（新增，6.3） |
| `.md` 內文 | `fetch` 同一條路由得到文字，交給既有的 `Text`（任務內文用的同一個 markdown 元件，`src/web/task/stations/Body.tsx` 已在用） |
| `.html` 框 | `<iframe src="<方案 origin>/design/…" sandbox="allow-scripts">` |
| 方案 origin | 既有的 `PlansResponse.origin`（`GET /api/plans` 回，`src/server/routes/read.ts`）。要新增的只是一個「不需要規格」的取得方式：見下 |

方案 origin 現在只在 `/api/plans` 裡，那一條要有規格才有意義。新增一個極小的 `GET /api/design-origin`，回 `{ origin }`，沒有 `annotatePort` 回 404；前端展開第一個 `.html` 時才取，取一次。**這一條也要列進第 5 節的 `read.ts`。**

| 種類 | 展開後 |
|---|---|
| html | iframe，高度固定，旁邊一行「在隔離的框裡跑，碰不到控制台本身」 |
| image | 圖，`max-width: 100%` |
| md | 文章 |
| link | 不展開，列頭是連結，`rel="noreferrer noopener"`、新分頁 |
| unsupported | 不展開，列上寫「不支援預覽」 |
| 路徑不合 `isDesignPath` | 不展開，寫「路徑不在設計稿資料夾」，**不發請求** |

狀態：讀取中（骨架）、`404` →「尚未合併，看不到」（黃）、`502` →「讀取失敗」加「重試」（紅）。狀態用顏色加文字。長路徑截斷加 `title`。

Summary：樣式用 `DesignPreview.module.css`，照 `docs/design-system.md`。

## 7. Data Models

不存任何資料。新增兩個回應型別放在 `src/shared/model.ts`：`DesignOriginResponse { origin: string }`。檔案內容直接回位元組或文字，沒有包裝。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant P as 任務頁
  participant S as 控制台 server
  participant G as 預設分支
  U->>P: 開任務頁
  P->>P: 解析內文，畫收起的列
  U->>P: 點開一列
  P->>S: 一次讀取（圖片、md）
  S->>G: 讀檔
  G-->>S: 內容或 404
  S-->>P: 回應
  P-->>U: 顯示
```

`.html` 那一列：點開後框的 `src` 指向方案 port，由框發出請求。

**多久被叫一次 × 一次多貴：**

| 項目 | 多久一次 | 一次做多少 |
|---|---|---|
| 讀取路由 | 只在使用者點開一列時一次，收起再開不再讀（前端記住結果）。沒有輪詢，沒有計時器 | 讀預設分支一個檔，一次 GitHub 請求（檔沒變時是條件式請求） |
| `.html` 路由 | 框載入時一次 | 同上 |
| 任務頁輪詢重畫 | 任務頁既有的輪詢，每次內文沒變就不重新解析（`useMemo` 以內文為鍵）| 掃一次內文字串 |

沒有「畫面開著每秒一次」的東西。

## 9. Testing Strategy

| 要驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 解析：兩種欄位名、名分不當路徑、段外不認、重複只留一個、沒有那一節 | `design-paths.test.ts` | R4 |
| 種類判斷、路徑驗證（`..`、`%`、`/` 開頭、資料夾外） | 同上 | R1.6、R1.7、R2.4 |
| 讀取路由：found、missing（404 文字）、例外（502，不含本機路徑）、資料夾外（400） | `design-file.test.ts`，用 seed 與假的 reader | R2 |
| 只有 404 是 missing，其他錯誤不是 | 假的 reader 丟 403、500、網路錯誤，要得到 502 | R2.3 |
| 方案 port 路由：回應帶 `sandbox allow-scripts`、沒有 `allow-same-origin`、不送 `Set-Cookie`、Host 不對 403 | `plan-server.design.test.ts` | R3.1、3.3、3.4 |
| 框的屬性：`sandbox` 恰為 `allow-scripts`，`src` 的 origin 不等於控制台 origin | `DesignPreview.test.tsx` | R3.1、3.2 |
| 預設收起、點開、再點收起；展開才發請求 | 同上，數 `fetch` 次數 | R1.3、R2.5 |
| **請求預算**：畫一個有 5 個路徑的任務，沒點任何列時 0 次檔案請求；點開 1 列 1 次；收起再開不增加；任務頁重畫（內文沒變）不增加 | `DesignPreview.test.tsx`，寫死上限，跑在 `commands.test` | R2.5 |
| 長路徑截斷與提示、各種狀態的字樣 | 同上 | R1.4 |
| 沒有那一節整區不出現 | 同上 | R1.5 |
| 瀏覽器裡真的看到畫面與互動 | **驗證站證據：** 在預覽裡開 seed 任務，展開 `.html`、圖片、`.md`，點框裡的按鈕，各一段錄影或截圖；展開「尚未合併」與「讀取失敗」兩列 | R1.2、R3.2 |

## 10. Integration & Migration Notes

1. 先做 Boundary 1：模組、路由、初始資料、情境登記。合併後預覽裡已經有資料與路由，但畫面還沒有。
2. 再做 Boundary 2：畫面。
3. 預覽情境：`.factory/contract.json` 的 `preview.scenarios` 加「設計稿讀取失敗」：seed 模式，開 seed 裡內文有設計稿的那一筆任務，展開路徑含 `seed-fail/` 的那一列，會看到「讀取失敗」與「重試」。`from` 寫 `specs/task-design-preview/`。任務內文要寫明「改 `contract.json` 的 `preview.scenarios`」。
4. 沒有資料遷移。部署沿用既有的更新程序。

## 11. Open Questions / Risks

| 項目 | 說明 | 目前做法 |
|---|---|---|
| `.html` 那一列的「尚未合併」是框裡的字，不是列頭徽章 | 框的內容由瀏覽器自己載入，列不知道結果。想讓三種列一致，要多一次探測請求 | 照框裡的字。要改成徽章，就在展開前多探測一次，是 Requirement 2 第 2 條的實作選擇，不改需求 |
| 手機版任務頁 | 需求只寫「任務頁」，手機版（`src/web/mobile/`）沒有列進範圍 | 這一筆不做。需要的話另開一筆 |
| 檔案超過 1 MB | GitHub contents 介面不回內容 | 顯示「讀取失敗」（訊息「檔案太大」）。設計稿很少那麼大；真的遇到再開一筆 |
| `annotate_port` 被關掉（沒有方案 port） | `.html` 沒有地方隔離 | 讀不到 origin 時，`.html` 那一列寫「這個環境沒有設計稿預覽」，不退成同源顯示。預設 4879 一定有 |
| 設計稿的 `.html` 在框裡是別人寫的程式 | 隔離靠 origin 與 sandbox，不靠信任內容 | 見第 4 節。`.svg` 只用 `<img>` |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 每個路徑一列 | 6.1、6.5 |
| R1.2 三種展開 | 6.3、6.4、6.5 |
| R1.3 預設收起、點了展開 | 6.5 |
| R1.4 路徑與種類、截斷與提示 | 6.1、6.5 |
| R1.5 沒有那一節不顯示 | 6.1、6.5 |
| R1.6 不支援的副檔名 | 6.1、6.5 |
| R1.7 http 連結 | 6.1、6.5 |
| R2.1 讀預設分支 | 6.2 |
| R2.2 尚未合併 | 6.2、6.3、6.4、6.5 |
| R2.3 讀取失敗與重試 | 6.2、6.3、6.5 |
| R2.4 資料夾外拒絕 | 6.1、6.2、6.3 |
| R2.5 展開才讀 | 6.5、第 8 節 |
| R3.1 隔離 | 第 4 節、6.4、6.5 |
| R3.2 可互動 | 第 4 節、6.5 |
| R3.3 不載外部資源 | 第 4 節、6.4 |
| R3.4 框內沒有憑證 | 第 4 節、6.4 |
| R4.1 兩種欄位名 | 6.1 |
| R4.2 段外不認 | 6.1 |
| R4.3 名分不當路徑 | 6.1 |

塊對不到驗收條件的檢查：6.1 到 6.5 各自都出現在上表。`GET /api/design-origin` 屬於 6.5，服務 R1.2 與 R3。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與它自己的情境，這一筆只在 `preview.scenarios` 加一條「設計稿讀取失敗」 | 不用等 |
