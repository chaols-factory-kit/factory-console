# 設計文件 — comment-station-attribution

## 1. Overview

留言歸站（`src/server/line/comments.ts` 的 `attributeComments`）現在只看留言當下的狀態標籤。改成三層：第 1 層站名註記，第 2 層工人執行期間（含內文寫到的 skill 名），第 3 層照舊的時間推定。PR 上風險說明與證據標題的規則排在三層之前，不變。

期間的資料不用多讀：`deriveLine` 已經拿到這一次請求讀好的 `TraceIndex`，`traces.get(任務, 站)` 回的每一輪有 `started_at` 與 `duration_ms`。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 三層歸站，命中第 1、2 層不標推定 | 加註記（腳手架 #311，共用零件） |
| 對帳測試與請求預算測試 | 改畫面、改「推定」標記的樣子 |
| 不多讀檔、不多打 GitHub | 補標舊留言（控制台只讀） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| B1 歸站規則 | `comments.ts`：註記解析、期間比對、內文 skill 比對、三層順序 |
| B2 接線 | `derive.ts` 把各站各輪的期間交給 B1。`LineInput` 不變 |
| B3 對帳與預算測試 | #2327、#2329 真實時間線樣本，對帳測試，讀檔次數預算測試 |

B2 依賴 B1 的新簽名，B3 依賴 B1、B2。

## 4. Architecture

```mermaid
flowchart LR
  T[TraceIndex] --> D[deriveLine]
  TL[timeline] --> D
  D -->|periods, chain, account| A[attributeComments]
  A --> C[Comment 含 station 與 presumed]
```

| 項目 | 說明 |
|---|---|
| 判斷順序 | PR 標題規則 → 第 1 層註記 → 第 2 層期間 → 第 2 層內文 skill → 第 3 層標籤時間 |
| 純函式 | `attributeComments` 仍是純函式，不讀檔、不打請求 |
| 帳號 | 第 1、2 層都要 `account` 非 null 且等於留言者，否則跳到第 3 層 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/line/comments.ts` | 改：加 `StationPeriod`、註記解析、期間比對、內文比對 | B1 |
| `src/server/line/comments.test.ts` | 改：每條驗收條件一個案例 | B1 |
| `src/server/line/derive.ts` | 改：由 `input.traces` 組期間，傳進 `attributeComments` | B2 |
| `src/server/line/derive.test.ts` | 改：接線案例 | B2 |
| `src/server/line/comment-reconcile.test.ts` | 新增：對帳測試 | B3 |
| `src/server/line/fixtures/comment-timeline-2327.json` | 新增：樣本 | B3 |
| `src/server/line/fixtures/comment-timeline-2329.json` | 新增：樣本 | B3 |
| `src/server/line/comment-budget.test.ts` | 新增：讀檔次數預算 | B3 |

## 6. Components & Interfaces

### 6.1 B1 歸站規則（Full Block）

型別：

| 名稱 | 形狀 |
|---|---|
| `StationPeriod` | `{ station: Station; start: number; end: number }`，毫秒時間戳。`end` 已加 30 秒 |
| `PERIOD_GRACE_MS` | 常數 `30_000`。猜錯了只改這一個數字 |
| `attributeComments` | 新增第五個參數 `periods: StationPeriod[]`，其他不變 |

規則：

| 規則 | 細節 |
|---|---|
| 註記 | 只看第一行，整行要完全符合 `<!-- fac-station: <值> -->`（前後空白容許）。值用 `stationOfSkill` 對站，`fac-intake` 歸分辨。對不到、不在第一行、非設定帳號，一律當作沒有 |
| 期間 | `start <= 留言時間 <= end`。落進的期間屬於不同站（兩個以上）就放棄這一層。同一站的重疊期間算同一站 |
| 沒有結束時間 | `duration_ms` 為 null 的輪，B2 不產出期間，B1 不用處理 |
| 內文 skill | 沒落進任何期間才用。在內文找七個站的 skill 名稱（`STATION_SKILL` 的值），邊界用「前後不是字母、數字、連字號」避免 `fac-review` 吃進 `fac-review-clean`。恰好一個站才歸；兩個以上放棄。只認 `STATION_SKILL`，不認 `fac-intake` 與其他 `fac-` 標籤 |
| 輸出 | 命中第 1、2 層：`presumed: false`。其餘維持現在的 `presumed: true`。`impersonated`、`from_account` 的算法不動 |

邊界條件：

| 情況 | 結果 |
|---|---|
| 沒有留言 | 回空陣列 |
| `account` 是 null | 第 1、2 層全跳過 |
| 時間字串壞掉（`Date.parse` 為 NaN） | 跳過第 2 層，走第 3 層，與現在一致 |
| PR 上標題對、帳號對 | 仍先歸審查或驗證，不看三層 |

### 6.2 B2 接線（Summary Only）

`deriveLine` 對七站各呼叫一次 `input.traces.get(task.number, station)`（它本來就為 `trace` 欄位這樣呼叫），把每一輪的 `started_at` 與 `duration_ms` 轉成 `StationPeriod`，`duration_ms` 為 null 的略過。把這七次結果留住，下面 `stations` 那段重用，不再多查一次。

### 6.3 B3 對帳與預算測試（Full Block）

| 項目 | 內容 |
|---|---|
| 樣本 | 兩個 JSON：標籤事件、留言時間與帳號、各站每一輪的開始時間、長度、工具呼叫（含 `gh issue comment` 是否成功）。取自 #2327、#2329 的真實時間線，帳號與內文可以去識別，時間不改 |
| 對帳 | 對每一站：動作紀錄有成功的 `gh issue comment`，`deriveLine` 後該站的 `comments` 至少一則。被擋（`denied`）或失敗（`failed`）的不計 |
| 防退化 | 另一個案例：把 `periods` 傳空陣列（等於只看標籤時間），#2327 的分辨站必須失敗，證明測試抓得到原本的錯 |
| 預算 | 注入計數的 `ReadTraceFile`（`createTraceIndexCache` 已支援），跑一次 `deriveLine` 前後的讀檔次數必須相同；`attributeComments` 不接受任何讀檔函式，型別上就讀不了 |

## 7. Data Models

沒有新資料。`Comment`（`station`、`presumed`、`impersonated`、`from_account`）不變，所以畫面、API、`shared/model.ts` 都不動。

| 資料 | 來源 |
|---|---|
| 期間的開始與長度 | 既有 `RoundRead.started_at`、`RoundRead.duration_ms`（`traces.ts`） |
| 留言的帳號、時間、內文 | 既有 `RawComment` |
| 設定帳號 | 既有 `LineInput.account` |

## 8. System Flows

一次任務頁請求：`deriveLine` 組期間（七次記憶體查詢）→ 每則留言走判斷順序 → 輸出。

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `attributeComments` | 每次任務頁或列表請求每筆任務一次，沿用現有的輪詢節奏 | 純記憶體：留言數 × 期間數的比對，留言與輪數都是幾十的量級 |
| 期間組裝 | 同上 | 七次 `traces.get` 查 Map，不讀檔 |

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `comments.test.ts` | Requirement 1、2、3 每一條驗收條件各一個案例，含：註記不在第一行、帳號不對、值是 `dispatch`、`fac-intake`、兩站期間重疊、30 秒邊界（剛好與多 1 毫秒）、內文 `fac-review-clean` 不算 `fac-review` |
| `derive.test.ts` | 接線：有輪次時留言歸到那一站，沒有輪次時照舊 |
| `comment-reconcile.test.ts` | Requirement 4 |
| `comment-budget.test.ts` | Requirement 5。**請求預算：** 測試數讀檔次數，歸站前後相同；GitHub 請求本來就由呼叫端傳進 timeline，`attributeComments` 沒有網路依賴，由簽名保證。它們跑在 `checks.json` 的 `commands.test`，CI 擋得到 |

## 10. Integration & Migration Notes

| 項目 | 說明 |
|---|---|
| 上線順序 | B1 → B2 → B3。B1 合併後 `periods` 預設可以傳空陣列，行為與現在相同，所以每一塊合併後 CI 都是綠的 |
| 註記上線前 | 沒有註記，第 1 層不命中，靠第 2、3 層 |
| 回滾 | 還原 B2 即回到只看標籤時間 |
| 預設值 | B1 讓 `periods` 參數預設 `[]`，既有呼叫端與測試不用改。`stationOfSkill` 已由 `table.ts` 匯出，不用改它 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 樣本資料的取得 | 真實時間線要從 GitHub 與動作紀錄取。工人若讀不到（動作紀錄在廠主機器），B3 的內文要請廠主放進 `specs/comment-station-attribution/` 或描述，不要猜時間。已知 #2327：17:34:43 換成 `fac-needs-spec`，17:34:46 貼路線說明（UTC 與否以原資料為準） |
| 廠主與設定帳號同一個 | 廠主在工人跑的時候留言會被歸到那一站，已接受（requirements「採用建議之事項」） |
| 還在跑的輪 | 沒有結束時間，不開期間，留言走第 3 層。這一輪剛貼的留言在工人結束前會暫時標推定，結束後自動修正 |
| 動作紀錄延遲 | 30 秒後緣是估的，常數可調 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 | 6.1 註記規則、輸出 |
| R2.1–R2.7 | 6.1 期間、內文 skill；6.2 組期間 |
| R3.1–R3.3 | 6.1 判斷順序與輸出（標題規則不動） |
| R4.1–R4.4 | 6.3 樣本、對帳、防退化 |
| R5.1、R5.2 | 4 Architecture 純函式；6.2 不多查；6.3 預算 |
| R5.3 | 6.3 預算、9 Testing Strategy |

| 塊 | 對到的需求 |
|---|---|
| 6.1 | R1、R2、R3 |
| 6.2 | R2、R5 |
| 6.3 | R4、R5 |
