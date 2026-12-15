# 技術設計 — evidence-local-files

## 1. Overview

github 模式下，證據檔改從 `local_path` 底下的 `.factory/evidence/pr-<編號>/` 讀，不再去 GitHub 的 head commit 找。新增一個列檔案的路由，驗證關卡的證據區用它畫出 `shots/` 的截圖與 `run1/` 的錄影。seed 模式不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| github 模式從本機讀證據檔 | 展示版與 seed 模式（Requirement 5，照建議走） |
| 擋掉指到證據資料夾外的 symlink | 重新驗證蓋掉舊檔案（腳手架 #263） |
| 驗證關卡畫出截圖與錄影，差異圖在前 | 新畫面方案、改證據留言格式 |
| 讀不到時文字說明照樣顯示 | 改 `evidence_valid` 的判斷 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 本機證據讀取 | 新模組讀本機證據、擋 symlink，接進 github 模式的讀取來源與路由 |
| B. 證據檔畫面 | 新路由列出要畫的檔案；驗證關卡的證據區畫出它們 |

B 等 A：B 的路由與畫面讀 A 提供的列檔案能力。

## 4. Architecture

```mermaid
flowchart LR
  W[證據區 Notes] --> R1[evidence-index 路由]
  W --> R2[evidence 路由]
  R1 --> S[ReadSource]
  R2 --> S
  S --> L[本機證據讀取]
  L --> D[(local_path 底下的證據資料夾)]
```

| 區塊 | 說明 |
|---|---|
| 證據區 Notes | 既有，畫文字說明；新增圖片與錄影的格子 |
| 兩條路由 | `evidence/*` 既有；`evidence-index` 新增 |
| ReadSource | github 模式的 `listEvidence`、`readEvidence` 改指到本機讀取；seed 不變 |
| 本機證據讀取 | 新模組，只認一個 PR 的證據資料夾 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/local/evidence-files.ts` | 新增：本機列檔、讀檔、symlink 防護 | A |
| `src/server/source/github.ts` | 改：`listEvidence`、`readEvidence` 接本機讀取，不再去 GitHub 找 | A |
| `src/server/main.ts` | 改：`buildReader` 收 `localPath`，傳給 github 來源 | A |
| `src/server/routes/read.ts` | 改：新增 `evidence-index` 路由 | B |
| `src/shared/model.ts` | 改：新增 `EvidenceIndexResponse` 型別 | B |
| `src/web/line/StationPanel.tsx` | 改：`Notes` 的證據區畫出檔案格子 | B |
| `src/web/line/EvidenceFiles.tsx` | 新增：取列表、排序、畫格子 | B |

## 6. Components & Interfaces

### A. 本機證據讀取 — Full Block

介面：

- `createLocalEvidence({ localPath })` 回 `{ list(number), read(number, path) }`。
- `list(number)`：回 `EvidenceFile[]`（沿用 `src/server/source/types.ts` 的型別），名字相對於證據資料夾，只含 `shots/` 與 `run1/` 底下的檔案。資料夾不存在回空陣列。
- `read(number, path)`：回 `EvidenceBlob | undefined`（沿用型別）。

邊界條件：

| 情況 | 行為 |
|---|---|
| 路徑沒過 `isSafeEvidencePath` | 路由已擋（400），模組不重判，但仍拒絕含 `..` 的段 |
| 證據資料夾或它的上層是 symlink | 對證據資料夾做真實路徑解析，與預期位置不同就回 `undefined` / 空陣列 |
| 檔案真實路徑落在證據資料夾外 | 回 `undefined` |
| 不是一般檔案（目錄、裝置） | 回 `undefined` |
| 讀取丟錯 | 回 `undefined`，不把本機絕對路徑放進訊息 |
| 編號不是正整數 | 回 `undefined` |

「落在外面」的判法：真實路徑必須等於證據資料夾真實路徑加分隔符號開頭。比較用真實路徑，不用字串拼接的路徑。

### A 的接線 — Summary Only

`createGithubSource` 多收 `localPath`，`listEvidence`、`readEvidence` 改呼叫本機模組；找不到就回空或 `undefined`，不回頭問 GitHub（Requirement 1.3）。`buildReader` 把 `config.local_path` 傳進去。seed 來源不接（Requirement 5）。

### B. 證據檔畫面 — Full Block

路由 `GET /api/pulls/:number/evidence-index`：

| 項目 | 內容 |
|---|---|
| 回應 | `EvidenceIndexResponse`：`{ files: { name: string; kind: "image" \| "video" }[] }` |
| 資料來源 | `reader.listEvidence(number)`（既有介面）；`kind` 由副檔名對 `EVIDENCE_MIME` 判 |
| 排序 | 結尾 `-diff.png` 的在最前；其餘照名稱 |
| 過濾 | 只留 `shots/` 與 `run1/` 底下的圖片與錄影 |
| 讀取失敗 | 回 502，與既有證據路由同一個格式；訊息不含路徑 |
| 編號不合法 | 400，與既有路由一致 |

畫面欄位來源：

| 畫面欄位 | 從哪來 |
|---|---|
| 檔案名稱 | `EvidenceIndexResponse.files[].name`（新型別） |
| 種類（圖／錄影） | `EvidenceIndexResponse.files[].kind`（新型別） |
| 檔案內容位址 | 既有路由 `/api/pulls/:number/evidence/<name>` |
| PR 編號 | 既有 `PullRequest.number` |
| 文字說明 | 既有 `PullRequest.evidence`（`PullNote`），不動 |

畫面行為：

| 情況 | 畫什麼 |
|---|---|
| 取列表成功、有檔案 | 文字說明之後依序畫格子；圖用 `img`，錄影用 `video controls` |
| 取列表成功、沒有檔案 | 圖片位置寫「檔案沒有留下來」 |
| 取列表失敗 | 只畫文字說明，不畫格子，不寫「有圖」（Requirement 4.2） |
| 單一檔案載入失敗 | 該格寫「檔案沒有留下來」，其餘不動 |

證據區 `<details open>` 已經是展開的，不改（Requirement 3.4）。`evidence_valid` 的來源不動（Requirement 4.3）。

## 7. Data Models

只新增 `EvidenceIndexResponse`。沒有儲存。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 證據區
  participant R as 路由
  participant L as 本機讀取
  W->>R: evidence-index
  R->>L: list
  L-->>R: 檔案清單
  R-->>W: 排序後的清單
  W->>R: evidence/檔名
  R->>L: read
  L-->>R: 檔案內容
  R-->>W: 圖或錄影
```

多久被叫一次、一次多貴：

| 路由 | 多久一次 | 一次做多少事 |
|---|---|---|
| `evidence-index` | 證據區掛上時一次，每個 PR 一次；不跟輪詢，不計時 | 讀 `shots/` 與 `run1/` 兩個目錄，每個檔 stat 一次 |
| `evidence/*` | 每個畫出的檔案一次，瀏覽器自己快取 | 解析真實路徑、讀一個檔 |

這兩條不在輪詢與計時器上。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| 本機模組單元測試 | 暫存資料夾：讀得到、不存在、symlink 指外面、上層 symlink、目錄、`..`、錯誤訊息不含絕對路徑 |
| 來源測試 | github 來源找不到本機檔時回 `undefined`，不呼叫 GitHub 的 contents |
| 路由測試 | `evidence-index` 排序（`-diff.png` 在前）、過濾 `shots/` 與 `run1/` 以外、400、502；`evidence/*` 回對的內容種類 |
| 元件測試 | 有檔案、沒檔案、取列表失敗、單檔載入失敗各自的畫面 |
| seed 測試 | seed 來源照舊，不讀 `local_path` |
| 請求預算測試 | 證據區掛上後重畫多次，`evidence-index` 只打一次；列表一次最多讀兩個目錄。上限寫死在測試裡，跑在 `commands.test` |

## 10. Integration & Migration Notes

先 A 後 B。A 合併之後，既有的 `evidence/*` 路由就開始回本機檔案；B 之後才有圖。沒有資料遷移。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 本機沒有證據資料夾 | 回空，畫面寫「檔案沒有留下來」。不是錯誤 |
| 錄影檔大 | 路由整檔回傳（與現有的 blob 讀法一致）。大小上限不在這一筆；超大錄影的串流另開 |
| 重新驗證蓋掉舊檔 | 腳手架 #263，不處理 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| 1.1、1.2、1.3、1.4 | A 本機證據讀取、A 的接線 |
| 2.1 | 既有路由的 `isSafeEvidencePath`，不動；A 另拒絕含 `..` 的段 |
| 2.2、2.3 | A 本機證據讀取（真實路徑比較） |
| 2.4 | A 本機證據讀取（錯誤不含路徑）；B 路由 502 訊息 |
| 3.1、3.2、3.3 | B 路由（排序、過濾）與證據檔畫面 |
| 3.4 | B 證據檔畫面（沿用 `<details open>`） |
| 3.5、3.6 | B 證據檔畫面（行為表） |
| 4.1、4.2 | B 證據檔畫面（取列表失敗） |
| 4.3 | 不動 `evidence_valid`；B 只加檔案格子 |
| 5.1 | A 的接線（seed 不接）；seed 測試 |
