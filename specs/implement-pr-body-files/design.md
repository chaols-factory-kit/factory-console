# 設計文件 — implement-pr-body-files

## 1. Overview

任務頁實作站現在只畫 PR 的編號、狀態、CI、commit 碼，外加一個「上一輪為什麼被退回」大標。這一筆做三件事：

1. server 新增一條只讀的路由，點開實作站時才打，回每個 PR 的說明全文、改的檔案、最新一則「要求修改」的 review。
2. 實作站改畫：退回原因（有才畫）、PR 說明、可收合的檔案清單。拿掉大標。
3. 審查站：格是難撤銷 × 大範圍時，最上面放一句「這一筆要逐行讀 diff」，連到 GitHub。這一句不讀任何新資料。

畫面照廠主的設計稿（`docs/design/task-three-columns/`），不重畫。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 說明全文用跟任務內文同一個 Markdown 元件 | 三欄版面（#1746） |
| 檔案清單：檔名、增減行數、預設收合、連到 GitHub | 在控制台畫 diff 或任何檔案內容 |
| 退回原因只在真的被退回過才畫 | 改風險說明的內容與輪次顯示 |
| 點開實作站才讀，每個 PR 只讀一次 | 手機版任務頁 |
| 讀不到寫「讀不到」與原因的種類 | 把說明與檔案清單放進輪詢或快取 |

## 3. Boundary Commitments

| 塊 | 內容 | 可以獨立完成嗎 |
|---|---|---|
| P1 PR 細節的讀取 | 型別、reader 新方法、路由、seed、前端 `fetchPullDetail` 與 hook | 是。沒有人畫它，路由與測試就驗得到 |
| P2 實作站畫面 | 重寫 `Implement.tsx`：退回原因、說明、檔案清單，拿掉大標 | 等 P1 |
| P3 審查站提醒 | `Review.tsx` 最上面那一句，連到 GitHub 的 diff | 是。只用 `task.severity` 與 `task.pulls` |

## 4. Architecture

```mermaid
flowchart LR
  A[實作站點開] --> B[前端 hook]
  B --> C[GET 任務的 pull-detail]
  C --> D[reader 每個 PR 一次]
  D --> E[GitHub 唯讀 API]
  F[審查站] --> G[task.severity 與 task.pulls]
```

| 部分 | 說明 |
|---|---|
| 前端 hook | 實作站掛上時才打一次。結果存在呼叫端給的 ref，元件重掛不重讀（跟 `useQueueTrail` 同一個做法） |
| 路由 | 跟 `/api/tasks/:number/queue` 同一種：只有 GET、`Cache-Control: no-store`、不送 GitHub 事件、不進輪詢 |
| reader | 用 server 端既有的唯讀憑證。憑證不到前端 |
| 審查站提醒 | 純畫面。連結用 repo 與 PR 編號組出來，不打 GitHub |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/shared/pull-detail.ts` | 新。`PullDetail`、`PullFile`、`PullDetailResult` 型別，與 `pullFileAnchor` | P1 |
| `src/server/source/types.ts` | 改。reader 介面加 `getPullDetail(pull)` | P1 |
| `src/server/source/github.ts` | 改。實作 `getPullDetail` | P1 |
| `src/server/source/cached.ts` | 改。直通，不進快取 | P1 |
| `src/server/source/seed.ts` | 改。固定資料版本 | P1 |
| `src/server/routes/read.ts` | 改。加 `GET /api/tasks/:number/pull-detail` | P1 |
| `src/web/api.ts` | 改。加 `fetchPullDetail` | P1 |
| `src/web/task/stations/usePullDetail.ts` | 新。hook，同 `useQueueTrail` 形狀 | P1 |
| `seed/` 底下 PR 細節的固定資料 | 新或改。見第 7 節 | P1 |
| `.factory/contract.json` | 改。`preview.scenarios` 加一條 | P1 |
| `src/web/task/stations/Implement.tsx` | 改 | P2 |
| `src/web/task/TaskPage.tsx` | 改。把 hook 的 cache ref 傳給 `Implement`；`Review` 加傳 `repo` | P2、P3 |
| `src/web/task/stations/Review.tsx` | 改 | P3 |
| `src/web/styles.css` | 改。檔案清單與退回區塊的樣式 | P2 |
| 上面每個 `.ts`、`.tsx` 的 `.test` | 新或改 | 各塊 |

## 6. Components & Interfaces

### P1 PR 細節的讀取 — Full Block

型別（`src/shared/pull-detail.ts`）：

| 型別 | 欄位 |
|---|---|
| `PullFile` | `path: string`、`additions: number`、`deletions: number`、`anchor: string` |
| `ChangeRequest` | `body: string`（可以是空字串）、`at: string` |
| `PullDetail` | `number`、`status: "ok"`、`body: string`、`files: PullFile[]`、`change_request: ChangeRequest \| null` |
| `PullDetailError` | `number`、`status: "unreadable"`、`kind`、`reason: string` |
| `kind` | `"auth" \| "not_found" \| "rate_limit" \| "network" \| "other"`。畫面只寫它的白話，`reason` 是 server 已有的 `errText` |
| 路由回傳 | `{ pulls: (PullDetail \| PullDetailError)[] }`，編號新到舊 |

`anchor`：GitHub 檔案頁每個檔案的錨點是路徑的 SHA-256 十六進位。server 用 node 的 `crypto` 算好給，前端不重算。連結是 `https://github.com/<repo>/pull/<n>/files#diff-<anchor>`。

reader `getPullDetail(pull)` 做三件事，都是唯讀：

| 讀什麼 | 取什麼 |
|---|---|
| 一個 PR | `body`，null 當空字串 |
| 檔案清單，分頁讀完 | 每個檔案的 `filename`、`additions`、`deletions` |
| review 清單（`github.ts` 已有分頁讀 reviews 的做法） | 狀態是「要求修改」的最新一則（依送出時間）的 `body` 與時間 |

邊界條件：

| 情況 | 行為 |
|---|---|
| 三讀有一個失敗 | 整個 PR 回 `unreadable`，不回一半。畫面不會把缺的那一半當成「沒有」 |
| 說明是 null 或空白 | 回空字串，畫面寫「沒有說明」 |
| 沒有改檔案 | `files` 是空陣列 |
| 任務沒有 PR | 路由回 `{ pulls: [] }` |
| 任務編號不合法 | 400。找不到任務 404。reader 不在 404（同 `/queue`） |
| 一個 PR 的 review 內文 | 只回最新一則要求修改的；其他不回 |

路由配對 PR 沿用 `matchPulls(number, pulls)`，所有配得上的 PR 都讀（不像 `/queue` 只挑一個），各自獨立：一個讀不到不拖累另一個。

前端：

| 項目 | 說明 |
|---|---|
| `fetchPullDetail(number)` | 同 `fetchQueueTrail`：回應形狀不對就丟錯，hook 把錯變成每個 PR 的讀不到 |
| `usePullDetail(number, cache)` | 掛上時讀一次，換任務才重讀，卸載後晚到的回應丟掉。`cache` ref 由 `TaskPage` 擁有，所以實作站切走再切回來不重讀 |

### P2 實作站畫面 — Full Block

`Implement` 多收 `detail`（hook 的狀態）。從上到下：

| 順序 | 區塊 | 欄位從哪來 |
|---|---|---|
| 1 | 退回原因，**有才畫**，沒有就整塊不存在 | `PullDetail.change_request`（P1 新增）；多個 PR 取編號最新而有退回的那一個。`body` 空字串寫「被退回過，沒有寫原因」 |
| 2 | 每個 PR 一張卡，編號新到舊 | `task.pulls`（既有 `PullRequest`）排序後。卡的上半是既有的編號、狀態、CI、head commit，欄位不變 |
| 3 | 卡裡的說明全文 | `PullDetail.body`（P1 新增），用既有的 `Text` 元件（任務內文用的那個，`pull` 屬性帶 PR 編號） |
| 4 | 卡裡的檔案清單，`<details>` 預設收合 | `PullDetail.files`（P1 新增）。標題「改了 N 個檔案」；每行檔名連到 GitHub、`+增加`、`-減少` |

說明與檔案清單的各種狀態：

| 狀態 | 畫面 |
|---|---|
| 讀取中 | 該卡的說明與清單位置寫「讀取中」 |
| 該 PR `unreadable` | 寫「讀不到」加 `kind` 的白話與 `reason`；不畫空白、不畫「沒有說明」或「沒有改檔案」 |
| `body` 空 | 「沒有說明」 |
| `files` 空 | 「沒有改檔案」，不畫 `<details>` |
| 任務沒有 PR | 只寫「還沒有 PR」，不畫其他，**也不呼叫 hook 的結果**（路由回空） |

拿掉：`earlierRounds`、`sameCommit`、`Rounds` 在這一檔的使用、`implement-returned` 區塊與大標。`Rounds` 元件與 `roundsOf` 其他地方還在用，不動。

Markdown 的連結與圖片走 `Text` 既有的處理（已有它自己的白名單），P2 不新增 HTML 注入的路。

### P3 審查站提醒 — Summary Only

`Review` 多收 `repo`。`task.severity.level === "major"`（難撤銷 × 大範圍，見 `SEVERITY`）時，最上面畫一句「這一筆要逐行讀 diff」。有 PR 就把它做成連到編號最新那個 PR 的 `/files`（新分頁、`rel="noreferrer noopener"`）；沒有 PR 只畫字。其他格或還沒有格（`level: null`，含矛盾）不畫。要決定的那一輪的 `Ask` 照舊排在它前面或後面都可以，只要這句在風險說明之上。

## 7. Data Models

沒有新的儲存。`PullDetail` 只存在於一次回應與前端的 ref。

固定資料（`seed/`）要造：說明很長、有表格與程式碼區塊的 PR；說明空的；沒有改檔案的；檔案很多（100 個以上）與路徑很長的；被要求修改而有內文的；被要求修改而沒內文的；一筆任務兩個 PR（驗新的在上）；一個 PR 讀不到。在 `contract.json` 的 `preview.scenarios` 登記：seed 模式，網址加 `?seed-fail=pull-detail`，讓路由對其中一個 PR 回 `unreadable`（`from`：`specs/implement-pr-body-files/`）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant W as 任務頁
  participant S as server
  participant G as GitHub
  U->>W: 點開實作站
  W->>S: GET pull-detail
  S->>G: 每個 PR 讀說明、檔案、review
  G-->>S: 資料
  S-->>W: 每個 PR 一筆
  W-->>U: 畫說明與收合的清單
  U->>W: 重新繪製、切走再切回來
  W-->>U: 用 ref 裡那一份，不再讀
```

**多久被叫一次 × 一次多貴**：

| 項目 | 多久一次 | 一次做多少事 |
|---|---|---|
| `pull-detail` 路由 | 廠主點開實作站一次；同一個任務同一次停留內切回來不再打；**不進輪詢、不隨畫面時鐘重打** | 每個 PR：1 次讀 PR、檔案清單每 100 檔 1 次（最多 30 次）、review 清單每 100 則 1 次。常見一個 PR 約 3 次，一筆任務一到兩個 PR |
| 審查站提醒 | 每次繪製 | 兩個欄位比對與一個字串組合，不讀任何東西 |

畫面時鐘（「現在」）與資料的時間分開：這一塊的 hook 只依任務編號重讀，不依時間。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `getPullDetail` 單元（假的 GitHub 回應） | 說明 null → 空字串；檔案跨頁；多則 review 取最新一則要求修改、沒有要求修改 → null、要求修改但內文空；三讀有一個丟錯 → `unreadable` 與 `kind` 分類；`anchor` 是路徑的 SHA-256 |
| 路由 | 不合法編號 400；找不到任務 404；兩個 PR 新的在上；一個失敗不拖累另一個；無 PR 回空陣列；回應含 `Cache-Control: no-store`；不送事件 |
| 實作站畫面（從 `seed/` 讀） | 每個狀態一條：說明與清單、空說明、沒改檔案、讀不到、讀取中、無 PR；檔名連結的 `href` 與 `target`；清單預設收合且標題有個數；有退回才有退回區塊、沒有就沒有、也沒有「沒有紀錄」；整頁不含「上一輪為什麼被退回」；畫面不含任何 diff 內容 |
| 審查站畫面 | `major` 有提醒且連到最新 PR；`normal`、`notice`、`important`、`null`、矛盾都沒有；`major` 無 PR 只有字沒有連結 |
| **請求預算** | 數 fetch 次數：不點開實作站，任務頁開著跑一段時間，`pull-detail` 打 0 次；點開後重新繪製、切走再切回來，每個任務只打 1 次。數 reader 呼叫：兩個 PR 的任務，`getPullDetail` 各 1 次。超過寫死的上限就紅。跑在 `commands.test` 裡 |
| 不寫日誌 | 路由處理一筆有內文的 PR 之後，檢查本機日誌輸出不含說明或檔名（Requirement 5 第 4 條） |

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| P1 → P2 | P2 要 P1 的型別與 hook。P1 單獨合併時，路由與 hook 在，沒有人呼叫，CI 綠、頁面不變 |
| P3 | 與 P1、P2 無關，可並行。它與 P2 都改 `TaskPage.tsx` 的不同行（P2 改 `Implement` 那一行，P3 改 `Review` 那一行），不用等 |
| 舊快取 | `PullDetail` 不進任何快取，沒有遷移 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案。它改 `.factory/contract.json` 的 `up_command` 與加一條 `4871` 的情境；這一筆只在 `preview.scenarios` 加一條 `?seed-fail=pull-detail` | 不用等 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 單一 PR 檔案極多 | 一次最多讀 30 頁（GitHub 檔案清單上限 3000）。超過上限的 PR，清單就是 GitHub 給的那 3000 個；畫面標題的個數以讀到的為準。不另外標註，因為這座工廠的 PR 不會到這個量 |
| 「被退回」的判法是照建議走的 | 見 requirements「沒有人答，照建議走」。猜錯了改 P1 的 review 判斷那一處，畫面不用動 |
| 控制台自己送的退回審查 | 假設它以「要求修改」的 review 落在 PR 上。P1 的測試用這個形狀；若實際不是，只改 P1 的判斷 |
| 憑證 | 讀 PR 檔案與 review 用 server 端既有唯讀憑證，與 `getQueueTrail` 同一條。沒有新增憑證，也沒有任何憑證進前端 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 說明全文、Markdown | P1（`body`）、P2（說明區塊） |
| R1.2 新的在上 | P1（路由排序）、P2（卡排序） |
| R1.3 說明空寫「沒有說明」 | P1（空字串）、P2（狀態表） |
| R1.4 沒有 PR 寫「還沒有 PR」 | P1（空陣列）、P2 |
| R2.1 每檔一行，檔名與增減 | P1（`files`）、P2（清單） |
| R2.2 預設收合、標題有個數 | P2 |
| R2.3 點檔名開 GitHub diff | P1（`anchor`）、P2（連結） |
| R2.4 不顯示檔案內容或 diff | P1（不讀 patch）、P2 |
| R2.5 沒改檔案 | P1、P2 |
| R3.1 不顯示大標 | P2 |
| R3.2 有被要求修改，最上面放最新一則 | P1（`change_request`）、P2（退回區塊） |
| R3.3 沒被要求修改，不畫 | P1（null）、P2 |
| R3.4 沒寫內文 | P1、P2 |
| R4.1 難撤銷 × 大範圍的提醒 | P3 |
| R4.2 連到最新 PR 的 diff | P3 |
| R4.3 其他格不畫 | P3 |
| R4.4 沒有 PR 不畫連結 | P3 |
| R5.1 沒點開不讀 | P1（hook 只在實作站掛上時打） |
| R5.2 每個 PR 只讀一次 | P1（cache ref、路由每 PR 一次） |
| R5.3 讀不到要說 | P1（`unreadable` 與 `kind`）、P2（狀態表） |
| R5.4 不寫日誌 | P1（路由不記內容） |

| 塊 | 對到的驗收條件 |
|---|---|
| P1 | R1.1–1.4、R2.1、R2.3–2.5、R3.2–3.4、R5.1–5.4 |
| P2 | R1.1–1.4、R2.1–2.5、R3.1–3.4、R5.3 |
| P3 | R4.1–4.4 |
