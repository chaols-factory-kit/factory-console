# 技術設計 — test-speed

## 1. Overview

整套測試在工人機器上跑不完，原因集中在兩處：種子資料檢查的測試一案例一程序加整份複製，範例資料來源每讀一筆就複製整份。先修這兩處，再處理名單上單一太慢的測試，最後重量。不新增功能，不改使用者看得到的行為。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 檢查腳本改成可直接呼叫的函式，測試在同一個程序內跑 | 放寬任何測試逾時 |
| 範例資料來源只複製要回傳的那一筆 | 拿掉廠主同意以外的測試 |
| 九組慢測試各依任務列的方式處理 | 在 CI 加慢測試門檻 |
| 重量並列出仍超過 1 秒的 | 新增 `seed-verify.mjs` 的檢查（#1501） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| B1 | 種子檢查可直接呼叫 | `scripts/seed-verify.mjs` 拆成函式加命令列外殼；測試改成同程序呼叫，不複製整份 `seed/` |
| B2 | 範例資料讀取 | `src/server/source/seed.ts` 的複製改成只複製回傳的那一筆 |
| B3 | 單一慢測試 | 九組測試依任務列處理；不含 B1、B2 已涵蓋的檔案 |
| B4 | 重量 | 重量整套，PR 內文列出仍超過 1 秒的測試 |

順序：B1、B2 互不相依，可並行；B3 在 B2 之後（範例資料測試先變快，量到的秒數才準）；B4 最後。

## 4. Architecture

沒有新元件。B1 把腳本分成「檢查」與「命令列外殼」兩層：檢查層收目錄、回結果；外殼層讀 `process.argv`、印出、設結束碼。B2 只動一個內部函式的複製範圍。B3 只動測試檔。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `scripts/seed-verify.mjs` | 改：檢查包成匯出的函式，命令列外殼保留 | B1 |
| `scripts/seed-verify.test.mjs` | 改：同程序呼叫；造改壞的 seed 時只覆寫用到的檔案 | B1 |
| `src/server/source/seed.ts` | 改：`readJson`、`getTimeline`、`getRelations` 的複製範圍 | B2 |
| `src/server/source/seed.test.ts` | 改：delayMs 測試只讀 3 筆；補一個「改了回傳值不影響下次」的測試（若尚無） | B2、B3 |
| `src/web/detail/detail.test.tsx` | 改：兩欄測試每種狀態一筆；拿掉「頂端沒有決定 →」那一個 | B3 |
| `src/web/poll/App.pages.test.tsx` | 改：「沒有 POST」併入流程相近的測試 | B3 |
| `src/web/specs/annotate/annotate.test.tsx` | 改：30 筆改 5 筆 | B3 |
| `src/web/notify/Bell.test.tsx` | 改：捲動步距加大 | B3 |
| `src/web/poll/App.poll.test.tsx` | 改：真的等待換成假時間 | B3 |

`App.gate.test.tsx` 與 `home-request-budget.test.tsx` 留著不動，不列入。

## 6. Components & Interfaces

### 6.1 種子檢查函式（B1，Full Block）

| 項目 | 規格 |
|---|---|
| 匯出 | `verifySeed(seedDir: string): { problems: string[]; report: string[] }`。`problems` 是現在印到 stderr 的每一行（不含「seed 缺：」前綴由外殼加）；`report` 是通過時印到 stdout 的每一行 |
| 副作用 | 函式內不呼叫 `process.exit`、不讀 `process.argv`、不印。模組層級不再放檢查（現在是頂層程式碼，`root`、`seed`、`problems` 都要移進函式） |
| 外殼 | 只在被當成命令列執行時才跑：讀 `process.argv[2]`（預設 `seed/`），呼叫函式，`problems` 非空就逐行印「seed 缺：…」到 stderr 並以 1 結束，否則逐行印 `report`。**stdout、stderr、結束碼與改動前逐字相同** |
| 判斷是不是命令列執行 | 比對 `import.meta.url` 與 `process.argv[1]` 的檔案路徑 |
| 狀態隔離 | 同一程序呼叫多次，結果互不影響：不留模組層級的可變狀態 |

測試造改壞的 seed：

| 項目 | 規格 |
|---|---|
| 做法 | 建一個暫存目錄，**只放用到的那一條路徑**：改壞的檔案寫真內容，其餘每一層目錄的其他項目用符號連結指回真的 `seed/` |
| 為什麼不複製 | 整份複製加另開程序是慢的原因（Requirement 1 第 4 條） |
| 讀取行為 | `existsSync`、`readdirSync`、`readFileSync` 都會跟著符號連結，檢查的結果與複製版相同 |
| 清理 | 每個案例結束刪暫存目錄；刪的時候不跟進符號連結（`rmSync` 的 `recursive` 不會刪連結指向的內容） |
| 案例 | 全部保留，斷言文字不改 |
| 輸出一致 | 另留一個案例以子程序跑一次真的 `seed/`，斷言 stdout、stderr、結束碼（Requirement 1 第 3 條） |

### 6.2 範例資料讀取（B2，Full Block）

| 項目 | 規格 |
|---|---|
| `readJson` | 回快取的原物件，**不複製**。改名或加註明「回傳值不可改」 |
| 複製的位置 | 每一個把資料交給呼叫端的地方：`listTasks`、`listOpenTasks`、`getTask`、`listHiddenTasks`、`listPulls`、`getPull`、`getTimeline`、`getRelations` 以及 `merge-queue` 那一支。各自只複製回傳的那一筆（或那一組筆），用 `structuredClone` |
| `getTimeline`、`getRelations` | 現在先 `issues()`（複製整份）再 `find`。改成 `find` 在未複製的陣列上，找到之後只複製那一筆的 `timeline`。`getRelations` 回的是新建物件，裡面的數字陣列本來就是 `filter` 出來的新陣列，不用再複製 |
| `listTasks` 這類 | 先在未複製的陣列上 `filter`，`toRef` 會產生新物件，但 `labels` 等巢狀欄位要複製，不然共用到快取 |
| 邊界 | 呼叫端改回傳值，不影響快取，也不影響下一個呼叫端（Requirement 2 第 3 條）。測試：取一次，改它，再取一次，兩次不同 |

### 6.3 單一慢測試（B3，Summary Only）

逐檔照任務列處理，各檔案內部怎麼改由實作站決定。三條底線：

1. 「沒有 POST」的斷言仍在（併入之後測試名稱或註解要指出）。
2. 拿掉的只有廠主同意的那一個。
3. 不改任何逾時設定。

### 6.4 重量（B4，Summary Only）

跑整套並逐檔記錄測試秒數（vitest 的 reporter 有每個測試的時間）。PR 內文一張表：測試、秒數、在測什麼、建議。這一筆不再改它們。

## 7. Data Models

沒有改動。

## 8. System Flows

**被叫的頻率 × 一次的成本**

| 地方 | 多久一次 | 一次做多少事 |
|---|---|---|
| 範例資料來源的每一個讀取 | 預覽畫面每次輪詢，約每次請求各一次 | 改動前：複製整份 `issues.json`（含所有任務的時間線）；改動後：只複製回傳的那一筆 |
| `verifySeed` | 只在 `npm run seed:verify` 與測試時 | 讀 `seed/` 一次 |

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 檢查函式與命令列一致 | 子程序跑真的 `seed/` 一次，比對輸出（1.3） |
| 案例都留 | 改動前後 `it` 的數量相同；實作站在 PR 內文寫兩個數字 |
| 複製範圍 | 範例資料的單元測試：改回傳值不影響下次（2.3） |
| 用範例資料的測試全過 | 現有的 125 個，改動後仍全過（2.4） |
| 沒有放寬逾時 | `git diff` 沒有出現新的 `timeout`／`testTimeout` 數值變大 |
| 整套在上限內 | B4 的重量；工人機器 10 分鐘內跑完 |

這一筆不新增請求預算測試：它沒有新增輪詢、計時器或每次請求都跑的路由。

## 10. Integration & Migration Notes

先合 B1、B2（可並行），再 B3，再 B4。B4 的重量結果寫在 B4 子任務的 PR 內文。

## 跟別的規格重疊

| 編號 | 重疊 | 怎麼辦 |
|---|---|---|
| #1430 | 不是，只是改同一個檔案（`src/server/source/seed.ts`）。它加 `docs/update-log/` 的樹篩選，這一筆只改複製範圍 | 不用等 |
| #1483 | 不是，只是改同一個檔案（`scripts/seed-verify.mjs`、`scripts/seed-verify.test.mjs`）。它加變化檔與檢查，這一筆改函式化與測試方式 | 不用等；後合併的一邊在最新的檔案上重做 |
| #1501 | 也改 `scripts/seed-verify.mjs`，加新的檢查 | 不用等：這一筆改的是函式化與外殼，#1501 加的是檢查本身，不是同一個東西。哪一邊後合併，就在最新的檔案上重做，衝突要手動解 |

## 11. Open Questions / Risks

- 符號連結在工人的 container 與 CI 上都能用；若某環境不允許，退回只複製被改的那一個子目錄，不複製整份。
- `seed-verify.mjs` 約 1800 行頂層程式碼，包成函式時容易漏掉某個頂層變數。要靠「真的 `seed/` 通過」與全部案例的失敗訊息不變來擋。
- #1501 衝突見第 10 節。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 | 6.1 匯出與測試同程序呼叫 |
| 1.2 | 6.1 案例全部保留 |
| 1.3 | 6.1 外殼逐字相同、子程序案例 |
| 1.4 | 6.1 符號連結只覆寫用到的路徑 |
| 2.1 | 6.2 `readJson` 不複製 |
| 2.2 | 6.2 `getTimeline`、`getRelations` |
| 2.3 | 6.2 邊界、複製在交出去的地方 |
| 2.4 | 9 範例資料測試全過 |
| 3.1–3.8 | 6.3（B3），檔案見第 5 節 |
| 3.9 | 6.3 底線 3、9 沒有放寬逾時 |
| 4.1–4.4 | 6.4（B4）、9 整套在上限內 |
