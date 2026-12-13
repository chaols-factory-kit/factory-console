# 需求文件 — showcase-snapshot-stable

## 專案描述

展示版快照每一輪都判成「有變」。`api/console.json`、`api/poll.json` 每一輪都有新的 `now`；`api/usage.json` 每一輪都有新的本機 CPU、記憶體讀數與 `quota.graphql.as_of`。這些不是新資料，但比對看的是整個檔案的 sha256，所以每一輪都推。

2026-12-14 在正式環境比了兩輪快照，間隔 55 分鐘，15 個檔不同，其中 3 個檔只因為這類欄位不同。timer 每 15 分鐘一輪，一天大約 96 次推送與 96 次 Pages 建置，每次約 1.6 MB。

這一筆讓比對跳過「每一輪都會變、但不是新資料」的欄位。真的資料變了照樣推。這是 #1176（`specs/showcase-snapshot-window/`）的增量。

## 範圍界定

**本次範圍包含：**
- 比對「這一輪有沒有變」時，跳過 `now` 與各種 `as_of` 這類時間欄位
- 比對時跳過 `api/usage.json` 的 `machine`（本機 CPU、記憶體）
- 沒有新資料的一輪，日誌寫「沒變，不推」
- 真的資料變了，照樣推

**本次範圍不包含（相鄰但不擁有）：**
- 把 `machine` 從快照裡拿掉：展示版的用量頁會畫 `machine` 那條線（`src/web/usage/timeline/MachineLine.tsx`），拿掉會讓那條線在展示版消失，那是畫面改動，不是這一筆要的。見下面「沒有人答，照建議走」
- 改推送頻率上限（`MAX_PER_HOUR`）或 timer 間隔：這一筆只處理「沒變卻推」，頻率是另一個旋鈕
- 改控制台 `/api/*` 的回應：快照只在產生器這一側比對
- 改過濾規則、機密掃描、窗口：已由 #1169、#1176 定下，這一筆不動

**沒有人答，照建議走：**

| 題目 | 建議 | 猜錯了要改哪裡 |
|---|---|---|
| `machine` 是比對時跳過，還是直接不放進快照 | 比對時跳過，檔案裡照舊放。展示版用量頁仍有那條線；推送時帶的是當下那一輪的讀數 | 若廠主要拿掉：改 `snapshot.mjs` 的輸出，加一條「`usage.json` 沒有 `machine`」，並改展示版用量頁處理缺欄位 |
| 哪些欄位算「每一輪都會變的時間欄位」 | 欄位名是 `now`，或名稱以 `as_of` 結尾，並且值是時間字串。清單寫死在一處，新增欄位要改那一處 | 漏了的欄位會讓那一支檔每一輪都判成有變；多算的會讓真的變動被吞掉，所以清單從嚴 |

## Requirement 1: 比對跳過每一輪都會變的欄位

**User Story:** 身為廠主，我希望控制台沒有新資料時快照不推，以便不白白觸發 Pages 建置。

#### Acceptance Criteria

1. When 兩輪之間只有 `now` 不同，the 快照產生器 shall 判定「沒變」。
2. When 兩輪之間只有 `as_of` 類欄位不同，the 快照產生器 shall 判定「沒變」。
3. When 兩輪之間只有 `api/usage.json` 的 `machine` 不同，the 快照產生器 shall 判定「沒變」。
4. The 快照產生器 shall 只在比對時跳過這些欄位，寫出的檔案仍帶當下的值。
5. The 快照產生器 shall 把被跳過的欄位清單寫在一處，不散在各檔的比對裡。

## Requirement 2: 真的資料變了照樣推

**User Story:** 身為廠主，我希望任務換站、用量統計更新時展示版跟著更新，以便展示版不落後。

#### Acceptance Criteria

1. When 任務換站，the 快照產生器 shall 判定「有變」。
2. When 用量統計（`usage/timeline`、`usage/weekly` 的數字）更新，the 快照產生器 shall 判定「有變」。
3. When 任務移出 24 小時窗口，the 快照產生器 shall 判定「有變」。
4. If 同一個檔裡被跳過的欄位與真的資料同時變了，then the 快照產生器 shall 判定「有變」。
5. If 一個欄位名叫 `now` 或以 `as_of` 結尾、但值不是時間字串，then the 快照產生器 shall 不跳過它。

## Requirement 3: 沒變的那一輪不推，而且日誌看得出來

**User Story:** 身為廠主，我希望看日誌就知道這一輪為什麼沒推，以便確認修好了。

#### Acceptance Criteria

1. When 控制台沒有任何新事件而連跑兩輪，the 第二輪 shall 在日誌寫「沒變，不推」，並且不呼叫發布。
2. When 一輪判定「沒變」，the 狀態檔 shall 維持上一次推送時的內容。
3. The 快照產生器 shall 照舊把 `generated_at` 排除在比對之外。

## Requirement 4: 其他性質不變

**User Story:** 身為廠主，我希望這一筆不動到資安與頻率上限，以便它只是少推幾次。

#### Acceptance Criteria

1. The 快照產生器 shall 在判定「沒變」之前，照舊讀、過濾、寫暫存並整份掃描。
2. If 掃描命中，then the 快照產生器 shall 照舊回 `scan-hit`，不論比對結果。
3. The 發布 shall 照舊受每小時推送上限約束。
4. The 快照產生器 shall 不增加對控制台的請求數。
