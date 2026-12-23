# 技術設計 — seed-one-file-each

## 1. Overview

把 `seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json` 拆成一筆一檔：`seed/issues/<編號>.json`、`seed/pulls/<編號>.json`、`seed/pull-details/<編號>.json`。新增一個共用模組負責讀（與測試寫暫存資料夾用的寫）。所有直接開舊檔的地方都改叫它。

分兩步，每一步合併後 CI 都綠：先讓所有讀者走共用模組（模組仍讀舊檔），再搬資料並把模組換成新位置。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一筆一檔，編號相同就是同一個檔名，Git 衝突 | 改資料內容（欄位、值） |
| 讀取只有一個地方知道位置 | 同時支援新舊兩種位置（沒有過渡期的雙讀） |
| 測試的編號清單從 `seed/` 讀 | 改其他 `seed/` 檔案（`merge-queue.json` 等） |
| 固定排序規則：照編號由小到大 | 改畫面的排序 |

## 3. Boundary Commitments

| Boundary | 內容 | 合併後 CI |
|---|---|---|
| 讀取函式與讀者 | 新增共用模組（讀、寫）。`seed.ts`、`seed-verify.mjs`、所有直接開舊檔的測試改用它。寫死的編號清單改從 `seed/` 讀。模組此時仍讀舊的三個大檔 | 綠：資料沒動 |
| 搬資料與文件 | 把三個大檔拆成一筆一檔、拿掉原檔，模組換成讀新位置。改 `docs/tech-spec.md` 與註解 | 綠：只有模組一處知道位置 |

第二塊等第一塊。

## 4. Architecture

```mermaid
flowchart LR
  A[seed.ts] --> M[seed-data 模組]
  B[seed-verify.mjs] --> M
  C[測試] --> M
  M --> D[seed/issues/N.json]
  M --> E[seed/pulls/N.json]
  M --> F[seed/pull-details/N.json]
```

| 項目 | 說明 |
|---|---|
| 位置 | `src/server/source/seed-data.ts`。`seed-verify.mjs` 已經直接 import `src/` 的 `.ts`，照同一個做法 |
| 限制 | 只用 Node 內建模組、只用可抹除的 TypeScript 語法，Node 才跑得動 |
| 順序 | 讀目錄、取 `<編號>.json`、照編號由小到大排。拆之前的陣列順序不是編號順序（例如 160 排在 186 之後）；第一塊先檢查有沒有任何畫面或測試靠舊順序，見第 11 節 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/source/seed-data.ts` | 新增 |
| `src/server/source/seed-data.test.ts` | 新增 |
| `src/server/source/seed.ts` | 改：`issues()`、`pulls()`、`getPullDetail` 用模組 |
| `scripts/seed-verify.mjs` | 改：`readJson("issues.json")` 等改用模組；訊息裡的位置跟著改 |
| `scripts/seed-verify.test.mjs` | 改：`edit(dir, "issues.json", …)` 改成經模組讀、改、寫 |
| `scripts/seed-timeline.mjs` | 改：一行註解 |
| `scripts/showcase/snapshot.test.mjs` | 改：直接開檔改用模組 |
| `src/server/routes.tasks.test.ts` | 改：編號清單從模組讀 |
| `src/server/routes/cached-at.test.ts` | 改 |
| `src/server/routes/specs-load.test.ts` | 改：暫存資料夾經模組寫 |
| `src/server/routes/specs-seed.test.ts` | 改 |
| `src/server/routes.actions.test.ts` | 改：註解 |
| `src/server/seed-usage.test.ts` | 改 |
| `src/server/poll/overlay.test.ts` | 改 |
| `src/server/poll/running-switch.test.ts` | 改 |
| `src/server/poll/scenarios.test.ts` | 改 |
| `src/server/source/seed-long-questions.test.ts` | 改 |
| `src/server/source/seed-owner-quote.test.ts` | 改 |
| `src/server/source/seed.gate-stop.test.ts` | 改 |
| `src/server/source/seed.test.ts` | 改 |
| `src/server/source/singleRead.test.ts` | 改 |
| `seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json` | 第二塊刪除 |
| `seed/issues/<編號>.json`、`seed/pulls/<編號>.json`、`seed/pull-details/<編號>.json` | 第二塊新增，內容照搬 |
| `docs/tech-spec.md` | 改：第 36 行與講到舊檔的地方 |

## 6. Components & Interfaces

### seed-data 模組（Full Block）

| 函式 | 做什麼 |
|---|---|
| `readSeedIssues(seedDir)` | 回 `SeedIssue[]`，照編號由小到大 |
| `readSeedPulls(seedDir)` | 回 `SeedPull[]`，照編號由小到大 |
| `readSeedPullDetail(seedDir, number)` | 回那一筆細節，沒有檔就回 `undefined` |
| `writeSeedIssues(seedDir, issues)`、`writeSeedPulls(seedDir, pulls)` | 給測試用：把陣列寫成目前的位置。第一塊寫成舊檔，第二塊寫成一筆一檔 |

| 邊界條件 | 行為 |
|---|---|
| 檔缺少或不是合法 JSON | 丟錯，訊息帶出是哪一個檔 |
| 檔名不是 `<數字>.json` | 不讀（編號以檔內 `number` 為準，檔名與它不一致就丟錯，指出檔名） |
| 目錄不存在 | 第二塊之後視為沒有任何一筆，回空陣列（測試的暫存資料夾可以沒有 PR） |
| 每次呼叫 | 重讀，與 `seed.ts` 現行「每一次呼叫重讀」一致 |

型別 `SeedIssue`、`SeedPull`、`SeedPullDetailEntry` 現在定義在 `seed.ts`。型別搬到模組，`seed.ts` 改從模組 import 並照舊 export，其他檔案的 import 不變。

### seed.ts（Summary Only）
`issues()`、`pulls()` 與 `getPullDetail` 改叫模組。其餘不動。

### seed-verify.mjs 與測試（Summary Only）
把 `readJson("issues.json").issues`、`readJson("pulls.json").pulls`、`read(join(seed, "pulls.json"))` 換成模組。`edit(dir, "issues.json", mutate)` 這個輔助函式改成：讀、套 `mutate`、經 `writeSeedIssues` 寫回。其餘測試邏輯不動。

## 7. Data Models

| 位置 | 檔案內容 |
|---|---|
| `seed/issues/<編號>.json` | 一筆 `SeedIssue` 物件（原陣列的一個元素），縮排與欄位順序照原樣 |
| `seed/pulls/<編號>.json` | 一筆 `SeedPull` 物件 |
| `seed/pull-details/<編號>.json` | 一筆 `SeedPullDetailEntry`（原 `details["<編號>"]` 的值），不帶外層 |

## 8. System Flows

預覽每次叫 `issues()`，現在是讀一個大檔，之後是列目錄再讀 N 個小檔。

| | 數字 |
|---|---|
| 多久被叫一次 | 現況：每個任務相關的請求都叫，預覽輪詢約每幾秒一次（照現行 `seed.ts`，沒有快取） |
| 一次做多少事 | 現況：讀一個約 900 行的檔。之後：讀約 290 個小檔 |

290 個小檔乘上每次請求重讀，成本比一個大檔高。第一塊先量，結果寫進 PR；模組內可以依目錄的修改時間快取，但先量了再決定，不先做。這一項列進第 11 節。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 模組讀、排序、壞檔訊息、檔名與 `number` 不一致 | `seed-data.test.ts` |
| 拆完內容不變 | 第二塊在搬之前用模組讀出舊資料，搬完用模組讀出新資料，逐筆比對相等（一次性，寫在 PR 內文，不留在測試裡） |
| 順序 | 第一塊把「畫面或測試靠舊順序」查清楚（見第 11 節） |
| 預覽情境錄出來一致 | 驗證站用現有 `preview.scenarios` 錄幾個，跟拆之前比對 |
| 請求預算 | 在 `seed.test.ts` 加一條：叫 `listTasks()` 一次，讀檔次數不超過寫死的上限（上限依第一塊量到的值定）。跑在 `commands.test` 裡 |
| 編號清單不寫死 | 在 `seed/issues/` 新增一個任務，既有測試不用改（第二塊用一次性手動檢查，寫進 PR） |

## 10. Integration & Migration Notes

先合第一塊、再合第二塊。第二塊的 diff 大多是搬動。合併時，還開著而又改了舊大檔的 PR 會衝突一次；#2468 已關，目前沒有已知的這種 PR，合併前第二塊的實作站要查一次。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 舊陣列順序不是編號順序。畫面或測試可能靠它 | 第一塊：先查 `seed.ts` 的呼叫者與畫面有沒有自己排序。有靠舊順序的測試，改成不靠順序比；畫面靠順序的，**停下來回報**，由廠主決定，不替他選 |
| 重讀 290 個小檔的成本 | 第一塊量；超過預算再加快取。見第 8 節 |
| 並行任務在第一塊與第二塊之間又加了舊大檔的新資料 | 第二塊搬之前重新讀一次，用當時的內容搬 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3 | seed-data 模組；第二塊的搬資料 |
| 1.4、1.5 | 第二塊（一筆一檔、檔名是編號） |
| 2.1、2.2 | seed-data 模組的排序；第 11 節的查驗 |
| 2.3 | 第 9 節預覽情境比對 |
| 2.4 | 第 9 節逐筆比對 |
| 3.1、3.2、3.3 | seed.ts、seed-verify.mjs、測試改用模組 |
| 3.4 | seed-data 模組的邊界條件 |
| 4.1、4.2 | 測試改從模組讀 |
| 5.1 | `docs/tech-spec.md` |
| 5.2、5.3 | 兩塊各自的 CI；`seed:verify` |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2602 review-clean-at-gate | 不是。它在 `seed/issues.json` 補四筆任務（編號 9 開頭），這一份是把那個檔拆掉 | 第一塊不用等。**第二塊（搬資料）要等 #2602**：搬了之後它還沒合併的那一塊就找不到舊檔可改。第二塊開子任務時 `--blocked-by` #2602 任務本身，搬之前重讀一次，把它加的四筆一起搬 |
