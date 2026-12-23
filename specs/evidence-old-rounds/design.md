# 技術設計 — evidence-old-rounds

## 1. Overview

證據檔列表多收一個選用的 commit。有指定就只列、只回那一輪的資料夾；沒指定照舊回最新一輪。驗證站每一輪的內容改成展開才請求，各自帶自己的 commit。最新一輪（第一個）不帶 commit，行為不變。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 舊輪畫出自己 commit 資料夾的截圖與錄影 | 證據留多久、留幾輪（派工的 `dispatch.evidence_keep_days`） |
| 收合的輪不請求，讀過的不重複請求 | 更新日誌的證據、展示版、seed 的證據 |
| 資料夾不在或沒檔案寫「檔案沒有留下來」 | 刪檔、搬檔、改證據怎麼產出 |
| 沿用本機讀取的路徑安全規則 | 改 `evidence_valid` 的判斷 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 指定輪的列表與讀取 | 本機列檔多收 commit；來源介面多收 commit；`evidence-index` 路由多收 `commit` 查詢參數，只回那一輪 |
| B. 每一輪畫自己的證據 | 結果收合框支援「展開才畫」；縮圖列多收 commit；驗證站每一輪都畫縮圖列 |

B 等 A：B 請求的 `evidence-index?commit=` 由 A 提供。

## 4. Architecture

```mermaid
flowchart LR
  F[結果收合框] -->|展開才掛上| T[縮圖列]
  T -->|evidence-index 加 commit| R[路由]
  R --> S[ReadSource.listEvidence]
  S --> L[本機證據讀取]
  L --> D[(證據資料夾 pr-N 底下的 commit 資料夾)]
```

| 區塊 | 說明 |
|---|---|
| 結果收合框 | 既有 `ResultFold`；新增「第一次展開才畫內容，之後留著」 |
| 縮圖列 | 既有 `VerifyThumbs`；多收 `commit`，網址帶它 |
| 路由 | 既有 `evidence-index`；多收 `commit`，不合法 400 |
| 本機證據讀取 | 既有 `list`；多收 commit，只走那一個資料夾 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/local/evidence-files.ts` | 改：`list(number, commit?)`，只列符合的 commit 資料夾 | A |
| `src/server/source/types.ts` | 改：`listEvidence(number, commit?)` | A |
| `src/server/source/github.ts` | 改：`listEvidence` 把 commit 傳給本機讀取 | A |
| `src/server/source/cached.ts` | 改：`listEvidence` 轉傳 commit | A |
| `src/server/source/seed.ts` | 改：接受第二個參數並忽略，行為不變 | A |
| `src/server/evidence/layout.ts` | 改：新增只認指定 commit、對不上就空的挑輪函式 | A |
| `src/server/routes/read.ts` | 改：`toEvidenceIndex` 多收 commit；路由讀 `commit` 查詢參數 | A |
| `src/web/task/ResultFold.tsx` | 改：項目可標「展開才畫」 | B |
| `src/web/task/stations/VerifyThumbs.tsx` | 改：多收 `commit`，請求帶它 | B |
| `src/web/task/stations/Verify.tsx` | 改：每一輪畫縮圖列，舊輪標展開才畫；拿掉寫死的「檔案沒有留下來」 | B |

## 6. Components & Interfaces

### A. 指定輪的列表與讀取 — Full Block

- `LocalEvidence.list(number, commit?)`：沒給 commit 照舊。給了 commit，只列資料夾名與它互為開頭（大小寫不分，與 `layout.ts` 的 `sameCommit` 同規則）的那些 commit 資料夾，不列老形狀的 `shots`、`run1`。回的 `name` 仍是 `<資料夾>/<子路徑>`，讀檔用既有 `read`，不改。
- `ReadSource.listEvidence(number, commit?)`：github 來源傳給本機；快取層轉傳（它本來就不快取證據）；seed 忽略 commit。
- 新函式（放 `layout.ts`）：`roundOf(files, commit)`，回 `Round`。名稱在那個 commit 資料夾下才算；一個都對不上回 `{ commit, files: [] }`，**不退回最新一輪**。`latestRound` 不動，更新日誌照用它。
- `toEvidenceIndex(files, commit?)`：沒給 commit 用 `latestRound`；給了用 `roundOf`。之後的過濾與排序（差異圖在前、只留 `shots/` 與 `run1/`、跳過 `run2`、`script`、`snapshots`、錄影封面）一字不改。

路由 `GET /api/pulls/:number/evidence-index?commit=<sha>`：

| 情況 | 回 |
|---|---|
| 沒帶 `commit` | 與現在相同 |
| `commit` 不是七到四十碼十六進位 | 400「不合法」，不呼叫來源（不讀磁碟） |
| 合法但沒有那個資料夾 | `{ files: [] }` |
| 來源丟錯 | 502，訊息不含路徑（沿用） |

路徑安全不變：`read` 與 `resolveRoot`、`resolveDir`、`resolveFile` 的真實路徑比對全部沿用，commit 只用來挑資料夾名，不拼進未檢查的路徑（它先過十六進位檢查，而且是跟既有資料夾名比對，不是拿來組路徑）。

### B. 每一輪畫自己的證據 — Full Block

`ResultItem` 新增選用欄位 `lazy?: boolean`。標了 `lazy` 的項目，`ResultFold` 在它第一次被展開（`<details>` 的 `toggle` 事件）才把 `body` 掛上，掛上之後不再卸掉。第一個項目（原本就展開）不受影響。只有一個項目時照舊直接畫。

`VerifyThumbs` 多收 `commit?: string`。有 `commit` 就請求 `evidence-index?commit=<commit>`；網址以 `[number, commit]` 為相依，掛上時請求一次。其餘（空清單寫「檔案沒有留下來」、取列表失敗什麼都不畫、燈箱）不變。

`Verify` 的每一輪都畫 `VerifyThumbs`：第一輪不帶 commit 且不標 `lazy`；其餘輪帶 `r.commit`、標 `lazy`。舊輪不給 `annotate`（只讀，與現在證據全文一致）。

畫面欄位來源：

| 畫面欄位 | 從哪來 |
|---|---|
| 這一輪的 commit | 既有 `PullRound.commit`（`roundsOf(p)`） |
| 檔案名稱、種類、封面 | 既有 `EvidenceIndexResponse.files[]`，不改型別 |
| 檔案內容位址 | 既有路由 `/api/pulls/:number/evidence/<name>` |
| 文字說明 | 既有 `PullRound.evidence`，不動 |

## 7. Data Models

沒有新資料。`EvidenceIndexResponse` 不改。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 驗證站某一輪
  participant R as 路由
  participant L as 本機讀取
  W->>W: 第一次展開
  W->>R: evidence-index 加 commit
  R->>L: list(號碼, commit)
  L-->>R: 該輪檔案
  R-->>W: 排序後的清單
  W->>R: evidence/檔名
```

多久被叫一次、一次多貴：

| 路由 | 多久一次 | 一次做多少事 |
|---|---|---|
| `evidence-index`（最新一輪） | 縮圖列掛上時一次，不跟輪詢，不計時 | 與現在相同 |
| `evidence-index?commit=`（舊輪） | 廠主第一次展開那一輪時一次；收合不請求，再展開不重請求 | 只讀那一個 commit 資料夾的至多四個子資料夾，每個檔 stat 一次 |

輪詢不重複請求舊輪：展開過的內容留著，列表的相依只有號碼與 commit。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| 本機模組單元測試 | 暫存資料夾放兩個 commit 資料夾：指定的只回自己的；不存在回空；大小寫與前綴相同算同一輪；指到外面的 symlink 當沒有；錯誤不含絕對路徑 |
| 挑輪與索引單元測試 | `roundOf` 對不上回空、不退回最新；`toEvidenceIndex` 指定 commit 的過濾與排序與最新一輪同規則；沒指定與現在逐項相同 |
| 路由測試 | 合法 commit 只回該輪；不合法 400 且來源沒被呼叫；沒有資料夾回空；沒帶參數照舊 |
| 元件測試 | 收合的輪不發請求；展開才發一次；收合再展開、重畫多次仍一次；舊輪空清單寫「檔案沒有留下來」；取列表失敗只剩文字說明；最新一輪照舊含差異圖在前與燈箱 |
| seed 測試 | seed 來源給 commit 也照舊，不讀 `local_path` |
| 請求預算測試 | 一個有五輪的 PR：載入頁面 `evidence-index` 只打一次（最新一輪）；展開兩個舊輪各一次；重畫與輪詢後總數不變。上限寫死，跑在 `commands.test` |

## 10. Integration & Migration Notes

先 A 後 B。A 合併後，舊的呼叫（沒帶 commit）行為不變，所以可以單獨上線。沒有資料遷移，不碰證據檔。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 新一輪進來時舊輪的收合框的 `key` 含序號，會重掛 | 只影響已展開的舊輪：重掛後再請求一次，頁面本來就會重畫。不處理 |
| 預覽的初始資料只有老形狀、沒有 commit 資料夾 | 預覽裡展開舊輪會寫「檔案沒有留下來」，與現在相同。舊輪畫出檔案由測試證明，不新增預覽情境 |
| 舊輪被派工清掉 | 寫「檔案沒有留下來」，是預期行為 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2492 | 不是，只是改同一個檔案 `src/web/task/stations/Verify.tsx`。它整份重寫成 stepper，這一筆在每一輪的內容裡加縮圖列 | 要等。它重寫整個檔案，這一塊並行改同一處必然衝突。B 子任務 `--blocked-by` #2492（它的子任務還沒開出來，掛任務本身）。B 在重寫後的檔案上做：每一輪各畫縮圖列，舊輪帶 `r.commit` 並展開才畫；`ResultFold` 與 `VerifyThumbs` 若被它改掉，沿用它留下的形狀，只加 commit 與展開才畫。A 不重疊，不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| 1.1、1.2 | B（每一輪各自帶 commit）；A（只回該輪） |
| 1.3 | B（第一輪不帶 commit）；A（沒指定照舊） |
| 1.4、1.5 | A（空清單）；B（空清單寫「檔案沒有留下來」） |
| 1.6 | B（既有單檔載入失敗的處理，沿用） |
| 2.1、2.2 | A（本機列表與路由） |
| 2.3 | A（路由 400，不呼叫來源） |
| 2.4 | A（`roundOf` 對不上回空） |
| 2.5 | A（沿用真實路徑比對，錯誤不含路徑） |
| 3.1、3.2、3.3 | B（`lazy` 展開才畫、留著不卸） |
| 3.4 | B（取列表失敗什麼都不畫） |
| 4.1、4.2 | 兩塊都只讀；不新增寫入動作 |
| 4.3 | A（seed 忽略 commit） |
| 4.4 | 不動 `evidence_valid`；B 只加縮圖列 |
