# 技術設計 — mobile-diff-gate

## 1. Overview

改 `specs/mobile-gates/` 已做出來的兩個手機畫面（審查、驗證）。難撤銷 × 大範圍與還沒分級，原本不渲染「看過了」與「合併 PR」，只寫說明與連結。這一筆改成：畫面顯示完整 diff，一個檔案一個檔案讀，每個檔案標成讀過之後，這兩顆按鈕才出現可以按的狀態；合併再多勾「我認帳」。

server 不改。diff 用現成的 `GET /api/pulls/:n/diff`，放行用現成的 `/reviewed` 與 `/merge`。讀過的記號只存在瀏覽器分頁的 `sessionStorage`，不送出（`SPEC.md` 不變量 4：控制台不存狀態）。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 手機讀得完整 diff；沒讀完停用放行並說還有幾個；記號跟 head sha 綁；合併多一次「我認帳」 |
| Non-Goals | 其他三格要不要讀完、一鍵全標、server 驗證讀過、行內評論與搜尋、電腦版（理由見 requirements 的「不包含」） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 讀 diff 的共用零件 | 解析 diff、讀過記號、一個 PR 的 diff 讀取與展開畫面、判斷函式改名、畫面頂端的說明換字 |
| 2 | 審查畫面接上 | 「看過了」改成讀完才可按；`seen` 多比 head sha |
| 3 | 驗證畫面接上 | 「合併 PR」改成讀完才可按；`important` 以外，這兩格也要「我認帳」 |

順序：1 先。2 與 3 各自等 1，彼此獨立。

## 4. Architecture

```mermaid
flowchart LR
  RV[審查畫面] --> H[useDiffReads]
  VF[驗證畫面] --> H
  H --> D[GET /api/pulls/:n/diff]
  H --> S[sessionStorage 記號]
  H --> R[MobileDiffReader]
  RV --> A1[POST /api/tasks/:n/reviewed]
  VF --> A2[POST /api/pulls/:n/merge]
```

| 節點 | 說明 |
|---|---|
| `useDiffReads` | 一個畫面一次：每個開著的 PR 各讀一次 diff，並管讀過記號。只在 `needsDiffRead(task)` 為真時才讀 |
| `MobileDiffReader` | 一個 PR 的檔案清單與展開的 diff。純畫面 |
| `sessionStorage` | 只放「PR 編號、head sha、路徑」的鍵，值是旗標。不放憑證，不送出 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/mobile/diffFiles.ts` | 新增：`parseDiff`，見 6.1 | 1 |
| `src/web/mobile/useDiffReads.ts` | 新增：見 6.1 | 1 |
| `src/web/mobile/MobileDiffReader.tsx` | 新增：見 6.1 | 1 |
| `src/web/mobile/gateRules.ts` | `handsOffToDesktop` 改名 `needsDiffRead`，真值表不變 | 1 |
| `src/web/mobile/MobileGateHead.tsx` | 說明換成「要讀完 diff 才能放行」，連結保留，拿掉「回電腦做」 | 1 |
| `src/web/mobile/MobileReview.tsx` | 只換 `needsDiffRead` 的名字（塊 1）；接上讀 diff（塊 2） | 1、2 |
| `src/web/mobile/MobileVerify.tsx` | 同上（塊 1 換名，塊 3 接上） | 1、3 |
| `src/web/mobile/mobile.css` | 加讀 diff 的樣式；塊 2、3 各加自己畫面的樣式區段 | 1、2、3 |

`MobileReview.tsx`、`MobileVerify.tsx` 與 `mobile.css` 多塊都碰：塊 1 只換名字與放自己的樣式區段，塊 2、3 在它之後各自只動自己那個畫面。`pathsOfDiff` 與 `ChangedFiles`（`MobileReview.tsx` 現有的「改動檔案」收起區）在塊 2 被取代：`needsDiffRead` 為真時畫面用 `MobileDiffReader`，為假時照舊。

## 6. Components & Interfaces

### 6.1 讀 diff 的共用零件（Full Block）

**`parseDiff(text): DiffFile[]`**（純函式）

| 輸出欄位 | 取得方式 |
|---|---|
| `path` | `diff --git a/<路徑> b/<路徑>` 那一行的 b 側，與現有 `pathsOfDiff` 同一個 regex |
| `lines` | 該檔案的行，每行 `{ kind: "add" \| "del" \| "ctx" \| "hunk" \| "meta", text }`。`kind` 由第一個字元定：`+`、`-`、空白、`@@`，其餘（`index`、`---`、`+++`、`rename`、`Binary files`）是 `meta` |
| `readable` | 有至少一行 `hunk` 才是 true。二進位檔、只改名、只改權限沒有 `@@`，是 false |

邊界：`diff --git` 之前的字丟掉；沒有任何 `diff --git` 回空陣列；`+++`、`---` 開頭的行是 `meta`，不算新增刪除；Windows 換行也處理。

**`useDiffReads(task, enabled)`**

| 回傳（每個開著的 PR） | 在畫面這一側從哪來 |
|---|---|
| `state` | `idle`、`loading`、`ok`（帶 `DiffFile[]`）、`fail`（帶原因）。進畫面時 `enabled` 才請求，每個 PR 一次，不輪詢，不因任務重讀而重打 |
| `read(path)` | 記憶體裡的一個 `Set`，初始值從 `sessionStorage` 讀 |
| `toggle(path)` | 讀過變未讀、未讀變讀過。寫入 `sessionStorage` |
| `unread` | `ok` 時是檔案數減已讀數；沒有檔案是 0（R1.8）；其餘狀態是 null |
| `headChanged` | `PullRequest.head_sha` 與載入時記下的不同 |

總結：`unreadTotal`（各 PR 加總，任何一個 PR 不是 `ok` 就是 null）與 `ready`（全部 `ok` 且 `unreadTotal === 0` 且沒有 `headChanged`）。放行畫面只看 `ready`。

| 規則 | 做法 |
|---|---|
| 鍵 | `mdg:<PR 編號>:<head sha>:<路徑>`，值 `"1"`。head sha 是目前 PR 的 `head_sha`，所以 sha 變了舊記號自然讀不到（R3.3） |
| 新 commit | `headChanged` 為真：全部當未讀、畫面寫「PR 有新的 commit，要重讀」、`toggle` 與放行都停用，請重新整理（R3.3、R3.7）。重新整理後以新 sha 重新開始 |
| `sessionStorage` 不能用 | 讀寫都包在 try 裡；失敗就只用記憶體的 `Set`，不報錯。這時重新整理就全部重讀，不因此放行（R3.5） |
| 憑證 | 這一塊不碰任何憑證，也不呼叫 `sendAction`（R3.6） |
| 一次標多個 | 只有 `toggle(單一路徑)`。介面上沒有收陣列的函式（R2.6，不變量 5） |

**`MobileDiffReader`（畫面）**

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 進度「已讀 N／共 M」 | `useDiffReads` 該 PR 的 `state` 與 `read` |
| 檔案列 | `DiffFile.path`，一列一個，文字加「已讀／未讀」；預設收起（R1.3）；列高不低於 48px；長檔名折行 |
| 展開的 diff | `DiffFile.lines`，每行一個文字節點（不用 `dangerouslySetInnerHTML`，R1.5），等寬、長行折行；新增、刪除用顏色加 `+`、`−` |
| 沒有可讀文字 | `readable === false` 展開寫「這個檔案沒有可讀的文字」，仍有標記按鈕（R1.6） |
| 標成讀過按鈕 | 在該檔案 diff 最後面，文字依狀態「標成讀過」或「改回未讀」（R3.4） |
| 讀不到 | `fail` 寫「讀取失敗：原因」加連到 `https://github.com/${repo}/pull/${n}/files`，不畫成空狀態（R1.7） |
| 沒有改動的檔案 | `ok` 且 0 個檔案：寫「沒有改動的檔案」，視為讀完（R1.8） |

### 6.2 審查畫面接上（Full Block：它放行任務）

| 項目 | 說明 |
|---|---|
| 判斷 | `needsDiffRead(task)` 為真時用 `MobileDiffReader` 取代 `ChangedFiles`；為假時照舊（R2.8） |
| 「看過了」 | 現有條件 `needsReviewed(...)` 與風險說明讀得到，把 `!handsOffToDesktop` 換成：不是 `needsDiffRead`，或 `ready`。`needsDiffRead` 為真時顯示按鈕，`ready` 為假就停用並寫「還有 N 個檔案沒讀」，N 是 `unreadTotal`；N 是 null 時寫原因（讀取中、讀不到） |
| 沒分級 | 頂端與按鈕旁寫「還沒分級」，照難撤銷 × 大範圍（R2.4）。現有 `MobileGateHead` 已寫，沿用 |
| 過期 | 現有 `stale`（標籤不同）再加 `headChanged`；任一為真都不送，寫「畫面已過期，請重新整理」（R3.7）。`seen` 還是狀態標籤，server 不改 |
| 評論與退回 | 不看 `ready`，維持現狀（R2.9） |
| 送出中 | 現有 `anyBusy` 停用「看過了」、評論與退回；標成讀過按鈕不停用（R4.3） |
| 一個送出 | 仍是 `/api/tasks/:n/reviewed` 一個 POST（R4.1） |

### 6.3 驗證畫面接上（Full Block：它合併 PR）

| 項目 | 說明 |
|---|---|
| 判斷 | 同 6.2 |
| 「合併 PR」 | 現有 `mergeable` 的 `!off` 換成：不是 `needsDiffRead`，或（該 PR 讀完且沒有 `headChanged`）。停用的條件在現有 `blockers` 之外加讀沒完，寫「還有 N 個檔案沒讀」，N 是那個 PR 的 `unread`（R2.3）。多個 PR 時各 PR 各看自己的 diff（R2.2） |
| 條件 | 有證據、CI 不是失敗、已有審查標籤，由現有 `canMerge`、`mergeBlockers` 把關，不重寫（R4.2） |
| 「我認帳」 | `needsAccountable(task)` 之外，`needsDiffRead(task)` 也要（R2.5）。判斷寫在 `gateRules.ts` 的一個函式 `needsAck(task)`，驗證畫面只呼叫它；`needsAccountable` 本身不改，避免動到 `important` 的既有測試 |
| 確認、佇列、多個 PR | 沿用：按「合併 PR」先出確認，「確定合併」恰一次，一次只開一個確認（R4.3） |
| 送出中 | 現有 `locked` 停用合併與退回；標成讀過不停用 |
| head sha | `/merge` body 的 `headSha` 是畫面載入時的那一版，server 的 `mergePull` 重驗，不同回 `STALE`（既有）。畫面另有 `headChanged` 擋在前面 |

### 6.4 判斷函式（Summary Only）

`needsDiffRead`（原 `handsOffToDesktop`）與新的 `needsAck` 都放 `gateRules.ts`。`needsAck` = `needsAccountable(task) || needsDiffRead(task)`。格是 null 與 `major` 都走 `needsDiffRead`。

## 7. Data Models

不新增共用型別，server 不改。前端本地型別：`DiffFile`、`DiffLine`（在 `diffFiles.ts`）。記號鍵見 6.1。

## 8. System Flows

審查：廠主進審查畫面 → 讀風險說明 → 一個檔案一個檔案展開讀、標成讀過 → 全部讀過 → 「看過了」可按 → `POST /reviewed`（帶 `seen`）。

驗證：進驗證畫面 → 看證據 → 讀 diff 並標記 → 「合併 PR」可按 → 確認區勾「我認帳」→ 「確定合併」→ `POST /merge`。

頻率與成本（4.6）：

| 路徑 | 多久一次 | 一次做多少事 |
|---|---|---|
| 讀 diff | 進畫面一次，每個開著的 PR 各一次，不輪詢 | 讀並解析整份 diff。前端只解析一次，存在 state |
| 任務重讀（`onMobileLive`，既有） | 沿用手機首頁同一條，不新增計時器 | 既有；`useDiffReads` 的 effect 依賴 PR 編號，不依賴任務物件，所以不會重打 diff |
| 展開一個檔案 | 廠主按一次 | 只畫那一個檔案的行 |
| 標記 | 廠主按一次 | 一次 `sessionStorage` 寫入 |

大 diff：收起時不畫行；展開時一個檔案的行全部畫出（不能截斷，否則「逐行讀」不成立）。這是已知的成本，列在第 11 節。

## 9. Testing Strategy

| 範圍 | 測試 |
|---|---|
| `parseDiff` | 一般修改、新增檔案、刪除檔案、只改名、二進位、只改權限、`+++`/`---` 不算新增刪除、空字串、含 `<script>` 的行原樣保留、CRLF |
| `useDiffReads` | 進畫面每個 PR 一次請求；任務重讀不重打；`toggle` 讀過再改回；同一 sha 重掛載保留記號；sha 變了全部未讀；`sessionStorage` 丟例外時不報錯、只在記憶體；沒有改動的檔案 `ready`；任一 PR 讀不到 `ready` 為假；沒有一次標多個的介面 |
| 讀 diff 畫面 | 預設全收起；展開才有行；新增刪除有符號；惡意字串顯示成文字（無 HTML 節點）；沒有文字內容的檔案寫說明且可標記；讀失敗寫原因與連結，不是空狀態；列與按鈕 `min-height: 48px`（讀 `mobile.css`） |
| 審查畫面 | `major` 與沒分級：「看過了」存在、未讀完停用並寫「還有 N 個檔案沒讀」，讀完可按，body 帶 `seen`；沒分級寫「還沒分級」；新 commit：全部未讀、不送、寫要重讀；評論與退回在沒讀完時照常；`normal`、`notice`、`important` 與現在一樣，不出現讀 diff |
| 驗證畫面 | `major` 與沒分級：「合併 PR」停用到讀完；讀完後條件仍要有證據、CI、審查標籤；確認區要勾「我認帳」才能按「確定合併」；`important` 同樣勾；`normal`、`notice` 不勾；送出恰一次；兩個 PR 各自的 diff 各自擋 |
| 判斷函式 | `needsDiffRead`、`needsAck` 各格真假表；舊的 `needsAccountable` 既有測試不改 |
| 請求預算 | 兩個畫面閒置，假計時器推進 60 秒，`/diff` 每個 PR 只有進畫面那一次，任何 POST 零次。跑在 `npm test` 裡 |
| 憑證 | `sessionStorage` 的鍵與值不含 token 字樣；前端沒有新的 `fetch` 帶憑證（`npm run check:secrets` 照舊） |

驗證站證據：手機寬度下，`major` 的審查畫面讀完每個檔案後按「看過了」；`major` 的驗證畫面讀完、勾「我認帳」、確認合併；沒讀完時停用的樣子；PR 有新 commit 的樣子；檔案數 0 與 40。實作站只寫上面測試看得到的那一半。

## 10. Integration & Migration Notes

先塊 1，再塊 2 與塊 3（可並行）。塊 1 合併之後、塊 2、3 之前，畫面頂端的說明已經寫「讀完 diff 才能放行」，但按鈕還沒出現，所以三塊要緊接著做。塊 1 的合併檢查：改名與測試更新都在同一塊，CI 仍綠。沒有資料搬移，沒有新環境變數，server 不動。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 標成讀過擋的是誤觸，不是有意繞過 | 前端旗標，使用者開 devtools 可改 `sessionStorage`。requirements 已寫明，電腦版與 GitHub 本來就放得了行 |
| 大 diff 一個檔案幾千行 | 展開全畫，手機可能卡。不截斷（會破壞逐行讀）。猜錯了要改的是 `MobileDiffReader` 的畫法（例如分段），不影響規則。請求預算與解析成本寫在第 8 節 |
| 路徑含空白的檔名 | `diff --git a/x y b/x y` 的 regex 有歧義。沿用現有 `pathsOfDiff` 的取法，rename 時 b 側是新名 |
| diff 被 GitHub 截斷 | 若 `reader.getDiff` 對超大 PR 回不完整的文字，畫面無從得知。列為待確認：實作站讀 `getDiff` 的來源，若有上限就在畫面寫出「diff 可能不完整」，並不得算讀完。這一點不確定，所以不寫成完成狀態 |
| 預覽初始資料 | 驗證站要 `major` 與沒分級各一筆待決定任務、PR 的 diff 有多個檔案。沒有就在驗證站停下來回報，不在這一筆改 seed |
| 沒有逐行驗證 | 「讀過」是廠主按的，系統不知道有沒有真的讀。這是規則的本質，不是缺陷 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 列檔案與進度 | 6.1 `MobileDiffReader` |
| R1.2 展開看完整 diff | 6.1 `parseDiff`、`MobileDiffReader` |
| R1.3 預設收起 | 6.1 `MobileDiffReader` |
| R1.4 每個 PR 只請求一次 | 6.1 `useDiffReads`、第 8 節 |
| R1.5 當文字 | 6.1 `MobileDiffReader` |
| R1.6 沒有文字內容 | 6.1 `parseDiff.readable`、`MobileDiffReader` |
| R1.7 讀不到 | 6.1 `MobileDiffReader` |
| R1.8 沒有改動的檔案 | 6.1 `useDiffReads.unread`、`MobileDiffReader` |
| R2.1 看過了 | 6.2 |
| R2.2 合併 PR | 6.3 |
| R2.3 還有 N 個沒讀 | 6.2、6.3 |
| R2.4 還沒分級 | 6.2、6.3 |
| R2.5 我認帳 | 6.3、6.4 `needsAck` |
| R2.6 沒有一次標多個 | 6.1 `toggle` |
| R2.7 說明與連結 | 6.1 `MobileGateHead` 換字（塊 1 檔案表） |
| R2.8 其他三格不變 | 6.2、6.3 判斷、6.4 |
| R2.9 評論與退回不受影響 | 6.2 |
| R3.1 存 `sessionStorage` | 6.1 `useDiffReads` 規則表 |
| R3.2 回來保留 | 6.1 規則表（鍵含 head sha） |
| R3.3 新 commit 全部未讀 | 6.1 規則表 |
| R3.4 再按變回未讀 | 6.1 `toggle` |
| R3.5 `sessionStorage` 不能用 | 6.1 規則表 |
| R3.6 不存憑證不送出 | 6.1 規則表 |
| R3.7 head sha 變了不送 | 6.2 過期、6.3 head sha |
| R4.1 守 mobile-gates R5 | 6.2、6.3（沿用 `sendAction` 與既有路由） |
| R4.2 同一組合併檢查 | 6.3 條件 |
| R4.3 送出中 | 6.2、6.3 送出中 |

每塊都對得到驗收條件：塊 1 對 R1.\*、R2.6、R2.7、R3.1 到 R3.6；塊 2 對 R2.1、R2.3、R2.4、R2.8、R2.9、R3.7；塊 3 對 R2.2、R2.5、R4.2。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2167（`specs/answer-choice-controls/`） | 不是，只是改同一個檔案（`src/web/mobile/mobile.css`）。它加手機卡片的樣式，這一筆加讀 diff 的樣式，各自一個區段，不是同一個東西 | 不用等 |
| #2175、#2174 | 不是，它們的檔案清單不含這一筆的檔案（`mobile.css` 可能同改） | 不用等 |
| `specs/mobile-gates/`（已 done） | 不是，那一份已上線，這一筆只改它做出來的 `MobileReview.tsx`、`MobileVerify.tsx`、`MobileGateHead.tsx`、`gateRules.ts` | 不用等 |
| `specs/loading-skeleton-all/`（已 done） | 不是，已完成 | 不用等 |
