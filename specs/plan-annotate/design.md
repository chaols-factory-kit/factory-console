# 設計文件 — plan-annotate

## 1. Overview

在控制台的規格頁，requirements 那一道有 `ui/*.html` 方案時，多一個「標註」畫面。方案由 server 另開的一個 port 提供，用 sandbox iframe 渲染；標註 script 由 server 注入，跟控制台只用 `postMessage` 溝通。送出時 server 用 Playwright 產帶框線的截圖，把截圖與參考圖用一個 commit 放進 `spec/<任務編號>` 的 `specs/<feature>/feedback/<時間>/`，再沿用現有的退回（`returnGate`）：改 `spec.json`、留一則留言。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 另一個 port 提供方案、CSP 與 sandbox 隔離 | 改 `.factory/security.md`（共用零件，已開 factory-scaffold#253） |
| 點元素、框區域兩種標註 | 記錄點過的步驟、標註互動後的畫面 |
| 參考圖貼上與選檔，送出前可移除 | 在證據截圖上標註 |
| 一次送出 = 一個 commit + 一則留言 + 一次退回 | 退回 design 或 tasks；控制台直接叫工人 |
| server 端 Playwright 截圖 | 在瀏覽器裡截圖 |
| 不改決定頁的版面 | 決定頁重製（另一筆） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 方案伺服器與標註 script | 另一個 port、CSP、注入的 script、共用型別 |
| 2 | 截圖 | 在方案伺服器上開頁、畫框線、截圖 |
| 3 | 送出 | 驗證請求、一個 commit 放圖、整理留言、退回 requirements |
| 4 | 標註畫面 | 規格頁的標註畫面、iframe、右欄清單、參考圖、選這個 |

依賴順序：1 → 2 → 3 → 4。2 要開 1 提供的頁；3 呼叫 2；4 打 3 的路由、嵌 1 的 iframe。

## 4. Architecture

```mermaid
flowchart LR
  B[瀏覽器 控制台頁] -- iframe sandbox --> P[方案 port]
  P -- postMessage --> B
  B -- POST submit --> C[控制台 port]
  C --> S[截圖]
  S -- 開頁 --> P
  C --> G[GitHub]
```

| 形狀 | 說明 |
|---|---|
| 兩個 listener | 控制台 port（4870）不變。方案 port 預設 4871，只綁 `127.0.0.1`，不跟區網模式的第二個綁定走，所以區網裝置連不到。設定檔 `annotate_port` 可改 |
| 不同 origin | 埠不同就是不同 origin。再加 iframe `sandbox="allow-scripts"`，方案的 origin 是 opaque，連方案 port 自己的 cookie 都讀不到 |
| 資料單向 | 方案 port 只讀 `ReadSource.listSpecFiles()`，不寫、不碰 GitHub 憑證、沒有任何 `/api` |
| 不用瀏覽器截圖 | 截圖是 server 端 Playwright 開方案 port 的同一頁 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/annotate.ts` | 新增。`Annotation`、`AnnotateMessage`、限制常數、`parseMessage` | 1 |
| `src/server/annotate/plan-server.ts` | 新增。方案 port 的 Hono app：路由、Host 檢查、CSP、注入 | 1 |
| `src/server/annotate/inject-script.ts` | 新增。注入的標註 script 字串 | 1 |
| `src/server/annotate/plans.ts` | 新增。從 `listSpecFiles()` 挑出 `specs/<f>/ui/*.html` | 1 |
| `src/server/main.ts` | 改。再起方案 port | 1 |
| `src/server/config.ts` | 改。`annotate_port` | 1 |
| `src/server/guard.ts` | 改。控制台 CSP 加 `frame-src` 方案 port | 1 |
| `src/server/annotate/screenshot.ts` | 新增。`Screenshotter` 介面與 Playwright 實作 | 2 |
| `package.json`、`package-lock.json` | 改。加 `playwright` | 2 |
| `src/server/annotate/submit.ts` | 新增。驗證、命名、整理留言、串起各步 | 3 |
| `src/server/events/writer.ts` | 改。新增 `commitFeedback`（單一 commit 放多個檔） | 3 |
| `src/server/routes/actions.ts` | 改。`POST /api/specs/:feature/annotate` | 3 |
| `src/server/routes/read.ts` | 改。`GET /api/specs/:feature/plans` | 3 |
| `src/web/specs/annotate/AnnotatePage.tsx` | 新增。主畫面 | 4 |
| `src/web/specs/annotate/AnnotationList.tsx` | 新增。右欄清單與參考圖 | 4 |
| `src/web/specs/annotate/useFrameMessages.ts` | 新增。收發 `postMessage`，驗 origin 與 source | 4 |
| `src/web/specs/SpecPage.tsx` | 改。requirements 有方案時多一個入口 | 4 |
| `src/web/api.ts` | 改。兩個呼叫 | 4 |

## 6. Components & Interfaces

### B1 方案伺服器與標註 script — Full Block

**路由（方案 port）：**

| 路由 | 回什麼 |
|---|---|
| `GET /plan/:feature/:name` | `specs/<feature>/ui/<name>` 的 HTML，注入 script，帶 CSP |
| 其他任何路徑與方法 | 404 / 405 |

| 規則 | 做法 |
|---|---|
| 路徑 | `:feature` 照 `isValidFeature`；`:name` 只認 `^[A-Za-z0-9._-]+\.html$`；只從 `plans.ts` 的清單取，不碰檔案系統。`ui/ref/` 因為含 `/` 不在清單裡（R1.5、R6.7） |
| Host | 只收 `127.0.0.1:<方案埠>`、`localhost:<方案埠>`，其他 403（R6.5） |
| 回應標頭 | `Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; frame-ancestors <控制台 origin 兩個>; sandbox allow-scripts`。`Set-Cookie` 一律不送，也不讀 `Cookie`（R6.5、R6.9） |
| 注入 | 在 `</head>` 前插一個 `<script>`；沒有 `</head>` 就放在 `<body>` 前；兩個都沒有就放最前面。方案自己的 `<script>` 照舊跑（草圖需要互動），但連不到外面 |
| 讀不到 | 該檔不在清單：404 純文字，原因寫出來（R1.4）。`listSpecFiles` 丟錯：502 純文字寫原文 |

**注入 script 與 postMessage 協定（R6.3、R6.4）：**

| 訊息 | 方向 | 內容 |
|---|---|---|
| `annotate:mode` | 控制台 → 方案 | `{mode: "element" \| "region" \| "off"}` |
| `annotate:pick` | 方案 → 控制台 | `{selector, text, rect, viewport}`，`text` 截到 200 字 |
| `annotate:region` | 方案 → 控制台 | `{rect, viewport}` |
| `annotate:pins` | 控制台 → 方案 | `[{n, rect}]`，方案畫編號釘與框 |

- `rect` 是相對文件的 `{x, y, w, h}`；`viewport` 是 iframe 的 `{w, h}`。
- 方案端用 `parent.postMessage(msg, <控制台 origin>)`，origin 由 server 在注入時寫死，不用 `"*"`。
- 方案端只收 `event.source === parent` 的訊息。
- 控制台端收訊息驗 `event.source === iframe.contentWindow`，並用 `parseMessage` 嚴格解析，欄位型別或長度不對就丟掉。
- 方案頁沒有可點的元素時（空白頁），點元素拿到 `body`（照建議 2）。
- selector 產法：有 `id` 用 `#id`，否則由下往上用 `tag:nth-of-type(n)` 接到 `body`，不用 class（方案常改）。
- 框區域小於 8 × 8 的不送。
- 只標一打開看得到的畫面：script 不記錄點擊步驟，不攔方案自己的事件，標註模式開著時用 capture 階段的 click 與 mousedown 擋掉方案自己的處理。

**共用型別（`src/shared/annotate.ts`）：**

| 型別 | 欄位 |
|---|---|
| `Rect` | `x`、`y`、`w`、`h`（數字，有限） |
| `Annotation` | `n`（編號）、`plan`（檔名）、`kind`（`element`／`region`）、`selector`（選填）、`text`（選填）、`rect`、`viewport`、`note`、`images` |
| `AttachedImage` | `name`（廠主的原檔名，只用來顯示）、`mime`、`data`（base64） |
| `SubmitBody` | `picked`（檔名或 `null`）、`annotations`、`sha`、`doc_sha` |
| 常數 | `MAX_IMAGES = 5`、`MAX_IMAGE_BYTES = 5 * 1024 * 1024`、`MAX_BODY_BYTES = 60 * 1024 * 1024`、`MIN_REGION = 8` |

### B2 截圖 — Full Block

`Screenshotter`：`shoot(a: { url: string; viewport: {w,h}; marks: {n, rect, selector?}[] }) => Promise<{ok: true; png: Buffer} | {ok: false; error: string}>`

| 規則 | 做法 |
|---|---|
| 一個方案一次 | 同一個方案上的全部標註畫在同一張圖，檔名 `shot-<方案名>.png`；每個標註的留言指向它，並寫編號（R5.3） |
| 開哪一頁 | `http://127.0.0.1:<方案埠>/plan/<feature>/<name>`，所以走一樣的 CSP、一樣連不到外面（R6.6、R6.9） |
| 框線 | 開頁後用 `page.evaluate` 在 document 末端加 `position:absolute` 的框與編號。元素標註先用 `selector` 重算 rect，找不到就用送來的 `rect`；區域標註用送來的 `rect` |
| 視窗 | `viewport` 取該方案各標註中最大的 `w`、`h`，`fullPage: true` |
| 逾時 | 開頁與截圖合計 30 秒 |
| Chromium 沒裝 | 回 `{ok: false, error}`，內容寫 `未安裝 Chromium，請執行 npx playwright install chromium` |
| 生命週期 | 每次送出起一個 browser，用完就關；不常駐 |
| 隔離 | 瀏覽器 context 設 `javaScriptEnabled: true`、`serviceWorkers: "block"`，並用 `route` 擋掉非 `127.0.0.1:<方案埠>` 的請求 |

測試用假的 `Screenshotter`；真的 Playwright 只在一條整合測試跑，找不到 Chromium 時跳過並印原因。

### B3 送出 — Full Block

`POST /api/specs/:feature/annotate`，body 是 `SubmitBody`。

| 步 | 做什麼 | 失敗時 |
|---|---|---|
| 0 | 驗請求：功能名稱、方案檔名都在 `plans.ts` 清單裡、`picked` 是 `null` 或清單裡的檔名、標註與圖片的數量與大小、圖片 mime 只認 png／jpeg／gif／webp 並檢查檔頭。沒有標註且 `picked` 是 `null` 不收（R4.4） | 400，寫原因 |
| 1 | 重查：這一道是 requirements、`generated: true`、`approved: false`，`sha` 與 `doc_sha` 對得上（沿用 `recheck`） | 回 `STALE` 與最新內容 |
| 2 | 每個有標註的方案各截一張 | **整個停**：不 commit、不留言、不退回（R5.4） |
| 3 | `commitFeedback`：一個 commit 放全部圖到 `specs/<feature>/feedback/<UTC yyyymmdd-hhmmss>/` | 不留言、不退回，回 GitHub 原文（R5.6） |
| 4 | `returnGate(requirements, reason = 整理好的留言)`：改 `spec.json`、留言 | 回 `returnGate` 的失敗訊息。這時圖已經在分支上，訊息寫「圖已 commit，退回沒成」 |

**`commitFeedback(ctx, {issue, feature, dir, files, message})`：**

- 路徑只收 `^specs/<feature>/feedback/\d{8}-\d{6}/[A-Za-z0-9._-]+\.(png|jpe?g|gif|webp)$`，不收別的（R5.1、不放 `ui/`）。
- 落點永遠是 `spec/<issue>`；`locateSpecBranch` 回 `merged` 就拒絕，沿用 `commitFile` 的行為。
- 用 Git Data API：建 blob、建 tree（base 是分支現在的 tree）、建 commit、更新 ref（不 force）。ref 更新失敗（分支被別人推過）回失敗，不重試。
- 檔名由 server 產：`<n>-ref-<k>.<副檔名>`、`shot-<方案名去掉 .html>.png`。廠主的原檔名不進路徑，只寫在留言裡。

**留言（`returnGate` 的 reason）：**

```
## 廠主在畫面方案上標註

選：<檔名>｜都不對，照標註重畫

### <方案檔名>
截圖：<路徑>

**<n>.** <點元素 selector「文字」｜框區域 x,y,w,h>
意見：<照實>
參考圖：<路徑>…
```

意見用引用區塊，內文原樣貼，不改寫、不轉義 Markdown 以外的東西（R2.3、R5.3）。

### B4 標註畫面 — Full Block（碰資料）

**畫面每一個欄位的來源（4.4）：**

| 欄位 | 從哪來 |
|---|---|
| 方案分頁（檔名清單） | 新增 `GET /api/specs/:feature/plans`，回 `{plans: {name: string; ok: boolean; error?: string}[], origin: string}`；`origin` 是方案 port 的網址，`plans` 來自 `plans.ts`。路由與型別列在 B3 的檔案清單 |
| 規格現在的 sha 與 `doc_sha` | 既有 `SpecFeature.spec_json.sha` 與 `files["requirements.md"].sha`（`src/shared/model.ts`） |
| requirements 是否在等核准 | 既有 `spec_json.content` 解出的 `approvals.requirements`，同 `ApprovalBar.tsx` |
| 方案渲染 | iframe 的 `src` = `origin + /plan/<feature>/<name>`，`sandbox="allow-scripts"` |
| 標註（編號、類型、selector、文字、rect） | `annotate:pick`、`annotate:region` 訊息，型別 `Annotation`（新增，`src/shared/annotate.ts`） |
| 意見、參考圖、選這個 | 前端本地狀態，不存任何地方；送出才進 `SubmitBody` |
| 送出結果 | 既有 `EventResult`、`SpecResult` |

| 行為 | 做法 |
|---|---|
| 入口 | `SpecPage` 在 `plans.length > 0` 且 requirements 在等核准時，多一個「標註畫面方案」按鈕；沒有 `.html` 就不顯示（R1.2） |
| 標註模式 | 兩個切換鈕送 `annotate:mode`。同時只有一個模式 |
| 編號 | 標註陣列的位置 + 1；刪掉就重排並送 `annotate:pins`（R2.4、R2.5） |
| 清單長文字 | selector 與文字用既有的截斷加 Tooltip 元件（`docs/design-system.md`）（R2.6） |
| 貼上 | 意見欄的 `paste` 事件取 `clipboardData.files`；選檔用 `<input type="file" accept="image/*">`（R3.1、R3.2） |
| 拒絕 | 超過 5 張、超過 5 MB、`type` 不是 `image/*`：不加，在該標註下寫出原因（R3.3）。server 還會再驗一次 |
| 選這個 | 單選，存方案檔名；再按一次同一個取消（R4.2）。不選照樣能送（R4.3） |
| 送出鈕 | 沒有標註且沒選時停用，寫原因（R4.4）。送出中停用，結果成功顯示連結，失敗顯示原文（R5.6） |
| 方案讀不到 | iframe 的 `onError` 拿不到 HTTP 狀態，前端 `fetch` 方案 port 又被 CORS 擋。所以由 `GET /plans` 回每個方案是否可讀，不可讀的分頁標紅並寫原因（R1.4） |

## 7. Data Models

不新增儲存。型別見 B1。`SpecFeature` 不改；`spec.json` 不加欄位。

| 新增的磁碟內容 | 在哪 |
|---|---|
| `specs/<feature>/feedback/<時間>/` 底下的 png／jpeg／gif／webp | 規格分支，隨規格一起合併進預設分支 |

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 控制台頁
  participant F as 方案 iframe
  participant C as 控制台 server
  participant S as 截圖
  participant G as GitHub
  W->>F: annotate:mode
  F-->>W: annotate:pick
  W->>C: POST annotate
  C->>S: shoot
  S-->>C: png
  C->>G: 一個 commit 放圖
  C->>G: 改 spec.json 並留言
  C-->>W: EventResult
```

**會被反覆叫的東西（4.6）：**

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `GET /plan/...`（方案 port） | 廠主打開或換分頁時一次，不輪詢 | 讀一次 `listSpecFiles()`（走既有快取） |
| `GET /api/specs/:feature/plans` | 開標註畫面時一次 | 讀一次 `listSpecFiles()` |
| `annotate:pins` | 每次新增或刪除標註一次 | 一則訊息，沒有網路 |
| `POST annotate` | 廠主按送出時一次 | 起一個 Chromium、每個方案一張截圖、約 `4 + 圖片數` 個 GitHub 請求（blob 每張一個，另加 tree、commit、ref，再加 `returnGate` 的 commit 與留言） |

沒有計時器，沒有輪詢。方案 port 不叫 GitHub，只讀既有快取。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 方案 port 的路由、Host、路徑限制、只送 `ui/*.html` | Vitest，用 Hono 的 `app.request`。含 `../`、`ui/ref/x.html`、非 `.html`、錯的 Host、錯的方法 |
| CSP 與回應標頭 | 斷言完整字串；斷言沒有 `Set-Cookie` |
| 注入位置 | 有／沒有 `</head>`、沒有 `<body>` 的 HTML |
| postMessage 協定 | `parseMessage` 的對與錯：欄位缺、型別錯、太長、rect 是 NaN |
| 注入 script 的行為 | jsdom：點元素送 `annotate:pick`、框小於 8 不送、`origin` 寫死不是 `*` |
| 送出的驗證與順序 | 假的 `Screenshotter` 與假的 `ctx.request`：截圖失敗時一個請求都沒發（R5.4）；commit 失敗時沒留言；退回失敗時訊息寫圖已 commit |
| `commitFeedback` | 路徑白名單、`merged` 拒絕、ref 更新失敗不重試 |
| 圖片驗證 | 檔頭與 mime 不符、第六張、5 MB 加一位元組、SVG |
| 留言格式 | 意見原樣出現；多方案；沒選方案；沒有標註只選方案 |
| 前端 | Testing Library：貼上、選檔、拒絕原因、刪除重排、單選、送出停用條件、方案讀不到 |
| 控制台 CSP | `frame-src` 只含方案 port 兩個 origin |
| 請求預算 | 數 `listSpecFiles` 的呼叫：開畫面與換分頁各不超過 1 次、送出不超過 2 次；超過就紅（`checks.json` 的 `commands.test` 跑得到） |
| 真的截圖 | 一條整合測試，找不到 Chromium 就跳過並印原因 |

## 10. Integration & Migration Notes

1. 順序 B1 → B2 → B3 → B4，各自合併後 CI 要綠；B1 之後方案 port 就會起，沒有前端入口也無害。
2. B2 加 `playwright` 依賴。`npm ci` 會裝套件但不裝瀏覽器；瀏覽器要在筆電上跑一次 `npx playwright install chromium`（廠主已接受）。CI 的測試不需要 Chromium。
3. `deploy/` 的 systemd 範本不改：方案 port 在同一個行程裡。換版時兩個 port 一起換。
4. 預覽（seed 模式）也起方案 port，讀 `seed/` 的規格。`seed/` 要有一個帶 `ui/*.html` 的規格，驗證站才有東西錄；這由 B1 的子任務補一個。
5. 隔離規則的正式條文在腳手架 `security.md`（factory-scaffold#253）。條文還沒進來之前，這份 design 第 6 節 B1 就是實作的依據。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 方案自己的 script 能做什麼 | `allow-scripts` 讓它能跑，但碰不到控制台（不同 origin、opaque origin）、連不到網路（CSP）。它仍能改自己的畫面、對 `parent` 送任意 `postMessage`，所以控制台端一律嚴格解析 |
| 截圖與瀏覽器渲染有差 | 字型與視窗大小可能不同；框線位置以元素重算為主，所以只影響外觀不影響指向 |
| Chromium 大小 | 約 150 MB，裝在筆電上。裝不起來時送出失敗並寫明指令（廠主已接受） |
| 請求主體很大 | 上限 60 MB；超過回 413 並寫出上限 |
| 方案 port 被占用 | 啟動失敗並印出是哪個 port；不自動換埠，因為控制台 CSP 與 iframe 網址都寫這個值 |
| 圖片進了 git 歷史就拿不掉 | 這是廠主要的行為（`feedback/` 隨規格合併）。限制 5 張、5 MB 就是為了壓住大小 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `writer.ts`、`actions.ts`、`read.ts`。它改 `mergePull` 與佇列狀態，這一筆加 `commitFeedback`、`POST /annotate`、`GET /plans` | 不用等 |
| #1343 stop-if-ui | 不是，只是改同一個檔案 `writer.ts`。它改 `commitFactoryJson` 的驗值，這一筆加 `commitFeedback` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | B4 入口與方案分頁；B1 `GET /plan/:feature/:name` |
| R1.2 | B4 入口（`plans.length > 0`） |
| R1.3 | B1 注入 script 不記錄步驟 |
| R1.4 | B1 讀不到的 404／502；B4 `plans` 的 `ok`／`error` |
| R1.5 | B1 路徑規則與 `plans.ts` |
| R2.1 | B1 `annotate:pick`；B4 標註清單 |
| R2.2 | B1 `annotate:region` 與 `MIN_REGION` |
| R2.3 | B4 意見欄；B3 留言原樣貼 |
| R2.4 | B4 編號重排 |
| R2.5 | B1 `annotate:pins`；B4 清單同一編號 |
| R2.6 | B4 清單長文字 |
| R3.1 | B4 貼上 |
| R3.2 | B4 選檔 |
| R3.3 | B4 拒絕；B3 步驟 0 |
| R3.4 | B4 移除已附的圖 |
| R4.1 | B4 每個方案各一份標註與「選這個」 |
| R4.2 | B4 單選 |
| R4.3 | B4 不選照樣能送；B3 留言「都不對」 |
| R4.4 | B4 送出鈕停用；B3 步驟 0 |
| R5.1 | B3 `commitFeedback` |
| R5.2 | B3 留言格式 |
| R5.3 | B3 留言格式；B2 `shot-<方案名>.png` |
| R5.4 | B2 失敗回傳；B3 步驟 2 |
| R5.5 | B3 步驟 4 `returnGate` |
| R5.6 | B3 步驟 3、4 失敗回傳；B4 失敗顯示原文 |
| R5.7 | B3 步驟 1 `recheck` 只認一道 |
| R6.1 | B1 另一個 port；`config.ts` 的 `annotate_port` |
| R6.2 | B4 iframe |
| R6.3 | B1 `inject-script.ts` |
| R6.4 | B1 協定與 `parseMessage` |
| R6.5 | B1 Host 檢查、綁 `127.0.0.1`、不帶 cookie |
| R6.6 | B2 |
| R6.7 | B1 路徑規則 |
| R6.8 | B1 第 6 節；本設計不改 `security.md` |
| R6.9 | B1 CSP；B2 `route` 擋外連 |
