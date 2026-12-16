# 設計文件 — run-log-file

## 1. Overview

工人的畫面輸出由 `.factory/worker/stream-view.py` 產生，在容器裡由 `entrypoint.sh` 接在工人後面，在本機由 `run-worker.sh` 接。這一筆讓 `stream-view.py` 在印到畫面的同時，把同樣的文字存成跟 `.jsonl` 同名的 `.log`；存與印之前先遮憑證；錯誤訊息從 160 字放寬到約 2,000 字。`run-worker.sh` 只多一件事：一開始就建好空的 `.log`，建不成印警告。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 每一輪一個 `.log`，容器與本機、派工與手動都有 | 清舊檔案、保留期限（廠主選 A，另開任務） |
| 畫面與 `.log` 都先遮憑證，樣式與 `mask.ts` 一致 | 改 `mask.ts`、改 `.jsonl` 格式、改 `--rm` |
| 錯誤訊息放寬到約 2,000 字，先遮再截 | 顯示 `.log`（#1579）、改 `dispatch.log` |
| 一個測試守住兩邊樣式一致 | 存工人 stderr 與 `run-worker.sh` 自己印的訊息 |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 遮蔽與存檔 | `stream-view.py` 加遮蔽函式、存 `.log`、放寬錯誤訊息；加一致性測試 |
| 2 | 啟動腳本建檔 | `run-worker.sh` 起工人前建好 `.log`，失敗印警告 |

兩塊互不點名對方新增的東西：第 2 塊只需要檔名規則（`.jsonl` 換成 `.log`），那是既有的 `run_log`。可並行。

## 4. Architecture

存檔放在 `stream-view.py`，不放在 `run-worker.sh` 用 `tee`。理由：

| 做法 | 問題 |
|---|---|
| `tee` 在 `run-worker.sh` | 容器裡的輸出由容器內的 `stream-view` 產生，tee 只拿得到它印出來的最終文字；遮蔽要跨行（權杖被換行切開），shell 做不好，而且畫面那一邊也要遮 |
| 在 `stream-view.py` 存 | 畫面與檔案出自同一個函式，遮蔽只寫一處；容器與本機走同一條路。容器已掛主 repo 為可寫，`.jsonl` 就是這樣寫的 |

`.log` 的路徑由 `.jsonl` 路徑推出（結尾 `.jsonl` 換成 `.log`），不新增環境變數，檔名因此必然同名。`.jsonl` 路徑沒給（空字串）就不存。

```mermaid
flowchart LR
  W[工人 stream-json] --> S[stream-view.py]
  S --> M[遮憑證]
  M --> T[截斷]
  T --> P[印到畫面]
  T --> L[寫 .log]
  S --> J[寫 .jsonl 不變]
```

| 步驟 | 說明 |
|---|---|
| 遮憑證 | 對整則文字（含換行）做，再做下一步 |
| 截斷 | 錯誤訊息遮完才合併空白、才截到約 2,000 字 |
| 印與寫 | 同一個字串兩邊都送，兩邊必然一樣 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `.factory/worker/stream-view.py` | 改：遮蔽、存 `.log`、錯誤訊息上限 | 1 |
| `src/server/docker/run-log-mask.test.ts` | 新增：一致性測試 | 1 |
| `.factory/run-worker.sh` | 改：起工人前建 `.log` | 2 |

`.factory/worker/Dockerfile` 不改。映像要重建才讓新的 `stream-view.py` 在容器裡生效：那一步由廠主在合併之後做，不排進子任務（實作站碰不到映像建置），在第 10 節寫明。`.gitignore` 不改，`.factory/runs/` 已涵蓋 `.log`。

## 6. Components & Interfaces

### 6.1 遮蔽與存檔（stream-view.py）— Full Block

遮蔽樣式與 `mask.ts` 一一對應：

| mask.ts | Python 一側 |
|---|---|
| `ENV_RE`：`GH_TOKEN=`、`GITHUB_TOKEN=`、`CLAUDE_CODE_OAUTH_TOKEN=` 後面到空白，留變數名 | 同樣式，值換 `[已遮]` |
| `AUTH_RE`：`Authorization:` 後可有 `Bearer／token／Basic`，其後一段，忽略大小寫，留前綴 | 同 |
| `GITHUB_RE`：`ghp_／gho_／ghu_／ghs_／ghr_／github_pat_` 加本體，可被換行切開；本體不到 20 個英數字元原樣留著 | 同 |
| `CLAUDE_RE`：`sk-ant-` 加本體，同上規則 | 同 |
| `BEARER_RE`：單獨的 `Bearer` 後面至少 20 字元 | 同 |

套用順序同 `mask.ts`（ENV、AUTH、GITHUB、CLAUDE、BEARER），結果才一致。換行規則：GitHub 與 Claude 的本體可以跨 `\r?\n`。

介面：

| 名稱 | 簽名與行為 |
|---|---|
| `mask(text: str) -> str` | 純函式，輸入整段文字（可多行），輸出遮過的文字。固定換成 `[已遮]`，不洩漏長度 |
| `short(v, limit=160)` | 先 `mask`，再合併空白，再截到 `limit`，超過時結尾加 `…` |
| `ERR_MAX = 2000` | 工具失敗與被擋的訊息用。描述行維持 160 |
| `say(line)` | 印 `HH:MM:SS  <line>`；同一個字串寫進 `.log`。`line` 在進來之前已遮過（來自 `short` 或 `mask`） |
| 結果文字與 `fac-blocked:` 行 | 結果文字先 `mask`（整段）再印再存；`fac-blocked:` 的動作來自描述行，已遮 |

邊界條件：

| 情況 | 行為 |
|---|---|
| 訊息超過 2,000 字 | 截到 2,000 字，結尾 `…（已截斷）`。先遮再截，所以不會有被截在邊界的半截權杖 |
| 描述行超過 160 字 | 照舊截 160，但先遮 |
| `.log` 打不開或寫到一半失敗 | 印一行警告到 stderr，之後不再寫；畫面照印，結束碼不變 |
| 工人中途被砍 | 每一行寫完 `flush`，檔案留到那一刻 |
| 沒有 `.jsonl` 路徑 | 不存 `.log`，畫面照舊 |
| `.jsonl` 與 `trace span` | 不動。`keep()` 的內容不變，不加錯誤訊息 |

畫面上每一個欄位從哪來：不適用，這一塊沒有控制台畫面。

### 6.2 啟動腳本建檔（run-worker.sh）— Summary Only

`run_log` 已經算好。在 `mkdir -p` 之後，用 `: > "${run_log%.jsonl}.log"` 之類的建檔動作先留一個空的 `.log`，建不成印警告、不 `exit`。這樣工人還沒印任何東西就被砍的那一輪也有檔案。工人的權限、`--rm`、結束碼、`fac-blocked:`、`finish` 一律不動。

### 6.3 一致性測試（src/server/docker/run-log-mask.test.ts）— Full Block

| 項目 | 內容 |
|---|---|
| 做什麼 | 用一組固定的輸入（各樣式一個、換行切開一個、不到 20 字元一個、無憑證一個、混合一個），分別丟給 `maskSecrets`（TS）與 `stream-view.py` 的 `mask`（Python，用 `python3 -I` 載入該檔，不執行 `main`），比對輸出完全相同 |
| 載入方式 | 測試用 `child_process.execFileSync("python3", ["-I", "-c", ...])`，以 `importlib` 從路徑載入 `stream-view.py`（檔名有連字號，不能直接 import），讀 stdin 的 JSON 陣列、輸出 JSON 陣列 |
| 失敗條件 | 任何一筆不同就紅。`mask.ts` 加了新樣式而 Python 沒跟上，輸入集沒涵蓋時不會紅，所以輸入集要涵蓋 `mask.ts` 的每一條 `*_RE`；測試另外數 `mask.ts` 檔案裡 `_RE =` 的個數，與測試記的樣式數不同就紅 |
| 另兩條 | 截斷在遮蔽之後（一則含權杖、長度剛好卡在 2,000 字邊界的訊息，輸出沒有權杖殘片）；2,000 字上限與描述行 160 字上限各一筆 |

## 7. Data Models

`.log` 是純文字，一行一行，內容與畫面相同（`HH:MM:SS  …`），UTF-8，無結構。檔名：`<YYYYMMDD-HHMMSS>-<站>-<任務>.log`，與 `.jsonl` 只差副檔名。

## 8. System Flows

| 路徑 | 流程 |
|---|---|
| 派工起、容器 | `run-worker.sh` 算 `run_log`，建空 `.log` → `docker run` → 容器內 `entrypoint.sh` → 工人 → `stream-view.py` 寫 `.jsonl` 與 `.log`（主 repo 掛載可寫） |
| 手動 `run --only` | 同上，沒有差別 |
| 本機跑 | `run-worker.sh` 直接接 `stream-view.py <run_log>`，同上 |

多久被叫一次 × 一次多貴：`say` 在工人每一個工具呼叫與結果各一次，一輪約數百次；一次做的事是對一行文字跑五個正規式並寫一行。遮蔽整則錯誤訊息（最多數萬字）只在失敗時各一次。工人一輪跑數分鐘到數十分鐘，成本可忽略。沒有輪詢、計時器或每個請求都跑的路由。控制台那一側不讀 `.log`（#1579 的事），請求預算測試不適用。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 兩邊遮蔽一致、先遮再截、上限 | 6.3 的 vitest 測試，跑在 `npm test` 裡，CI 擋得到 |
| `.log` 有存、同名、一行一行、失敗時保留前半 | 測試用 Python 把一串假的 stream-json 事件丟進 `stream-view.py <暫存>/x.jsonl`，檢查 `x.log` 存在、內容等於 stdout、含最後結果與 `fac-blocked:` 行 |
| 寫 `.log` 失敗不影響結束碼 | 同一組測試，把 `.log` 路徑指到不存在的目錄（`.jsonl` 在別處），結束碼只由工人結果決定，stderr 有警告 |
| `run-worker.sh` 建檔 | 看得到的完成狀態寫在 tasks；真正起容器要驗證站與廠主在重建映像後看一輪實際的 `.log` |
| `--rm`、權限、`.jsonl` | 不動，審查看 diff：`docker run` 那一段與 `tools.json` 沒有變更 |

## 10. Integration & Migration Notes

1. 先合併第 1 塊與第 2 塊（兩者互不依賴）。
2. **合併之後，廠主重建工人映像**（`.factory/worker/Dockerfile` 的 `COPY stream-view.py`）。沒重建前，容器裡的工人還是舊版：本機跑的有 `.log`，容器裡的沒有，只有第 2 塊建的空檔。這一步實作站做不到，不排進子任務。
3. 舊的 `.factory/runs/` 檔案不動，不補存。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 遮蔽只認已知樣式 | 不在 `mask.ts` 的憑證遮不到。這是跟 `mask.ts` 一樣的第二道防線，這一筆不擴大 |
| 兩份樣式靠測試對齊 | `mask.ts` 加新樣式時，若忘了加輸入集，測試只靠「樣式數」那一條擋 |
| 2,000 字不是硬上限 | 加上截斷標記後會略多，「約」2,000 字 |
| 檔案會繼續長 | 廠主選不清；已知，另開任務 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.4、R1.5、R1.6 | 6.1 存 `.log`，6.2 預先建檔，第 8 節三條路徑 |
| R1.2 | 第 4 節：路徑由 `.jsonl` 推出 |
| R1.3、R1.10 | 6.1 `say`：同一字串印與存 |
| R1.7、R1.8 | 6.1 邊界條件：每行 `flush` |
| R1.9、R4.1、R4.2、R4.4 | 6.2：不動 `docker run`、權限、結束碼、`fac-blocked:` |
| R2.1、R2.2、R2.3 | 6.1 `mask` |
| R2.4 | 6.1 `say` 與結果文字都經 `mask` |
| R2.5 | 6.1 `mask` 整則訊息、換行規則 |
| R2.6 | 6.3 一致性測試 |
| R3.1、R3.2、R3.3 | 6.1 `ERR_MAX`、`short` |
| R3.4 | 6.1 `short` 先遮再截；6.3 另兩條 |
| R3.5、R4.5 | 6.1 `keep()` 不動 |
| R4.3 | 6.1 與 6.2 的警告 |
| R4.6 | 第 5 節：`.gitignore` 不改 |
| R4.7、R4.8 | 6.3 在 `npm test` 內；沒有改控制台 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1–1.8、R1.10、R2.1–2.5、R3.1–3.5、R4.3、R4.5 |
| 6.2 | R1.1、R1.9、R4.1–4.4、R4.6 |
| 6.3 | R2.6、R3.4、R4.8 |
