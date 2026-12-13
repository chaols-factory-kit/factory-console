# 需求文件 — showcase-snapshot-window

## 專案描述

#1169（`specs/showcase-snapshot-slim/`）上線之後，在正式環境不推送試跑了一次（2026-12-13）。一輪 35 秒，速度解決了，但還有兩個問題：

1. **掃描誤判，快照永遠推不出去。** 位址掃描在 #1024、#1025 的動作紀錄裡找到 `/home/`。那是工人跑過的搜尋指令本身，例如 `grep -rlE "127\.0\.0\.1|<local>|/home/" dist/showcase`，不是真的路徑。這兩筆已經關了，紀錄一直在，每一輪都會被擋。
2. **快照 45 MB，同樣的資料存了兩份。** `api/tasks.json`（19 MB）是全部任務的完整版，`api/tasks~<編號>.json`（553 個，合計約 21 MB）是同樣的東西拆成每筆一個檔。

這一筆照廠主定的範圍：快照只放開著的任務與 24 小時內關掉的任務；拿掉 `api/tasks.json`；位址掃描放窄。

廠主原話（2026-12-13 對話）：「拿掉重複的 tasks.json，動作紀錄留著」「關掉的任務我不在乎」「最近一天的就好吧」。位址掃描放窄是 Claude 的建議，廠主看過後說「開始」。

這是 #1169 的增量，只寫被改掉的部分，其餘沿用 `specs/showcase-snapshot/` 與 `specs/showcase-snapshot-slim/`。

## 範圍界定

**本次範圍包含：**
- 快照只放開著的任務與 24 小時內關掉的任務
- 超過 24 小時關掉的任務整個不放：不進產線頁清單，沒有詳細頁的檔
- 放進去的任務照舊完整（詳細頁、路線圖、`line.stations[].trace`）
- 快照不含 `api/tasks.json`
- 位址掃描的 `/home/` 放窄到「後面接著像使用者名稱的字」

**本次範圍不包含（相鄰但不擁有）：**
- 改 `specs/showcase-snapshot/`、`specs/showcase-snapshot-slim/` 的檔案：廠主決定維持原樣，增量另開目錄
- 啟用 `factory-console-snapshot.timer`：廠主要求這一筆上線之前不啟用，上線後由廠主決定
- 放寬 `127.0.0.1`、`localhost` 的掃描：任務內文只要求 `/home/` 那一條，其餘命中要照樣擋
- 改過濾規則（路徑與帳號改寫、機密掃描）：這一筆只動放哪些任務與位址掃描
- 改 `/api/tasks` 在控制台本身的回應：窗口只在快照產生器內套用，控制台不變
- 窗口外任務在其他檔裡的殘留引用（關係圖、規格的任務欄）：見下面「沒有人答」第 3 題
- 改 `SPEC.md`

## 沒有人答，照建議走

廠主把「需求與畫面」那一格交給派工，下面幾題沒有人答，照建議寫。

| # | 題目 | 照建議 | 猜錯了要改哪裡 |
|---|---|---|---|
| 1 | 「24 小時」從哪裡算 | 從快照產生器讀取當下算起，用任務的關閉時間（`closed_at`）。剛好 24 小時算在內 | Requirement 1 第 2 條，design 的窗口判斷 |
| 2 | 已關掉但沒有關閉時間的任務 | 不放。算不出是不是 24 小時內，保守不放 | Requirement 1 第 3 條 |
| 3 | 窗口外任務在別的檔裡被提到（例如 `relations`、`specs` 裡的任務編號） | 編號照舊留著，不另行移除；點進去找不到詳細頁時，展示版照既有行為顯示「展示版不提供」 | Requirement 1 第 6 條，design 的過濾範圍 |
| 4 | `api/tasks.json` 拿掉之後，`load.json` 與 `poll.json` 裡的任務清單 | 兩者都用同一個窗口收窄，跟 `tasks~<編號>.json` 一致 | Requirement 1 第 5 條 |
| 5 | 類型 | feature（分辨站已貼） | 改類型標籤 |

## Requirement 1: 快照只放開著與 24 小時內關掉的任務

**User Story:** 身為廠主，我希望快照只放現在還有意義的任務，以便它小、快、不放沒人要看的舊資料。

#### Acceptance Criteria

1. The 快照 shall 含每一筆開著的任務。
2. When 任務已關掉且關閉時間距快照產生器讀取當下不超過 24 小時, the 快照 shall 含這一筆任務。
3. If 任務已關掉且沒有關閉時間, then the 快照 shall 不含這一筆任務。
4. If 任務已關掉且關閉時間距讀取當下超過 24 小時, then the 快照 shall 不含這一筆任務的 `api/tasks~<編號>.json`。
5. If 任務不在窗口內, then the `load.json` 與 `poll.json` shall 不含這一筆任務。
6. The 快照 shall 不對窗口外任務另行改寫其他檔案裡出現的編號。
7. The 窗口內的每一筆任務檔 shall 保留詳細頁、路線圖與每一站的動作紀錄（`line.stations[].trace`）。
8. The 窗口內的任務檔 shall 通過與 #1018 相同的過濾與機密掃描。
9. If `/api/tasks` 的某一筆沒有任務編號, then the 快照產生器 shall 不推送這一輪。

## Requirement 2: 快照不含 `api/tasks.json`

**User Story:** 身為廠主，我希望同樣的資料只存一份，以便快照不是兩倍大。

#### Acceptance Criteria

1. The 快照 shall 不含 `api/tasks.json`。
2. The `manifest.files` shall 不含 `/api/tasks` 這個鍵。
3. The 展示版的產線頁、詳細頁、決定頁 shall 在沒有 `api/tasks.json` 的快照上載入並可操作。
4. If 展示版有任何頁面讀 `api/tasks.json`, then the 該頁面 shall 改讀 `load.json` 或 `tasks~<編號>.json`，或顯示「展示版不提供」，不連 API。
5. The 快照產生器 shall 對 `/api/tasks` 仍只發出一次請求。

## Requirement 3: 位址掃描放窄

**User Story:** 身為廠主，我希望掃描只擋真的本機路徑，以便工人跑過的搜尋指令不讓快照永遠推不出去。

#### Acceptance Criteria

1. When 文字含 `/home/` 且後面接著像使用者名稱的字（例如 `/home/ucnsa`、`/home/someone/x`）, the 位址掃描 shall 命中。
2. If `/home/` 後面接引號、反斜線、`|` 或字串結尾, then the 位址掃描 shall 不命中。
3. When 文字含 `http://localhost:4870` 或 `127.0.0.1`, the 位址掃描 shall 命中。
4. The 位址掃描與 `src/web/showcase/build.test.ts` shall 共用同一份樣式。
5. When 以 #1024、#1025 動作紀錄裡的搜尋指令（`grep -rlE "127\.0\.0\.1|<local>|/home/" dist/showcase`）當資料, the 位址掃描 shall 不命中 `/home/` 那一段。
6. The 位址掃描對 `"localhost" or empty` 的既有例外 shall 維持不變。

## 畫面

**方案：** 無新方案。展示版沿用現有畫面，不另畫 `ui/`。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 版面不動，只是清單少了窗口外的任務 | 廠主定的範圍是改放哪些任務，沒有要改版面 |

**故意不照參考做的地方：** 無。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 放開著的任務加 24 小時內關掉的任務 | 廠主：「最近一天的就好吧」「關掉的任務我不在乎」 | 產線頁、決定頁、詳細頁 | Requirement 1 第 1、2、4 條 |
| 2 | 放進去的任務照舊完整，動作紀錄留著 | 廠主：「動作紀錄留著」 | 詳細頁 | Requirement 1 第 7 條 |
| 3 | 拿掉 `api/tasks.json` | 廠主：「拿掉重複的 tasks.json」 | 產線頁、詳細頁、決定頁 | Requirement 2 第 1、3 條 |
| 4 | 位址掃描放窄 `/home/` | 照工人建議，廠主說「開始」 | 無畫面 | Requirement 3 第 1、2、5 條 |

**要廠主回答：** 無。上面「沒有人答」五題照建議寫。

## 驗收條件與不變量

這一筆不改 `SPEC.md` 的不變量。快照仍只從本機往外推，過濾與機密掃描照 #1018。放進快照的東西變少，位址掃描只放寬 `/home/` 一條，其餘不動。
