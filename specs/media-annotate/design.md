# 技術設計 — media-annotate

## 1. Overview

廠主在驗證關卡的燈箱裡，直接在截圖與錄影上框出一塊、寫標註。標註與 #2198 的文章標註同一份清單、同一個送出鈕。送出時多出位置、時間、框的範圍，以及畫了紅框與編號的標示圖。

做四件事：

1. 燈箱多一層標註：長按出框、拖框與角、錄影的時間軸紅線與列表。只在驗證關卡等廠主決定時開，更新日誌的燈箱照舊。
2. 草稿清單多一種 `media`：存在瀏覽器，沿用 #2198 的草稿存放。
3. 送出時在瀏覽器用 canvas 畫標示圖，隨退回一起送給 server。
4. server 的 `step-back` 多收圖：先把圖 commit 到專用分支，成功才留言，留言成功才換標籤。

畫面照 `docs/design/article-annotate/media.html` 與同目錄 `README.md` 第三節，不重畫。送出的文字格式照第三節「送出的內容」。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 驗證燈箱的截圖與錄影能標框、寫字、修改、刪掉 | 送出鈕、「標註還沒寫完」、有標註不能合併：#2198 已做，這一筆只讓證據標註算進同一份清單 |
| 錄影標時刻與時間段、時間軸紅線、列表 | 更新日誌的燈箱標註（照建議不做，見 requirements） |
| 電腦燈箱：縮圖在下方一列、右邊是列表 | 任務頁三欄版面的任何改動 |
| 送出的標示圖（一段時間兩張） | 真手機上的長按、系統儲存圖片選單、鍵盤的驗證（只能用模擬觸控，證據要寫明） |
| 標示圖存在哪裡：定在 6.5 | 新的 GitHub 事件種類。仍是留言加換標籤，外加一個 commit |

## 3. Boundary Commitments

| 塊 | 內容 | 能獨立完成的原因 |
|---|---|---|
| 1. 證據標註的型別、草稿、純函式 | `MediaAnnotation` 型別；草稿存放認得 `media`；送出文字多寫位置、時間、框；框的幾何（座標換算、夾在範圍內、紅線分排、時間段命中） | 純函式加測試。沒有人建立 `media` 標註，CI 照綠，畫面不變 |
| 2. 退回帶圖的 server | `step-back` 多收 `images`：驗證、commit 到 `feedback/<任務編號>`、再留言、再換標籤 | 只動 server 與測試。沒帶 `images` 時行為與現在一樣 |
| 3. 標示圖產生 | 瀏覽器端用 canvas 畫一格、一段時間的兩格；失敗回原因 | 純瀏覽器函式加測試，還沒接上畫面 |
| 4. 燈箱標註：圖片 | 燈箱多一個選填 prop 打開標註；長按、拖畫、拖框與角、卡片、修改與刪掉、電腦的「加標註」鈕、寫到一半不關燈箱、手機回上一頁 | 等 1。prop 沒傳時燈箱輸出不變，更新日誌不受影響 |
| 5. 燈箱標註：錄影 | 時間軸、紅線與分排、圓點拖成時間段、播放中長按停住、列表與連動、電腦版縮圖移到下方 | 等 4。只在錄影項目上啟用 |
| 6. 接上驗證關卡 | `VerifyThumbs` 與手機驗證畫面傳入 prop；退回送出時產標示圖、帶 `images`；成功才清草稿；失敗顯示原因並保留 | 等 1、2、3、5。這一塊合併後才看得到整個功能 |

順序：1 與 2 並行；3、4 等 1；5 等 4；6 等 2、3、5。前五塊合併後沒有人呼叫，畫面不會有半換的狀態。

## 4. Architecture

```mermaid
flowchart LR
  V[驗證關卡的證據縮圖] --> L[燈箱 加標註層]
  L --> G[手勢 長按 拖畫 拖框]
  G --> D[草稿存放 media]
  D --> F[送出純文字]
  D --> M[canvas 畫標示圖]
  F --> S[step-back 路由]
  M --> S
  S --> C[commit 圖到 feedback 分支]
  C --> K[留言]
  K --> W[換標籤]
```

| 步驟 | 說明 |
|---|---|
| 手勢 | 長按 500 毫秒且移動不超過 10 像素才算標註。縮放、拖曳、換張的手勢不經過這條路 |
| 座標 | 框存的是原圖像素。畫面座標與原圖座標互換時扣掉目前的位移與倍率，所以放大縮小框都在同一個位置 |
| 草稿 | 沿用 `store.ts`，鍵的 doc 是 `media:<PR 編號>`，跟文章的 `verify:<PR 編號>` 分開兩份 |
| 標示圖 | 送出當下才畫，不存草稿。圖片讀同源的證據路由，canvas 不會被污染 |
| 送出 | 先圖、再留言、再標籤。任何一步失敗，後面的都不做 |

資安：

| 項目 | 說明 |
|---|---|
| 憑證 | 前端沒有新增任何憑證。圖是廠主自己的畫面截出來的像素，由 server 用既有的權杖寫 |
| 寫入落點 | 只寫 `feedback/<任務編號>` 分支，永遠不是預設分支，也不是 PR 的分支，不 force。見 6.5 與第 11 節 |
| 圖片驗證 | 沿用 `src/server/annotate/submit.ts` 的檔頭與大小檢查（只收 PNG，上限 5 MB）。SVG 進不來 |
| 路徑 | server 自己組路徑，檔名只收 `annot-<N>.png` 與 `annot-<N>-end.png`，不信前端帶的路徑 |
| 廠主寫的字 | 照 #2198：`廠主說` 底下全是廠主寫的字，跳脫開頭符號，不改寫 |

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/article-annotate/types.ts` | `Annotation` 改成 `TextAnnotation` 與 `MediaAnnotation` 的聯集；加 `MediaAnnotation` |
| `src/web/article-annotate/store.ts` | `validItem` 認得 `kind: "media"`；`text` 的行為不變 |
| `src/web/article-annotate/format.ts` | `docRank` 認得 `media:<pr>`；`one()` 對 `media` 寫位置、時間、框的範圍、標示圖連結；沿用 `escapeNote` |
| `src/web/article-annotate/gateDoc.ts` | 新增 `mediaDoc(pr)`、`mediaDocs(task)`；`verifyDocs` 回傳文章與證據兩份 |
| `src/web/article-annotate/useAnnotations.ts` | `list` 對 `media` 不跑 `relocate`（它沒有原文） |
| `src/web/media-annotate/geometry.ts` | 新增。畫面與原圖座標互換、框夾在範圍內、角調整大小、紅線分排、時間段命中、時間顯示 |
| `src/web/media-annotate/gesture.ts` | 新增。長按、長按再拖、與縮放拖曳換張分開；移動超過門檻取消 |
| `src/web/media-annotate/MarkLayer.tsx` | 新增。畫面上的紅框、拖框、拖角、點紅框開那一則 |
| `src/web/media-annotate/MarkCard.tsx` | 新增。圖片點紅框跳出的卡片（修改、刪掉）；輸入框 |
| `src/web/media-annotate/Timeline.tsx` | 新增。錄影時間軸、紅線與分排、圓點拖成時間段 |
| `src/web/media-annotate/MarkList.tsx` | 新增。錄影的標註列表：跳過去、亮起、展開修改與刪掉 |
| `src/web/media-annotate/useMediaMarks.ts` | 新增。讀寫 `media` 草稿，給燈箱用；寫草稿只在加上、修改、刪掉 |
| `src/web/media-annotate/renderMark.ts` | 新增。用 canvas 畫標示圖，回 PNG |
| `src/web/media-annotate/uploads.ts` | 新增。把標註變成 `images` 與送出文字用的路徑 |
| `src/web/updatelog/Lightbox.tsx` | 多一個選填 prop `annotate`；沒傳時輸出不變。傳了才加標註層、電腦版換成縮圖在下方的版面、寫到一半時 `Esc` 與關閉不關 |
| `src/web/updatelog/updatelog.css` | 標註版面的樣式：縮圖列、右邊列表、紅框、紅線。只作用在 `annotate` 開的燈箱 |
| `src/web/task/stations/VerifyThumbs.tsx` | 驗證關卡等廠主決定時傳 `annotate` |
| `src/web/task/stations/Verify.tsx` | 把「是否在驗證關卡等廠主決定」傳進 `VerifyThumbs` |
| `src/web/mobile/MobileVerify.tsx` | 手機的證據燈箱同上 |
| `src/web/actions/useStepBackBody.ts` | 驗證退回的草稿多算 `media` 那一份；多回 `images` |
| `src/web/actions/StepBack.tsx` | 送出時產標示圖、帶 `images`；失敗顯示原因 |
| `src/web/mobile/MobileStepBack.tsx` | 同上，手機 |
| `src/server/routes/actions.ts` | `step-back` 多收 `images`，順序：驗證、commit、留言、換標籤 |
| `src/server/events/writer.ts` | 新增 `commitEvidenceMarks`：commit 一批 PNG 到 `feedback/<任務編號>` |
| `src/server/annotate/submit.ts` | 把 `checkImage` 與 `headerMatches` 匯出給 `step-back` 用，邏輯不改 |
| `src/web/media-annotate/*.test.ts(x)`、`src/server/routes/actions.test.ts`、`src/server/events/writer.test.ts` | 各檔的測試與請求預算測試 |

## 6. Components & Interfaces

### 6.1 證據標註的資料 — Full Block

```ts
interface MediaAnnotation {
  kind: "media";
  id: string;                    // 草稿內唯一
  doc: string;                   // media:<PR 編號>
  place: string;                 // 檔名，例如 video.webm
  file: string;                  // 證據清單裡的 name，用來找回那一個檔
  rect: { x: number; y: number; w: number; h: number }; // 原圖像素
  size: { w: number; h: number };                        // 原圖尺寸
  t: { start: number; end: number } | null;              // 秒。圖片是 null；一個時刻 start 等於 end
  note: string;
}
```

| 欄位 | 在畫面這一側從哪裡來 |
|---|---|
| `place`、`file` | 既有 `EvidenceRef.name`（`Lightbox` 的 `items[index]`） |
| `doc` | 新增 `mediaDoc(pull)`，`pull` 來自既有 `EvidenceRef.pull` |
| `size` | `<img>` 的 `naturalWidth/Height`、`<video>` 的 `videoWidth/Height` |
| `rect` | 手勢座標經 6.2 換算 |
| `t` | `<video>` 的 `currentTime`；時間段是時間軸圓點拖出的結尾 |
| `note` | 卡片或列表裡的輸入框 |

| 規則 | 說明 |
|---|---|
| 草稿鍵 | `factory-console:annotate:<任務編號>:驗證:media:<PR 編號>`，值格式同 #2198（`v: 1`） |
| 讀 | 欄位不對的那一則當壞掉，整份當沒有草稿（跟文字標註一致） |
| 寫 | 只在加上、修改、刪掉時寫；拖框中不寫，放手才寫 |
| 編號 | 送出時與文章標註一起排：先文章（提問、規格、審查、驗證），再證據；證據內照 PR 編號、檔名、`t.start` |
| 送出成功 | `useStepBackBody.clear` 一併清掉這一份 |

### 6.2 座標與框 — Full Block

```ts
function toNatural(pt: Point, view: { pan: Point; zoom: number; box: DOMRect; size: Size }): Point;
function clampRect(r: Rect, size: Size): Rect;           // 留在 0..size 內，寬高至少 8 像素
function resizeCorner(r: Rect, corner: "nw" | "se", to: Point, size: Size): Rect;
function lanes(marks: { t: { start: number; end: number } }[]): number[];  // 每一則排在第幾排，重疊就換排
function activeAt(marks: MediaAnnotation[], now: number): string[];        // 正在播的那些 id
```

| 規則 | 說明 |
|---|---|
| 同一個位置 | 框以原圖像素存。畫面上的框 = 原圖座標 × 目前倍率 + 位移，放大、縮小、拖曳時重算，所以不跟著螢幕座標（Req 1.8） |
| 範圍 | `clampRect` 把框留在原圖內（Req 2.3） |
| 角 | 只有左上與右下兩個角可拖（Req 2.2） |
| 分排 | 兩段時間有交集就換排；一個時刻視為長度 0，只在與別段有交集時換排（Req 3.5） |
| 命中 | `activeAt` 以 `start ≤ now ≤ end` 判斷，一個時刻只在 `now` 落在它 ±0.25 秒內算亮起 |
| 整段時間不動 | 框沒有時間欄位，所以整段時間裡位置不變（Req 3.3） |

### 6.3 手勢 — Full Block

```ts
function useLongPress(opts: {
  onPress: (pt: Point) => void;          // 長按到了
  onDrag: (from: Point, to: Point) => void; // 長按不放再拖
  onEnd: () => void;
}): PointerHandlers;
```

| 規則 | 說明 |
|---|---|
| 長按 | `pointerdown` 起 500 毫秒計時。期間移動超過 10 像素、第二指落下、`pointerup` 或 `pointercancel` 都取消，不建立標註（Req 1.4） |
| 長按到了 | 在那個點建立預設大小的框並打開輸入框；放大倍率與位移不動（Req 1.1） |
| 長按不放再拖 | 計時到了之後繼續拖，直接畫出框，放手時定案（Req 1.2） |
| 已有框的地方 | 長按一律建立新的，不選到舊的框；只有點（短按）紅框才打開那一則（Req 1.5、2.4） |
| 滑鼠 | 電腦的滑鼠長按同樣算，另外有「加標註」鈕：按了在畫面中央出一個框（Req 1.6） |
| 手機 | 不渲染「加標註」鈕（Req 1.7）。判斷用既有 `useIsMobile` |
| 與縮放分開 | 燈箱原有的 `onPointerDown` 照舊先跑；長按只在單指、倍率任何值都能啟動，兩指一落下就取消 |
| 播放中長按 | 錄影先 `pause()` 再取 `currentTime`，標在停住的那一刻（Req 3.1） |
| 長按選單 | 圖片與錄影元素 `-webkit-touch-callout: none`，攔 `contextmenu`，避免長按跳出系統的儲存圖片選單 |

### 6.4 錄影的時間軸與列表 — Full Block

| 規則 | 說明 |
|---|---|
| 紅線 | 每一則在時間軸上畫一條：一個時刻是一個點，一段時間是一條線；依 `lanes` 分排（Req 3.4、3.5） |
| 點紅線 | 開那一則：跳到 `t.start`、停住、列表展開那一則（Req 3.6、4.4） |
| 圓點拖成時間段 | 新標註的輸入框打開時，時間軸上出現一個圓點在 `start`；往右拖，`end` 跟著變，畫面也跟著走；往左拖不小於 `start` |
| 列表位置 | 手機在時間軸下面，電腦在右邊（Req 4.1）；沒有標註就不渲染（Req 4.7） |
| 排序 | 依 `t.start`，同時刻照建立順序；太長時列表自己捲動（Req 4.2） |
| 點一則 | 跳到 `t.start`、停住、框亮起、展開「修改」「刪掉」（Req 4.3） |
| 播到哪 | `timeupdate` 時用 `activeAt` 算出正在播的，列表那一則亮起（Req 4.5） |
| 不跳卡片 | 錄影的標註只在列表看，不渲染卡片（Req 4.6）；圖片沒有列表，點紅框跳卡片（Req 5.1、5.2） |
| 寫標註時 | 手機先把列表收起來（Req 4.8）；輸入框放在時間軸下面，不蓋住畫面（Req 6.3） |
| 刪掉 | 直接刪，不再問；框、紅線、列表都跟著消失（Req 5.3、5.4） |

### 6.5 標示圖與送出 — Full Block

標示圖存哪裡（requirements 留給這一道定）：

| 選項 | 為什麼不選／選了 |
|---|---|
| 放進 PR 的分支 | 不選。會動到工人的 PR、重跑 CI，也讓「合併要晚於證據」的時間比對失準 |
| 放進 `spec/<任務編號>` | 不選。規格最後會合併進預設分支，圖會跟進去，而且簡單任務沒有規格分支 |
| **專用分支 `feedback/<任務編號>`，從預設分支開，只放這些圖** | **選這個。** 不會被合併，刪掉分支就清乾淨；工人用 `git fetch` 就讀得到 |

```ts
// 前端
function renderMark(src: HTMLImageElement | HTMLVideoElement, a: MediaAnnotation, n: number, at: "start" | "end"): Promise<Blob>;
// server
function commitEvidenceMarks(ctx: EventContext, a: {
  issue: number; dir: string;
  files: { name: string; content: Buffer }[];
  message: string;
}): Promise<EventResult>;
```

| 規則 | 說明 |
|---|---|
| 畫法 | 圖片：畫原圖，疊紅框與編號。錄影：用一個看不見的 `<video>`，`currentTime` 設到那一刻、等 `seeked`、畫那一格。一段時間畫 `start` 與 `end` 兩張（Req 9.4、9.5） |
| 檔名 | `annot-<N>.png`；時間段多一張 `annot-<N>-end.png`。N 是送出時的編號 |
| 路徑 | `feedback/<任務編號>/<yyyymmdd-hhmmss>/<檔名>`。時間資料夾由前端以 UTC 產生，server 驗格式 |
| 送出文字 | 每則證據標註寫：`**位置：**` 檔名、`**時間：**`（錄影才有；一個時刻寫那一刻，一段時間寫「開頭 到 結尾」）、`**框的範圍：** x、y、寬、高（原圖 W×H）`、`![標註-N](<路徑>)`（時間段多一張 `![標註-N-結束](<路徑>)`）、`**廠主說：**` 加廠主的字（Req 9.2–9.7）。時間寫成 `m:ss.s` |
| 失敗 | 任何一張畫不出來：不送請求，畫面顯示原因，草稿不動（Req 9.8） |

`step-back` 的 server 規則：

| 步驟 | 說明 |
|---|---|
| 1 | 原有的檢查不動：編號、異常、剛好一個狀態標籤、`from`、`to`、`body` 是字串 |
| 2 | `images` 沒帶：照 #2198 現在的行為。帶了：必須是清單，最多 40 張；每張 `name` 符合 `annot-<N>(-end)?.png`、`data` 是合法 base64、檔頭是 PNG、不超過 5 MB。不合格整個回失敗，什麼都不寫 |
| 3 | `images` 有、但 `body` 沒有字：回失敗（圖一定要有一則文字去講它） |
| 4 | `commitEvidenceMarks`：落在 `feedback/<任務編號>`。分支不存在就從預設分支開；存在就接在後面；不 force。失敗：回失敗，**不留言、不換標籤**（Req 9.8） |
| 5 | `postComment`。失敗：回失敗，不換標籤。**錯誤訊息寫明圖已經 commit 了**（跟 plan-annotate 一致），草稿保留 |
| 6 | `swapStatusLabel`，回它的結果 |

只作用在路徑上這一筆任務（Req 9.9）：分支與路徑都由 server 用路徑上的編號組出來。

### 6.6 燈箱的版面 — Summary Only

`Lightbox` 的 `annotate` prop 沒傳時，輸出一個字不動。傳了之後，電腦版：證據縮圖移到畫面下方排成一列，右邊給標註列表（Req 7.1）。手機版沿用現有版面，列表與輸入框只在需要時出現（Req 7.2）。任務頁的三欄不動，燈箱是掛在 `body` 的浮層（Req 7.3）。

### 6.7 在哪裡能標 — Summary Only

`Verify.tsx` 判斷任務的狀態標籤是 `fac-evidence`（驗證關卡等廠主決定）才傳 `annotate`；其他狀態不傳，行為照舊（Req 8.1、8.3）。更新日誌的 `UpdateLogDetail` 不傳（Req 8.2）。

## 7. Data Models

沒有新的 server 資料表，不存任何狀態。

| 項目 | 說明 |
|---|---|
| 前端 | `MediaAnnotation` 與草稿 JSON，只活在瀏覽器 |
| `step-back` 請求 | 多一個選填的 `images: { name: string; data: string }[]`，`data` 是 base64 的 PNG |
| GitHub | 一個專用分支 `feedback/<任務編號>`，裡面只有 PNG |

草稿檔格式不變（`v: 1`），`list` 裡的每一則多一種 `kind`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant O as 廠主
  participant L as 燈箱
  participant D as 草稿存放
  participant B as 退回按鈕
  participant S as server
  participant G as GitHub
  O->>L: 長按 寫字 按加上
  L->>D: 存一則
  O->>B: 按退回
  B->>B: canvas 畫標示圖
  B->>S: step-back 帶 body 與 images
  S->>G: commit 圖到 feedback 分支
  S->>G: 留言
  S->>G: 換標籤
  S-->>B: 成功
  B->>D: 清草稿
```

| 步驟 | 說明 |
|---|---|
| 1 | 驗證關卡等廠主決定，燈箱開啟標註 |
| 2 | 標註加上才寫草稿 |
| 3 | 按退回：畫圖失敗就停在前端 |
| 4 | server 先圖、再留言、再標籤，任何一步失敗就停 |
| 5 | 成功才清草稿並刷新頁面 |

| | 多久一次 | 一次做多少 |
|---|---|---|
| 播放中的亮起判斷 | `timeupdate`，播放時約每秒 4 次 | 對這一個檔的標註（最多幾十則）跑 `activeAt`，只在亮起的集合改變時才重畫列表。不讀檔、不打請求 |
| 拖框、拖圓點 | 手指移動時，用 `requestAnimationFrame` 合併，最多每秒約 60 次 | 重算一個框的位置；只改該元素的 `style`，不寫草稿、不重畫列表 |
| 草稿寫入 | 只在加上、修改、刪掉 | 寫一個鍵 |
| 畫標示圖 | 只在按退回時一次 | 每則一到兩個 canvas，錄影每張要等一次 `seeked` |
| 退回請求 | 按一次一個 | 一個 commit、一則留言、一次換標籤 |

沒有新增計時器與輪詢，也沒有新的 GitHub 讀取。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `geometry.test.ts` | 畫面與原圖座標互換（放大、位移後同一個點）；框夾在範圍內；兩個角的調整；分排（無重疊一排、重疊兩排、三段）；`activeAt` 的邊界 |
| `gesture.test.ts` | 長按 500 毫秒才出框；移動超過 10 像素取消；兩指取消；縮放與拖曳與換張不建立標註；已有框的地方長按建立新的；長按再拖畫框 |
| `useMediaMarks.test.tsx` | 加上、修改、刪掉才寫草稿；拖框中不寫；各自一份；壞的 JSON 當沒有 |
| `store.test.ts`、`format.test.ts`（補） | `media` 通過驗證；一個時刻與一段時間的輸出；位置、框的範圍、原圖尺寸、標示圖連結；`廠主說` 底下全是跳脫過的廠主的字；與文章標註同一份編號 |
| `Timeline` 與 `MarkList` 的測試 | 紅線與分排；點紅線與列表互相展開；播放時亮起；沒有標註不渲染；手機寫字時列表收起 |
| `Lightbox` 的測試 | 沒傳 `annotate` 時輸出不變（含更新日誌）；傳了才有標註層；寫到一半 `Esc` 與「關閉」不關；手機回上一頁關掉且不留紀錄；手機沒有「加標註」鈕、電腦有 |
| `renderMark.test.ts` | 畫出的 PNG 有檔頭；時間段兩張；`seeked` 沒來時回失敗 |
| `actions.test.ts`（server） | 沒帶 `images` 行為不變；順序是 commit、留言、標籤（看呼叫紀錄）；commit 失敗不留言不換標籤；留言失敗不換標籤且訊息寫圖已 commit；檔名、檔頭、大小、張數不合格整個拒；有圖沒字拒 |
| `writer.test.ts` | `commitEvidenceMarks` 只落在 `feedback/<編號>`、不 force、路徑與檔名限制、分支不存在時從預設分支開 |
| 請求預算測試 | 渲染標註的整個流程（長按、拖框、播放亮起），數 `fetch` 0 次、`localStorage.setItem` 只在加上與刪掉時呼叫，超過寫死的上限就紅；`timeupdate` 連發一百次，列表重畫次數不超過亮起集合改變的次數 |
| 驗證站證據 | 電腦錄：長按出框、拖框、錄影標一個時刻與一段時間、紅線分排、列表跳過去、修改與刪掉、退回並看到留言與圖。手機（模擬觸控）錄：長按、輸入框在時間軸下、回上一頁。證據寫明：長按、系統儲存圖片選單與鍵盤只用模擬的觸控試過，沒有在真的手機上驗 |

預覽不新增 `preview.scenarios`：預覽的種子資料要有一筆停在 `fac-evidence` 且帶圖片與錄影的任務。種子是否已有，由塊 6 的實作站查；沒有就在塊 6 補（見第 11 節）。

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 1 與 2 並行；3、4 等 1；5 等 4；6 等 2、3、5 | 塊 2 是 server，沒有人帶 `images` 時行為不變 |
| #2198 | 已上線。沿用它的 `store.ts`、`format.ts`、`useAnnotationSubmit.ts`、送出鈕、「標註還沒寫完」與「有標註不能合併」。證據標註的 doc 是 `media:<PR>`，進同一份 `verifyDocs`，所以合併與看過了的擋住規則自動涵蓋 |
| `feedback/<編號>` 分支 | 第一次送出時自動建立。不自動清理 |
| 展示用的靜態頁（`SHOWCASE`） | 標註層與送出照其他送出元件在 `SHOWCASE` 回 `null`，`Lightbox` 的 `annotate` 在 `SHOWCASE` 不傳 |
| migration | 不需要 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2198（`specs/article-annotate/`） | 不是。它已上線；這一筆在同樣的檔案（`types.ts`、`store.ts`、`format.ts`、`gateDoc.ts`、`useStepBackBody.ts`、`actions.ts` 的 `step-back`）上加 `media`，加的不是同一個東西 | 不用等。塊 1 開工時以預設分支現在的檔案為準 |
| #2176（`specs/mobile-diff-gate/`） | 不是。它改手機審查與驗證的畫面；這一筆在 `MobileVerify.tsx` 只多傳一個 prop | 不用等。塊 6 開工時再看一次 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 專用分支是新的寫入落點 | `feedback/<編號>` 之前沒有人寫過。它不是預設分支，也不是 PR 的分支，不 force，只收 PNG，路徑由 server 組。難撤銷度低（刪分支即可）。審查站請特別看 `commitEvidenceMarks` 的路徑與分支名驗證 |
| 留言裡的圖連結 | 圖在分支上，不在 GitHub 留言能直接顯示的位置（私有倉庫要登入）。工人讀的是路徑，用 `git fetch` 取；廠主看留言時圖不一定顯示。接受 |
| 圖多時請求很大 | 40 張乘 5 MB 理論上限很大。實際的標示圖是一格畫面的 PNG，通常不到 1 MB；server 的請求大小上限若擋下，退回失敗並顯示原因，草稿保留。塊 2 要實測並把上限寫進測試 |
| 錄影 `seeked` 的時間 | 長的錄影在跳到那一刻時要等解碼，可能要幾秒。畫面顯示「正在畫標示圖」；逾時 10 秒當失敗 |
| 預覽種子沒有停在驗證關卡的任務 | 驗證站錄不到。塊 6 先查種子，沒有就補一筆（只動種子資料，不動合約） |
| 手機長按 | 只在模擬的觸控試過，真機可能有系統選單漏掉。照 requirements，證據寫明 |
| 「刪掉」不再問 | 照建議走。猜錯了改 Requirement 5 第 3 條與畫面稿 |
| 一個時刻的亮起範圍 | ±0.25 秒是這一道定的，requirements 沒寫數字。猜錯了只改 `activeAt` |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 長按出框打開輸入框，倍率不變 | 6.3 |
| 1.2 長按再拖畫框 | 6.3 |
| 1.3 保留縮放、拖曳、換張、關閉 | 6.3（與縮放分開）、6.6 |
| 1.4 縮放等不建立標註 | 6.3 |
| 1.5 已有框的地方長按建立新的 | 6.3 |
| 1.6 電腦有「加標註」鈕與滑鼠長按 | 6.3 |
| 1.7 手機沒有「加標註」鈕 | 6.3 |
| 1.8 框跟著畫面的同一個位置 | 6.2 |
| 2.1 拖框移動 | 6.2、6.3 |
| 2.2 拖角調整大小 | 6.2 |
| 2.3 框留在範圍內 | 6.2 |
| 2.4 點紅框開那一則 | 6.3、6.4 |
| 3.1 播放中長按停在那一刻 | 6.3 |
| 3.2 圓點往右拖成時間段 | 6.4 |
| 3.3 整段時間框位置固定 | 6.2 |
| 3.4 時間軸紅線 | 6.4 |
| 3.5 重疊分兩排 | 6.2、6.4 |
| 3.6 點紅線開那一則 | 6.4 |
| 4.1 列表位置 | 6.4 |
| 4.2 照時間排、自己捲 | 6.4 |
| 4.3 點一則跳過去、亮起、展開 | 6.4 |
| 4.4 點紅框或紅線列表跟著展開 | 6.4 |
| 4.5 播到的那一則亮起 | 6.2、6.4 |
| 4.6 錄影不跳卡片 | 6.4 |
| 4.7 沒有標註不出現列表 | 6.4 |
| 4.8 手機寫標註先收列表 | 6.4 |
| 5.1 圖片點紅框跳卡片 | 6.4 |
| 5.2 圖片沒有列表 | 6.4 |
| 5.3 刪掉不再問 | 6.4 |
| 5.4 刪掉從框、時間軸、列表移除 | 6.4 |
| 6.1 寫到一半 `Esc` 與關閉不關 | 6.6、塊 4 |
| 6.2 手機回上一頁關掉不留紀錄 | 6.6（沿用既有 `useBackCloses`）、塊 4 |
| 6.3 手機輸入框在時間軸下面 | 6.4 |
| 6.4 加上或取消收起輸入框 | 6.4、塊 4 |
| 6.5 沒寫完算「標註還沒寫完」 | 6.1（沿用 #2198 的 `setWriting`）、第 10 節 |
| 7.1 電腦版縮圖在下方、列表在右邊 | 6.6 |
| 7.2 手機沿用版面 | 6.6 |
| 7.3 三欄不變 | 6.6 |
| 8.1 驗證關卡能標 | 6.7 |
| 8.2 更新日誌不能標 | 6.7 |
| 8.3 其他狀態不能標 | 6.7 |
| 9.1 同一份清單、編號接續 | 6.1、第 10 節 |
| 9.2 位置、框的範圍、原圖尺寸、廠主的字 | 6.5 |
| 9.3 錄影的時間 | 6.5 |
| 9.4 附一張標示圖 | 6.5 |
| 9.5 時間段兩張 | 6.5 |
| 9.6 `廠主說` 底下全是廠主的字 | 6.5（沿用 `escapeNote`）、第 4 節 |
| 9.7 格式照第三節 | 6.5 |
| 9.8 圖產不出來不送不留言不退回 | 6.5 |
| 9.9 只作用在一筆任務 | 6.5 |

塊都對得到驗收條件：塊 1（6.1、6.2、6.5 的文字）、塊 2（6.5 server）、塊 3（6.5 標示圖）、塊 4（6.3、6.4 圖片、6.6）、塊 5（6.4 錄影）、塊 6（6.7、6.5 送出）。
