# 技術設計 — evidence-find-folders

## 1. Overview

證據在 `.factory/evidence/pr-<編號>/<commit 前七碼>/` 底下，控制台有兩處各自挑檔案：任務頁的驗證（`toEvidenceIndex`）與更新日誌（`pickEvidence`）。驗證只認 `shots/`、`run1/` 開頭；兩邊的列表（`createLocalEvidence.list`）只往下看一層，錄影在 `run1/<子資料夾>/` 所以看不到。

做法：

- 列表函式往 `run1/` 再下一層看，把子資料夾裡的檔案也列進來。
- 新增一個檔案放「證據的放法規則」，驗證與更新日誌都從它拿答案。
- 驗證改用那套規則，不再自己判斷前綴。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 驗證認得 `<commit>/` 底下的放法，只列最新一輪 | 版面、縮圖、燈箱 |
| 兩邊的列表都找得到 `run1/<子資料夾>/` 的錄影 | 改驗證站放證據的方式 |
| 驗證與更新日誌共用放法規則 | 動路徑安全檢查 |
| 舊放法照樣看得到 | 展示版的證據 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 放法規則與列表 | 新增共用規則檔；`list` 往子資料夾再下一層。完成後現有兩邊行為不變（尚未改用規則），CI 仍綠 |
| 驗證改用規則 | `toEvidenceIndex` 改用規則挑檔。等「放法規則與列表」 |
| 更新日誌改用規則 | `pickEvidence` 改用規則，並列出子資料夾裡的錄影。等「放法規則與列表」 |

後兩塊互不依賴，可並行。

## 4. Architecture

```mermaid
flowchart LR
  D[證據資料夾] --> L[list 列表]
  L --> R[放法規則]
  R --> V[驗證 toEvidenceIndex]
  R --> U[更新日誌 pickEvidence]
```

| 節點 | 說明 |
|---|---|
| list | 讀檔、檢查真實路徑，只列一般檔案。不判斷哪些算證據 |
| 放法規則 | 純函式。決定 commit 資料夾、最新一輪、不算的子資料夾、子資料夾裡的錄影 |
| 驗證、更新日誌 | 各自再加自己的篩選（驗證留方案圖，更新日誌濾掉） |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/evidence/layout.ts` | 新增。放法規則 |
| `src/server/evidence/layout.test.ts` | 新增 |
| `src/server/local/evidence-files.ts` | 改。`run1/` 再往下一層列，`run2`、`script` 照舊可列 |
| `src/server/local/evidence-files.test.ts` | 改。加子資料夾與 symlink 的案例 |
| `src/server/routes/read.ts` | 改。`toEvidenceIndex` 用規則，參數多收 `mtime` |
| `src/server/routes/read.test.ts` | 改 |
| `src/server/update-log/pick-evidence.ts` | 改。用規則 |
| `src/server/update-log/pick-evidence.test.ts` | 改 |

## 6. Components & Interfaces

### 6.1 放法規則 — Full Block

| 介面 | 做什麼 |
|---|---|
| `COMMIT_DIR` | commit 資料夾名稱的樣式（七到四十碼十六進位）。現在兩處各有一份，合成這一份 |
| `SKIP_DIRS` | 不算證據的子資料夾：`run2`、`script`、`snapshots` |
| `latestRound(files, headSha?)` | 輸入 `EvidenceFile[]`（欄位 `name`、`mtime?`），回選中的那一輪：`{ commit: string \| null, files: { file, rel: string[] }[] }`。有 commit 資料夾時：`headSha` 前七碼對得上就取它，否則取檔案時間最新的；沒有 commit 資料夾時 `commit` 是 `null`，全部檔案照舊放法算 |
| `isSkipped(rel)` | `rel` 的任一層資料夾在 `SKIP_DIRS` 就是 `true` |
| `isRecording(rel)` | 副檔名是 `.webm`、`.mp4`，而且在 `run1/` 底下任一層 |

邊界條件：

- 檔案清單是空的：`commit` 是 `null`，`files` 是空陣列。
- `headSha` 沒給：直接用檔案時間。
- 同一個 commit 資料夾名稱大小寫不同：照現有的大小寫不分比對。

### 6.2 列表 `list` — Full Block

碰檔案系統與路徑安全，所以寫清楚。

- 現有 `listSub` 只列「資料夾下的一般檔案」。對 `run1/` 加一步：它底下的子資料夾（用 `resolveDir` 確認真實路徑在證據資料夾內）再列一次，名稱寫成 `<前綴>run1/<子資料夾>/<檔名>`。只多下一層，不遞迴。
- 子資料夾與檔案一律走原來的 `resolveDir` 與 `resolveFile`，所以 symlink 指到外面的當作沒有，資料夾本身不會被列出來。
- `read` 不改。它已經接受任意深度、檢查真實路徑。

欄位來源：回傳的 `EvidenceFile` 欄位（`name`、`size`、`mtime`）都是既有的。

### 6.3 驗證 `toEvidenceIndex` — Summary Only

先用 `latestRound` 取最新一輪，再丟掉 `isSkipped`；留圖片與錄影；子資料夾裡的圖只留 `-diff.png`，不留 `-actual.png`、`-expected.png`；`plan-*.png` 留著；`-diff.png` 排最前。沒有可列的就回空陣列，畫面照舊寫「檔案沒有留下來」。畫面欄位沒有新增：回的還是既有的 `EvidenceIndexResponse`（`name`、`kind`）。

### 6.4 更新日誌 `pickEvidence` — Summary Only

把自己的 `COMMIT_DIR`、`SKIP_DIRS`、選最新一輪的段落換成規則的函式。其餘篩選（方案圖、比對圖、首頁類檔名、重錄去重）照舊。錄影現在也來自子資料夾，原本的濾網只看檔名，子資料夾名稱裡有什麼字都不影響錄影被列出。

## 7. Data Models

沒有新型別。`EvidenceFile`、`EvidenceIndexResponse`、`EvidenceRef` 不變。

## 8. System Flows

驗證：任務頁要證據 → `listEvidence(number)` → `list` → `toEvidenceIndex`（規則）→ 回清單 → 前端照舊畫。

更新日誌：組一則時 → `list` → `pickEvidence`（規則）→ 圖與錄影。

多久叫一次、一次多貴：`list` 的目錄讀取全部走 `listDirCached`、檔案狀態走 `resolveFile`，這次只多讀 `run1/` 底下的幾個子資料夾（現況每個 PR 約一到數個）。叫的頻率不變，本次不新增輪詢或計時器。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| 規則：最新一輪 | 多個 commit 資料夾，headSha 對得上取它；對不上取時間最新的 |
| 規則：錄影 | `run1/<子>/video.webm` 算錄影；`run2/` 下的不算 |
| 列表：子資料夾 | `<commit>/run1/<子>/video.webm` 被列出；指到外面的 symlink 子資料夾與檔案都不列；資料夾本身不列 |
| 驗證 | `<commit>/shots/` 與子資料夾錄影列得出；舊放法列得出；`-actual`、`-expected` 不列；`plan-*.png` 列；沒有檔案回空 |
| 更新日誌 | 子資料夾錄影列在一則裡；方案圖、比對圖、`run2/`、`script/` 照舊不列 |
| 請求預算 | 沿用 `evidence-budget.test.ts`：加子資料夾後，一次 `list` 的讀檔次數仍在寫死的上限內，上限只依子資料夾數增加 |

## 10. Integration & Migration Notes

先合「放法規則與列表」，其餘兩塊各自合併。舊放法與沒有子資料夾的證據行為不變，不需要資料搬移。

## 11. Open Questions / Risks

- 驗證拿不到合併的 head commit，只能用檔案時間挑最新一輪。同一 PR 重跑後舊檔時間被改動（例如重新 checkout）時可能挑錯一輪。更新日誌有 head commit，不受影響。若要驗證也用 head commit，要另外把 `head_sha` 帶進 `listEvidence`，本次不做。
- 子資料夾名稱由驗證站決定，名稱裡的字不影響挑選。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2103 | 不是，只是改同一個檔案 `src/server/routes/read.ts`。對方改 `LineContext`、`toTask`、`/api/relations`；這一份只改 `toEvidenceIndex` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3、1.4 | 6.1、6.3 |
| 1.2 | 6.2 |
| 2.1 至 2.4 | 6.3 |
| 3.1 | 6.2、6.4 |
| 3.2、3.3 | 6.4 |
| 4.1、4.2 | 6.1 |
| 5.1 | 6.1、6.3、6.4 |
| 5.2、5.3、5.4 | 6.2 |
