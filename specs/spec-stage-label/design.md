# 技術設計 — spec-stage-label

## 1. Overview

產線圖「規格」框的任務卡多一個標籤，寫現在在需求、設計、拆任務哪一道。做法是三件事：

- 伺服器在判任務所在框的那一步（`derivePlace`），順便從同一份 `spec.json` 算出現在在哪一道，放進 `Place` 的新欄位。
- 卡片在第三行畫它，位置與「來源：某站」同一格。
- 規格工人在跑的時候，規格檔清單的快取從 5 分鐘縮到 10 秒，標籤才跟得上。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 「規格」框的卡有標籤，三選一 | 其他框、規格關卡的標籤 |
| 判斷只讀 `spec.json` | 讀 `requirements.md` 等內容 |
| 規格工人在跑時縮短規格檔清單的快取 | 改任務清單、PR、關係的快取 |
| 區塊說明多一句 | 圖下面的清單、手機版、決定頁、任務頁（見 requirements 範圍不包含） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 判斷與資料 | `Place` 多 `spec_stage`；`derivePlace` 算它；初始資料補任務 |
| 2 | 卡片 | `MapCard` 畫第三行與 `aria-label`；樣式；區塊說明 |
| 3 | 快取 | 規格工人在跑時縮短規格檔清單快取 |

三塊互不依賴程式碼：2 讀 1 新增的欄位型別，所以 2 在 1 之後。3 獨立，可與 1 並行。初始資料（Requirement 6）放在 1，因為 2 的畫面要錄得到東西，初始資料要排在畫面之前。

## 4. Architecture

```mermaid
flowchart LR
  A[spec.json] --> B[derivePlace]
  B --> C[Place.spec_stage]
  C --> D[MapCard 第三行]
  E[dispatch-running.json] --> F[cached.ts 規格檔清單 TTL]
  F --> A
```

| 節點 | 說明 |
|---|---|
| spec.json | 現有 `specFor` 讀到的那一份，不另讀 |
| derivePlace | `src/server/line/place.ts`，現有判框的地方 |
| Place.spec_stage | 新欄位，只有「規格」框且不在等子任務時有值 |
| MapCard | 現有卡片元件 |
| dispatch-running.json | 派工記的執行紀錄，`readRuns` 現有讀法 |
| cached.ts | 規格檔清單的快取層 |

## 5. File Structure Plan

| 檔案 | 改什麼 | 屬於 |
|---|---|---|
| `src/shared/model.ts` | `Place` 加 `spec_stage?` | 1 |
| `src/server/line/place.ts` | 新增判斷函式，`derivePlace` 回傳帶上它 | 1 |
| `seed/issues.json` | 加「規格」框的幾筆任務 | 1 |
| `seed/specs/<新名稱>/spec.json` | 配合上面幾筆，各一份 | 1 |
| `src/web/map/MapCard.tsx` | 第三行、`aria-label` | 2 |
| `src/web/styles.css` | `.mc-stage` 樣式 | 2 |
| `CONTEXT.md` | 「產線圖」那一節多一條，是區塊說明的來源 | 2 |
| `src/server/source/cached.ts` | 規格檔清單 TTL 可變、剛跑完重讀一次 | 3 |
| `src/server/main.ts` | 把「有沒有規格工人在跑」傳給快取層 | 3 |

測試跟著各自的檔案：`place.test.ts`、`blocked.test.tsx` 旁的卡片測試、`cached` 的測試、`blockHelp.test.ts`、`scripts/seed-verify.mjs`（初始資料檢查）。

## 6. Components & Interfaces

### 6.1 判斷與資料（Full Block：碰判斷規則）

`Place` 新欄位：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `spec_stage` | `"需求" \| "設計" \| "拆任務" \| null`，選填 | 只有 `box` 是「規格」且 `phase` 不是 `implementing`／`done` 才有值，否則 `null`。舊的快取沒有這個欄位，讀的一側當 `null`（Requirement 3 第 3 條） |

判斷規則，輸入是 `specFor` 的結果與 `box`：

| 順序 | 條件 | 結果 |
|---|---|---|
| 1 | `box` 不是「規格」 | `null` |
| 2 | `spec.phase` 是 `implementing` 或 `done` | `null` |
| 3 | 找不到 `spec.json`（含壞掉的，`specFor` 已當成沒有） | 「需求」 |
| 4 | `approvals.requirements.generated` 不是 `true` | 「需求」 |
| 5 | `approvals.design.generated` 不是 `true` | 「設計」 |
| 6 | 其餘（三道都已產出，或只差 tasks） | 「拆任務」 |

邊界條件：

- `approvals` 缺或不是物件：第 4 條當作未產出，結果「需求」。
- 退回：廠主把某一道的 `generated` 改回 `false`，下一次重讀自然落回那一道，不用另外處理（Requirement 2 第 7 條）。
- 「規格」框裡 `generated` 為真的那幾道一定已核准，否則 `boxOf` 已把它放進「規格關卡」；所以這裡不看 `approved`。
- 只讀 `spec.json`，不呼叫 `specBlocks`（那個會讀 `tasks.md`）。

欄位從哪來（第 4.4 節的規定）：

| 卡片要的 | 從哪拿 |
|---|---|
| 標籤文字 | `task.place.spec_stage`，新增 |
| 這張卡是不是「規格」框 | `task.place.box`，現有 |
| `aria-label` 用的字 | 同上，卡片本地組字 |

`task.place` 現有的型別是 `Task["place"]`，`/api` 的快照本來就帶整個 `Place`，不用改路由。

初始資料：要補的任務，一筆一份 `spec.json`，`issue` 對到任務編號。

| 情況 | `spec.json` | 預期標籤 |
|---|---|---|
| 設計 | requirements 已核准，design 未產出 | 設計 |
| 需求（有檔） | 三道都未產出，`phase: initialized` | 需求 |
| 需求（沒檔） | 不放 `spec.json` | 需求 |
| 拆任務 | requirements、design 已核准，tasks 未產出 | 拆任務 |
| 在等子任務 | `phase: implementing` | 沒有標籤。既有的 #811 已經是這一種，若它在「規格」框就不另加 |
| 規格關卡 | 有一道 `generated` 而未 `approved` | 沒有標籤。既有的 #103、#114 已經是這一種，不另加 |
| 長標題 | 標題長到一行放不下 | 任一種，標籤仍完整 |

新增任務共五筆：需求（有檔）、需求（沒檔）、設計、拆任務、長標題（用「拆任務」那一種）。在等子任務與規格關卡沿用既有的。

`scripts/seed-verify.mjs` 的檢查要補：五筆各有它預期的標籤。這幾筆任務的編號與 `spec.json` 的 `issue` 一致，初始資料才不會有孤兒規格。

### 6.2 卡片（Full Block：有畫面）

| 畫面上的 | 從哪拿 |
|---|---|
| 「規格：設計」那一行的字 | `task.place.spec_stage`，新增（6.1） |
| 要不要畫 | `task.place?.box === "規格"` 且 `spec_stage` 不是 `null` 也不是 `undefined` |
| `aria-label` | 現有 `label` 後面接 `，規格：<標籤>` |

做法：

- `MapCard` 在現有 `source` 同一格決定第三行。`source` 只在「待裁決」框有值，標籤只在「規格」框有值，兩者不會同時出現，所以共用一格，不加新的一行。
- 第三行是 `<span className="mc-stage" data-stage="">規格：設計</span>`。
- `.mc-stage` 的樣式照 `.mc-source`，用中性色，不用等級或狀態色（requirements 的依據）。它不允許截斷：不設 `overflow: hidden` 與 `text-overflow`，窄卡一行放不下就換行不加「…」（Requirement 1 第 5 條）。「規格：拆任務」六個字，約 130px 放得下。
- 在等子任務的卡，`view.kind === "children"`，`spec_stage` 本來就是 `null`，不用另外擋。
- 有 `hasFamily` 與一般兩種外層，兩邊都已經渲染 `sourceLine`，標籤沿用同一個變數，不另加分支。
- `fam-btn`、色條、「合併中」、「自動」不動（Requirement 1 第 7 條）。

區塊說明：「產線圖」說明的來源是 `CONTEXT.md`「產線圖」那一節的「名詞與筆數」。在「待裁決的卡片多一行來源」那一條後面加一條：「規格」框的卡片有標籤，寫現在在需求、設計、拆任務哪一道；在等子任務時沒有標籤。`blockHelp.test.ts` 加一條斷言。

### 6.3 快取（Full Block：碰請求預算）

`createCachedSource(inner, now, disk?)` 加第四個選填參數 `opts?: { specRunning?: () => boolean }`。

| 項目 | 規則 |
|---|---|
| TTL | `specRunning?.() === true` 用 `SPEC_RUNNING_TTL_MS = 10_000`，否則用 `TREE_TTL_MS`（5 分鐘） |
| 沒給、或丟錯 | 當成沒在跑，用 5 分鐘（Requirement 4 第 3 條） |
| 剛跑完 | 快取層記上一次看到的 `specRunning`；這一次是假、上一次是真，就設 `forcedTree = true`，這一次重讀 |
| 內容快取 | `blobs`（以 sha 為鍵）不動（Requirement 4 第 5 條） |

`main.ts` 傳進去的函式：`() => readRuns(standingDirs(config, root).runningFile).runs.some((r) => r.station === "規格")`。`readRuns` 讀的是帶 mtime 的 JSON 快取（`readJsonCached`），每一次呼叫成本是一次 `stat`。`ok: false`（檔壞掉）時 `runs` 是空的，自然當成沒在跑。

seed 模式不經過 `createCachedSource`，不受影響。

## 7. Data Models

| 型別 | 變動 |
|---|---|
| `Place` | 加 `spec_stage?: "需求" \| "設計" \| "拆任務" \| null` |
| `spec.json` | 不改，只讀既有欄位 `phase`、`approvals.<道>.generated` |
| 磁碟快取 `DiskSnapshot` | 不改。`Place` 是算出來的，不進磁碟 |

## 8. System Flows

一次畫面更新：

```mermaid
sequenceDiagram
  participant W as 畫面
  participant S as 伺服器
  participant C as 快取層
  participant G as GitHub
  W->>S: 每 10 秒讀快照
  S->>C: listSpecFiles
  C->>C: 規格工人在跑？決定 TTL
  C->>G: TTL 過了才讀樹
  C-->>S: 規格檔
  S->>S: derivePlace 算 spec_stage
  S-->>W: Place 帶 spec_stage
```

多久一次 × 一次多貴：

| 路徑 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `derivePlace` 的標籤判斷 | 每次快照每筆開著的任務一次，約每 10 秒 | 對已經在記憶體的 `SpecFile[]` 找一次 `spec.json`（`specFor` 已經在做），多一次欄位讀取，不新增 I/O |
| `specRunning` | 每次 `listSpecFiles` 一次，約每 10 秒 | 一次 `stat`，內容沒變不重讀 |
| 規格檔清單（沒有規格工人） | 5 分鐘一次 | 與現在相同 |
| 規格檔清單（有規格工人） | 最多每 10 秒一次 | 一次樹請求加沒讀過的 blob（以 sha 查已讀過的，沒變就不讀）。通常 1 次請求 |

規格工人跑一輪約 2.4 分鐘（需求到設計中位數），期間約 14 次樹請求。工人不跑就回到 5 分鐘。這一筆多耗的額度只在有規格工人的那幾分鐘。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `place.test.ts` | Requirement 2 的每一條：沒檔、壞檔、需求未產出、設計未產出、只差 tasks、三道都產出而 phase 非 implementing、`implementing`、`done`、退回；`box` 不是「規格」時是 `null`；只讀 `spec.json`（`tasks.md` 內容換掉結果不變） |
| 卡片測試 | 有標籤的卡有第三行與 `aria-label`；規格關卡、其他框、在等子任務的卡沒有；舊快取沒有 `spec_stage` 不出錯；標籤沒有截斷樣式 |
| 快取測試 | 有規格工人：10 秒內不重讀、10 秒後重讀；沒有：維持 5 分鐘；`specRunning` 丟錯：5 分鐘；跑完那一次重讀一次；`blobs` 內容不變 |
| **請求預算測試** | 在 `cached` 測試裡用假時鐘與假 `inner`：規格工人在跑，推進 60 秒、每 10 秒讀一次，`inner.listSpecFilesLight` 最多被叫 6 次；沒在跑，同樣情況最多 1 次。超過就紅。它跑在 `checks.json` 的 `commands.test` 裡 |
| 區塊說明 | `blockHelp.test.ts` 斷言「產線圖」說明含標籤那一句 |
| 初始資料 | `seed-verify.mjs` 五筆預期標籤；`seed-verify.test.mjs` 同步 |

快取縮短在 seed 模式沒有快取層，靠上面測試驗，不在預覽裡造情境，所以不改 `contract.json` 的 `preview.scenarios`。

## 10. Integration & Migration Notes

上線順序：1 → 2；3 隨時。

- 只有 1：伺服器多送欄位，卡片還不畫，沒有可見變化。
- 1 加 2：標籤出現。
- 只有 3：沒有可見變化，只是更新變快。
- 舊的快取（磁碟或瀏覽器）沒有 `spec_stage`：當 `null`，不出錯。`Place` 是算出來的，沒有資料搬移。
- 既有規則：`WAIT_FOR_BLOCKERS`、`SPEC_NO_READ_PHASES` 等常數與 `dispatch.py` 有對照測試。這一筆不新增這類常數，也不改它們。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 額度 | 規格工人在跑時每 10 秒讀一次樹。若同時有多個規格工人，仍然是一次（TTL 以整份清單算），不會乘上工人數 |
| 工人跑完到下一道之間 | 派工兩輪之間工人不在跑，TTL 退回 5 分鐘，標籤可能晚更新。靠「剛跑完重讀一次」補，但下一輪開始之前新推的規格仍要等到下次重讀。預期落差在 10 秒內，可接受 |
| `phase` 缺 | `spec.json` 沒有 `phase` 欄位時，照第 3 到 6 條判斷，不當成 `implementing` |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1434 task-line-tabs | 不是，只是改同一個檔案。`src/shared/model.ts`：對方加 `PullRequest.rounds`、`Task.decisions`、`DecisionWho`，這一筆加 `Place.spec_stage`。`src/web/styles.css`：對方加分頁列、固定區、底部列、輪的樣式，這一筆加 `.mc-stage` | 不用等 |
| #1477 pipeline-map-zero-fill | 不是，只是改同一個檔案 `src/web/styles.css`。對方改 `.map-box[data-empty]` 那一組，這一筆加 `.mc-stage` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2 | 6.2 卡片第三行，6.1 `spec_stage` 三選一 |
| R1.3 | 6.1 判斷第 1 條，6.2 只有 `box` 是「規格」才畫 |
| R1.4 | 6.2 文字標籤，中性色 |
| R1.5 | 6.2 不截斷樣式 |
| R1.6 | 6.2 `aria-label` |
| R1.7 | 6.2 共用 `source` 那一格，不動其他 |
| R2.1 | 6.1 判斷第 3 條 |
| R2.2 | 6.1 判斷第 4 條 |
| R2.3 | 6.1 判斷第 5 條 |
| R2.4、R2.5 | 6.1 判斷第 6 條 |
| R2.6 | 6.1 判斷第 2 條 |
| R2.7 | 6.1 邊界條件「退回」 |
| R2.8 | 6.1 邊界條件「只讀 `spec.json`」 |
| R3.1 | 6.1 沿用 `specFor` |
| R3.2 | 6.1 判斷第 1 條 |
| R3.3 | 7 型別選填，6.2 卡片當 `null` |
| R4.1、R4.2、R4.3 | 6.3 TTL 表 |
| R4.4 | 6.3 剛跑完 |
| R4.5 | 6.3 內容快取不動 |
| R4.6 | 8 多久一次表，9 請求預算測試 |
| R5.1 | 6.2 區塊說明，`CONTEXT.md` |
| R6.1 到 R6.6 | 6.1 初始資料，9 初始資料測試 |

塊（Boundary）對到驗收條件：1 對 R2、R3、R6；2 對 R1、R5；3 對 R4。每一塊都有對應，沒有多出來的塊。
