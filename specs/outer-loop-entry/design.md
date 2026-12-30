# 設計文件 — outer-loop-entry

## 1. Overview

導覽的「外迴圈」改成先進外迴圈紀錄頁。頁首多一個圓形 icon，表示最近一次外迴圈的狀況。

icon 要的狀況由 server 算好，跟著每一頁本來就在打的 `/api/notify-watch`（每 10 秒一次）一起回來。瀏覽器不多一條定時讀取。

## 2. Goals / Non-Goals

**Goals**

- 「外迴圈」的入口、三頁的路徑、亮哪一格照原稿 `docs/design/outer-loop-entry/`
- 電腦版與手機版每一頁的頁首，都有同一套規則的 icon
- 狀況變了，icon 在下一次重讀跟上
- 瀏覽器的定時請求不增加

**Non-Goals**

- 外迴圈頁六站的內容、待決定的外迴圈卡片、鈴鐺通知：照舊
- 紀錄頁的列與篩選：照舊
- 頁首固定在最上面：那是 #3465
- 外迴圈的狀態檔格式與派工：不改

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 | 等誰 |
|---|---|---|---|
| A 外迴圈狀況 | 從狀態檔與開著的任務算出 icon 要的那幾個字，放進通知那一支的回應 | Full Block | 無 |
| B 頁首 icon | 讀到狀況，在兩種外殼的頁首畫出 icon | Full Block | A |
| C 入口與路徑 | 導覽、更多、路徑、亮哪一格、「看最近一次外迴圈」 | Summary Only | B |

C 等 B：「看最近一次外迴圈」顯不顯示，用的是 B 讀到的狀況。

## 4. Architecture

```mermaid
flowchart LR
  F[F] --> S[S]
  G[G] --> S
  S --> N[N]
  N --> H[H]
  H --> I[I]
  H --> L[L]
```

| 代號 | 是什麼 |
|---|---|
| F | 派工寫的外迴圈狀態檔 `.factory/outer/<任務編號>.json` |
| G | GitHub 上開著的任務清單 |
| S | server 算狀況：`buildOuterView`（既有）接 `outerStatus`（新增） |
| N | `GET /api/notify-watch` 的 `outer` 欄位 |
| H | 前端的狀況暫存 `useOuterStatus` |
| I | 兩種外殼頁首的 icon |
| L | 紀錄頁的「看最近一次外迴圈」 |

**為什麼跟著 `/api/notify-watch`：**

| 選項 | 結果 |
|---|---|
| 跟著 `/api/notify-watch` | 選這個。每一頁都在打，分頁看不見也打，展示版不打 |
| 頁首定時讀 `/api/outer-loop` | 不選。每個分頁每 10 秒多一個請求，回應又大 |
| 跟著 `/api/poll` | 不選。只有首頁、任務頁、用量頁在打 |
| 跟著 `/api/dispatch-halt` | 不選。它只讀本機檔案，不讀任務清單 |

## 5. File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `src/shared/outer-loop.ts` | A | 新增型別 `OuterStatus` 與純函式 `outerStatus` |
| `src/shared/notify-watch.ts` | A | 回應加選填欄位 `outer`；新增只問狀況時的回應型別 |
| `src/server/outer/status.ts` | A | 新增。共用的清單讀取與狀況計算 |
| `src/server/routes/outer.ts` | A | 「讀狀態檔加組畫面資料」改用 `status.ts` 的同一支 |
| `src/server/routes/notify-watch.ts` | A | 回應帶 `outer`；認 `?only=outer` |
| `src/server/routes/notify-watch.test.ts` | A | 改一條既有的斷言，見第 9 節 |
| `src/server/app.ts` | A | `createStartedOuter` 提前建，傳給通知那一支與外迴圈路由 |
| `docs/tech-spec.md` | A | 「工廠外迴圈」那一節加一列 |
| `src/web/outer/OuterStatusContext.tsx` | B | 新增。`useOuterStatus` 與 context |
| `src/web/outer/OuterBadge.tsx` | B | 新增。icon |
| `src/web/outer/OuterBadge.module.css` | B | 新增。顏色、角標、跑動、減少動態 |
| `src/web/icons/InfinityMark.tsx` | B | 新增。∞ 圖案。手寫 SVG 只能放在 `icons/` |
| `src/web/notify/useGateWatch.ts` | B | 每次讀取把 `outer` 或「讀不到」交出去 |
| `src/web/App.tsx` | B | 建 `useOuterStatus`，包 context，接到 `useGateWatch` |
| `src/web/nav/TopBar.tsx` | B | 更新時間與鈴鐺之間放 icon |
| `src/web/mobile/MobileShell.tsx` | B、C | B：同上。C：`tabOf` 改兩條路由 |
| `src/web/outer/useOuterStart.ts` | B | 送出成功後叫 `refresh` |
| `src/web/outer/useOuterSend.ts` | B | 同上 |
| `.factory/contract.json` | B | `allowance` 加跑動中的 icon；`allowance_why` 一起改 |
| `src/web/nav/NavBar.tsx` | C | 「外迴圈」指到 `#/outer-loop-log` |
| `src/web/nav/navModel.ts` | C | 三頁的路徑 |
| `src/web/mobile/MobileMore.tsx` | C | 「外迴圈」指到 `#/m/outer-loop-log` |
| `src/web/factorylog/FactoryLogPage.tsx` | C | 手機路徑；加「看最近一次外迴圈」 |
| `src/web/factorylog/FactoryLogPage.module.css` | C | 那一行的排版 |
| `src/web/outer/OuterLoopPage.tsx` | C | 手機路徑 |
| `src/web/scaffold/ScaffoldDiffPage.tsx` | C | 手機路徑 |

測試放在被測檔旁邊。

## 6. Components & Interfaces

### A 外迴圈狀況（Full Block）

型別，放 `src/shared/outer-loop.ts`：

```ts
export type OuterTone = "queue" | "station" | "wait" | "error";
export interface OuterBadge {
  tone: OuterTone;
  mark: string | null; // 角標：數字、"!" 或沒有
  text: string; // 說明字，含「外迴圈：」開頭
}
export type OuterStatus =
  | { ok: true; ran: boolean; badge: OuterBadge | null }
  | { ok: false };

export function outerStatus(view: OuterView): OuterStatus;
```

`ran` 是 `view.phase !== "never"`。

`badge` 照下表。說明字照 requirements 的 Requirement 4 那張表。

| `view.phase` | 條件 | `tone` | `mark` | 說明字那一列 |
|---|---|---|---|---|
| `never`、`done`、`nothing`、`closed` | 無 | `badge` 是 `null` | 無 | 無 |
| `waiting` | 無 | `queue` | 無 | 等派工 |
| `finding` | 無 | `station` | 無 | 找問題、查原因、分層級 |
| `deciding` | `count > 0` | `wait` | `count` | 等你決定 |
| `deciding` | `count` 是 0 | `station` | 無 | 建議都決定完、改、比對、合併 |
| `applying`、`merging` | 無 | `station` | 無 | 同上 |
| `different`、`blocked` | 選完了 | `station` | 無 | 選擇送完 |
| `different` | 沒選完 | `wait` | `!` | 改的跟建議不一樣 |
| `blocked` | 沒選完 | `wait` | `!` | 工人停下來 |
| `failed` | 無 | `error` | `!` | 失敗 |

- 「選完了」是：`view.choice !== null`；或 `phase` 是 `different`、`view.different` 不是空的、而且每一個編號在 `view.picks` 都有值。跟既有 `outerWaiting` 的判法一樣。
- 失敗的站名用 `view.station ?? "—"`，不用 `view.stopped_at`。`station` 已經對過六站的名單，狀態檔裡的其他字進不了回應。
- 重寫中而其他建議都決定了，`count` 是 0，說明字跟外迴圈頁的標題一樣。

`src/server/outer/status.ts`：

```ts
export const OPEN_REUSE_MS = 1_000; // 只用來併同一刻的讀取

export function createOuterStatus(deps: {
  reader: ReadSource;
  started: StartedOuter | undefined;
  dir: string | undefined; // 狀態檔目錄
  now: () => string;
}): {
  // listOpenTasks 共用的那一份讀取來源。其他方法原樣。
  shared: ReadSource;
  // 不丟例外。任何一步讀不到回 { ok: false }。
  status(reader?: ReadSource): Promise<OuterStatus>;
};

// 狀態檔加 buildOuterView。/api/outer-loop 與 status 共用。
export function outerViewOf(open: readonly OuterTaskRef[], dir: string | undefined): OuterLoopResponse;
```

`shared.listOpenTasks()`：

| 情況 | 回什麼 |
|---|---|
| 有一次讀取正在進行 | 併進那一次 |
| 上一次成功的讀取不到 1 秒 | 那一份的複本 |
| 其他 | 讀一次 |
| 讀失敗 | 丟出去，不記住 |

`status()`：讀開著的清單，挑帶 `fac-outer` 的，加上 `started.missing()`，交給 `outerViewOf`，再交給 `outerStatus`。`outerViewOf` 回 `ok: false` 就回 `{ ok: false }`，原因不送到前端。

`GET /api/notify-watch`：

| 請求 | 回應 |
|---|---|
| 一般 | `NotifyWatchResponse` 加選填的 `outer`。`tasks` 照舊走暫存；`outer` 每一次重算，不進暫存 |
| `?only=outer` | 新型別 `OuterOnlyResponse`：`{ now, outer }`。不讀任務暫存，不影響通知 |
| 任務讀取失敗 | 照舊 502 |
| 沒有讀取來源 | 照舊 404 |

- 背景重讀任務改用 `shared`，而且跟 `status()` 同時發。兩邊併成同一次 `listOpenTasks`。
- `status()` 不沿用任務暫存裡的清單。那一份最舊 8 秒，icon 會超過 10 秒才跟上（驗收條件 3.13）。
- `/api/poll` 照舊用原本的來源，不併。
- 預覽的模擬來源（`seed-poll-script`）照舊不碰暫存：`status(simulated)` 直接讀它。
- 原有的 GET 限制、查詢字串長度、`Cache-Control: no-store` 照舊。

### B 頁首 icon（Full Block）

`useOuterStatus`：

```ts
export function useOuterStatus(info: Console | null): {
  status: OuterStatus | null; // null 是還沒讀到
  // 讀取開始時呼叫，回傳的函式在讀完時呼叫。比它晚開始的讀取已經套用，就丟掉。
  take(): (status: OuterStatus) => void;
  refresh(): void; // 馬上讀一次 ?only=outer
};
```

| 什麼時候 | 做什麼 |
|---|---|
| `info` 到手 | 讀一次 `?only=outer`。icon 不用等第一個 10 秒 |
| 通知那一支每 10 秒讀完 | 套用它的 `outer` |
| 外迴圈的啟動或決定送出成功 | `refresh()` |
| 任一支讀取的 HTTP 錯誤、連不上、讀不懂 | 套用 `{ ok: false }` |
| 回應沒有 `outer` 欄位 | 不動 |
| 展示版 | 不讀，永遠是 `null` |

context 的預設值是 `status: null`、`refresh` 什麼都不做。沒包的測試照舊。

`OuterBadge({ mobile })`：

| 狀況 | 畫什麼 |
|---|---|
| `status` 是 `null`，或 `badge` 是 `null` | 什麼都不畫，外層的空格子也不畫 |
| `status.ok` 是 `false` | `error`、`!`、「讀不到外迴圈的狀態」 |
| 其他 | 照 `badge` |

- 它是一個連結，`href` 用既有的 `outerHref(mobile)`。`aria-label` 是說明字。
- 電腦版包一層 Mantine `Tooltip`，滑鼠停上去與鍵盤選到才出現。手機版不包。
- 樣式在 `.module.css`：圓直徑 36px；手機可按範圍 44px。顏色只用 `--chip-{queue,station,wait,error}-{bg,line,fg}`。角標在右上角。
- 連結帶 `data-outer-badge` 與 `data-tone`。測試與驗證站用它找。
- `InfinityMark({ running })` 照 `mock.html` 的路徑。`running` 時畫淡色的底線加一段沿路徑跑的線。
- `prefers-reduced-motion: reduce`：不跑動，畫完整的 ∞。
- `.factory/contract.json` 的 `allowance` 加一條選擇器 `[data-outer-badge][data-tone="station"]`。

頁首的位置：電腦版在 `LiveAgeCell` 與鈴鐺之間；手機版同樣。手機寬 390 放不下時，由 repo 名截斷（既有的 `.m-repo`），不左右捲動。

導覽不左右移動：寬 1100 以上，頂端是 `1fr auto 1fr`，導覽置中，右邊多一個 icon 不改它的位置。寬 1100 以下是靠左排，導覽在右邊那一組前面，也不受影響。右邊那一組在 1100 到 1200 之間可能放不下一行，就把那一段寬度的間距收窄。

### C 入口與路徑（Summary Only）

| 地方 | 改成 |
|---|---|
| 電腦主導覽「外迴圈」 | `#/outer-loop-log` |
| 手機「更多」的「外迴圈」 | `#/m/outer-loop-log` |
| 電腦紀錄頁路徑 | 沒有 |
| 電腦外迴圈頁路徑 | 產線 / 外迴圈紀錄 / 最近一次 |
| 電腦「與腳手架差異」路徑 | 產線 / 外迴圈紀錄 / 與腳手架差異 |
| 手機三頁路徑 | 紀錄頁是「產線 / 外迴圈紀錄」；另外兩頁同電腦版 |
| 手機底部分頁列 | `m-factory-log` 與 `m-scaffold-diff` 從「更新日誌」改成「更多」 |

「看最近一次外迴圈 ›」放在紀錄頁標題下的說明下面、腳手架入口前面。`status` 是 `null` 不畫；`ok: false` 照畫；`ok: true` 看 `ran`。

啟動外迴圈送出後打開外迴圈頁，照舊不改。

## 7. Data Models

不新增儲存。只有 A 的 `OuterStatus`，每一次請求重算。

畫面上的每一個欄位從哪裡來：

| 畫面欄位 | 來源 |
|---|---|
| icon 的顏色 | `OuterStatus.badge.tone`（新增） |
| 角標 | `OuterStatus.badge.mark`（新增） |
| 說明字 | `OuterStatus.badge.text`（新增） |
| 要不要畫 icon | `useOuterStatus().status`（新增） |
| 要不要畫「看最近一次外迴圈」 | `OuterStatus.ran`（新增） |
| icon 與那一行的連結 | 既有的 `outerHref` |
| 路徑的字 | 寫死的 `Crumb` |

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as W
  participant N as N
  participant D as D
  W->>N: 1
  N->>D: 2
  D-->>N: 3
  N-->>W: 4
  W->>N: 5
  N-->>W: 6
```

| 代號 | 是什麼 |
|---|---|
| W | 瀏覽器 |
| N | 通知那一支 |
| D | 狀態檔與 GitHub |
| 1 | 開頁讀一次 `?only=outer` |
| 2、3 | 讀開著的任務清單與狀態檔 |
| 4 | 回 `outer`，icon 畫出來 |
| 5、6 | 之後每 10 秒一次，跟通知的任務一起 |

**多久一次，一次多貴：**

| 項目 | 次數 | 一次做什麼 |
|---|---|---|
| 瀏覽器的定時請求 | 不增加 | 回應多一個小欄位 |
| 瀏覽器的一次性請求 | 開頁 1 次；啟動或決定送出成功各 1 次 | `?only=outer` |
| server 讀狀態檔 | 每個分頁每 10 秒 1 次 | 列目錄，每一份看有沒有變，沒變不重讀。一次外迴圈一份 |
| GitHub，只開一個分頁、不在首頁 | 不增加 | 併進通知本來就在讀的那一次清單 |
| GitHub，首頁，或多個分頁錯開 | 每個分頁每 10 秒最多多 1 次 | 帶 ETag 的清單讀取。清單沒變回 304，不花額度；變了才算 1 次 |
| GitHub，開頁與送出 | 各最多多 1 次 | 同上一列的清單讀取 |
| GitHub，剛啟動那幾秒 | 清單裡還沒有新任務時，每次多 1 次 | 照編號問那一筆。既有的做法 |

多出來的讀取換的是「10 秒內跟上」。沿用任務暫存就不用多讀，但首頁與多分頁最慢要約 18 秒。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 每一種 `phase` 的 icon | `outerStatus` 的表格測試，含選完、重寫中、失敗站名認不得 |
| 狀態檔改了，下一次回應就變 | 通知路由測試 |
| 讀不到 | 清單丟例外、狀態檔壞掉，各回 `{ ok: false }` |
| 到期自動跑的那一次 | 任務與狀態檔的形狀相同，不另分支；`waiting` 那一條測到 |
| 啟動送出後清單還沒有新任務 | `started.missing` 那一條回灰色 |
| 請求預算，server，同時打 | 60 秒、3 個分頁每 10 秒同時各打一次：`listOpenTasks` 仍然不超過 8 次。既有那一條照舊 |
| 請求預算，server，錯開打 | 同上但 3 個分頁錯開：`listOpenTasks` 不超過 19 次 |
| 要改的既有斷言 | 「`/api/poll` 讀完，10 秒內打 `/api/notify-watch` 沒有新增讀取」改成：只有 `listOpenTasks` 可以多 1 次，PR、時間線、規格照舊 0 次 |
| 請求預算，瀏覽器 | 首頁以外的頁 60 秒：`/api/notify-watch` 不超過 7 次，`/api/outer-loop` 0 次 |
| icon 畫與不畫、說明字、連結 | 元件測試：電腦、手機、展示版 |
| 晚回來的舊回應不蓋新的 | `take` 的測試 |
| 路徑與亮哪一格 | `navModel`、`tabOf`、兩個入口的測試 |
| 跑動、亮暗、寬 390、導覽不移動 | 驗證站在預覽看 |

預覽用既有情境「外迴圈頁：各種狀態」（`?seed-outer=<種類>`）。頁首的 icon 每一頁都吃同一個參數，不用新增情境。

| icon | 用哪一種 |
|---|---|
| 灰 | `waiting` |
| 藍 | `running` |
| 紫加數字 | `decide` |
| 紫加 `!` | `different`、`blocked` |
| 紅，失敗 | `failed` |
| 紅，讀不到 | `unreadable` |
| 不顯示 | 不帶參數、`done`、`nothing`、`closed` |

「選完送出變藍」與「頁面不動就跟著變」預覽造不出來：`seed-action=ok` 不貼標籤，狀態檔也不會自己變。用測試驗。

## 10. Integration & Migration Notes

依序合併 A、B、C。每一筆合併後 CI 都是綠的。

- A 合併後畫面沒有變。
- B 合併後頁首有 icon，入口還是舊的。
- C 合併後入口反過來。

沒有資料要搬。舊分頁遇到新 server 只是多一個不認得的欄位。

## 11. Open Questions / Risks

| 風險 | 怎麼看 |
|---|---|
| 首頁與多分頁多讀清單 | 見第 8 節。清單沒變不花額度 |
| 改到通知那一支的一條既有斷言 | 見第 9 節。任務與 PR 的暫存照舊，只多清單這一項 |
| server 剛起、任務第一次就讀不到 | 通知那一支回 502，icon 顯示紅色「!」。這就是讀不到 |
| 右邊那一組在較窄的電腦寬度折成兩行 | 導覽不會左右移動，但頂端會變高。驗證站在寬 1100 與 1280 各看一次 |
| icon 比整頁晚一點出現 | 它不算進 `data-ready`。驗證站等 `[data-outer-badge]` 出現再拍 |
| 跑動的線讓兩次截圖不一樣 | 加進 `allowance` |
| #3465 把頁首固定住 | icon 在頁首裡面，跟著固定。誰後做誰檢查一次按得到 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3 | C |
| 1.4 | C |
| 1.5 | C |
| 1.6 | C（照舊，測試守著） |
| 2.1、2.2、2.3、2.4、2.5 | B |
| 3.1、3.2、3.3、3.4、3.5 | A 判斷，B 畫 |
| 3.6 | A 判斷，B 送出後重讀 |
| 3.7 | A |
| 3.8 | A（`started.missing`），B（`refresh`） |
| 3.9、3.10 | A |
| 3.11 | B |
| 3.12 | A、B |
| 3.13 | A（每次重算），B（套用） |
| 3.14 | B |
| 4.1、4.2、4.3、4.4 | B（說明字由 A 給） |
| 5.1、5.2、5.6 | C |
| 5.3 | A（`ran`），C |
| 5.4、5.5 | C |
| 6.1、6.2、6.3、6.4、6.5 | C |
| 7.1、7.2、7.3、7.4 | B |
| 7.5 | B |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加預覽的啟動指令與情境，這一份加 `allowance` 一條 | 不用等 |
| #3435 | 不是，只是改同一個檔案。它加任務的欄位與已完成頁，這一份加外迴圈狀況 | 不用等 |
