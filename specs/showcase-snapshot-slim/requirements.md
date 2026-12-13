# 需求文件 — showcase-snapshot-slim

## 專案描述

展示版快照（#1018，`specs/showcase-snapshot/`）一輪要跑約 100 分鐘。原因是快照產生器先打 `/api/tasks`，再對每一筆任務打 `/api/tasks/<編號>`，一次一筆，每筆約 11 秒，550 筆就是 100 分鐘。timer 每 15 分鐘起一輪，大部分輪次因為上一輪沒結束而跳過。

`/api/tasks` 已經帶了全部任務的完整版，路線圖（`line.stations`、`line.edges`）也在裡面，逐筆打拿到的是一樣的東西。

這一筆把快照改成只打一次 `/api/tasks`，在本機拆成每筆一個檔，並照廠主定的範圍收窄要讀的 API。

快照的用意（廠主 2026-12-13 在對話裡說的）：給面試官或其他有興趣的人看；讓廠主在外網快速知道目前產線狀態。

廠主 2026-12-13 決定另開新目錄，不改 `specs/showcase-snapshot/`：「另開新目錄」。所以這是一份增量規格，只寫被改掉的部分，其餘沿用 #1018。

## 跟 `specs/showcase-snapshot/` 的關係

| #1018 的條目 | 這一筆怎麼改 |
|---|---|
| Requirement 1 第 2 條（讀白名單內的每一支 API） | 任務詳情不再逐筆讀，改由下面 Requirement 1 取代 |
| Requirement 1 第 5 條（任一支 API 失敗就不推） | 沿用，適用於這一筆剩下要讀的 API |
| Requirement 2 第 1 條（預設放行每一支 API） | 改成：預設放行，但容器、通知、版本明列不放（Requirement 3） |
| Requirement 2 第 7 條（放行 container 狀態） | 「任務的 container 清單」不再放，見 Requirement 3。派工狀態與 token 用量照舊放 |
| Requirement 5 第 6 條（被移除顯示「展示版不提供」） | 沿用，適用於容器等不放的資料 |
| 其餘條目 | 不變 |

## 範圍界定

**本次範圍包含：**
- 快照產生器對 `/api/tasks` 只讀一次，本機拆成每筆一個檔
- 關掉的任務的路線圖放進快照
- 不放容器、通知、版本
- 用量與額度放進快照
- 展示版前端對上述不放的資料顯示「展示版不提供」，不連 API

**本次範圍不包含（相鄰但不擁有）：**
- 改 `specs/showcase-snapshot/` 的檔案：廠主決定維持原樣
- 啟用 `factory-console-snapshot.timer`：廠主要求這一筆上線之前不啟用，上線後由廠主決定
- 改過濾規則（路徑與帳號改寫、機密掃描）：這一筆只動讀哪些 API，不動怎麼過濾
- 加快控制台 `/api/tasks/<編號>` 本身的 11 秒：那是控制台的效能，不是快照的事；快照不再打它
- 改 `SPEC.md`：#1018 已記下待廠主答的那一條，這一筆不重複

## 沒有人答，照建議走

| # | 題目 | 照建議 | 猜錯了要改哪裡 |
|---|---|---|---|
| 1 | 類型是 bug、chore 還是 feature | feature（分辨站照分不出來的預設） | 改類型標籤 |
| 2 | 拆檔的檔名與位置 | 沿用 #1018 的 `fileNameFor`：`/api/tasks/5` 仍存成 `api/tasks~5.json`，展示版前端不用改讀法 | design 的檔案清單與 Requirement 1 第 3 條 |
| 3 | 「其他照你建議」的其他 API（`/api/relations`、`/api/glossary`、`/api/block-help`、`/api/specs*`、`/api/dispatch`、`/api/standing/runs`、`/api/console`、`/api/load`、`/api/poll`） | 照舊，沿用 #1018 的白名單 | design 的讀取清單 |

## Requirement 1: 任務完整版只打一次

**User Story:** 身為廠主，我希望快照一輪在幾分鐘內跑完，以便 15 分鐘一輪的 timer 不再大部分被跳過。

#### Acceptance Criteria

1. The 快照產生器 shall 對 `/api/tasks` 只發出一次請求。
2. The 快照產生器 shall 不對 `/api/tasks/<編號>` 發出請求。
3. When 讀到 `/api/tasks`, the 快照產生器 shall 把每一筆任務拆成一個檔，檔名與 #1018 的 `/api/tasks/<編號>` 對應檔名相同。
4. If `/api/tasks` 的某一筆沒有任務編號, then the 快照產生器 shall 不推送這一輪。
5. The 快照產生器 shall 讓一輪的請求數不隨任務筆數增加。
6. The 拆出的每筆任務檔 shall 通過與 #1018 相同的過濾與機密掃描。

## Requirement 2: 關掉的任務保留路線圖

**User Story:** 身為外人，我希望打開一筆已關掉的任務時，看得到它走過哪幾站、退回幾次，跟廠主本機一樣。

#### Acceptance Criteria

1. The 拆出的每筆任務檔 shall 帶該任務的路線圖（`line.stations`、`line.edges`）。
2. When 任務已關掉, the 拆出的任務檔 shall 仍帶路線圖。
3. When 在展示版打開一筆已關掉的任務, the 前端 shall 顯示走過哪幾站與退回幾次。
4. If `/api/tasks` 裡某一筆任務沒有路線圖, then the 展示版 shall 顯示「展示版不提供」而不是空白。

## Requirement 3: 不放容器、通知、版本

**User Story:** 身為廠主，我希望快照不讀那些對外人沒有展示價值或讀起來很貴的 API。

#### Acceptance Criteria

1. The 快照產生器 shall 不讀 `/api/tasks/<編號>/containers`。
2. The 快照產生器 shall 不讀 `/api/notifications`。
3. The 快照產生器 shall 不讀 `/api/version`。
4. When 展示版需要上述資料, the 前端 shall 顯示「展示版不提供」，不連任何 API。
5. The 快照 shall 不含容器、通知、版本的任何檔案。

## Requirement 4: 放出用量與額度

**User Story:** 身為廠主，我希望用量與額度出現在展示版，以便外人與我自己都看得到工廠花了多少。

廠主原話：「用量 額度我覺得需要 其他照你建議」。

#### Acceptance Criteria

1. The 快照產生器 shall 讀 `/api/usage`、`/api/usage/reports`、`/api/usage/timeline`、`/api/usage/weekly`、`/api/usage/where` 與 `/api/quota`。
2. The 快照產生器 shall 對這幾支與其他 API 一樣先過濾與機密掃描才放行。
3. When 這幾支任何一支讀取失敗, the 快照產生器 shall 不推送這一輪。
4. The 展示版 shall 讓用量與額度的畫面可以瀏覽。

## Requirement 5: 其他 API 照舊

**User Story:** 身為外人，我希望產線頁、詳細頁、決定頁照舊可用。

#### Acceptance Criteria

1. The 快照產生器 shall 照舊讀產線頁、詳細頁、決定頁要用的其他 API，白名單不因這一筆縮減。
2. The 展示版 shall 在上述三個畫面載入時不連任何 API。

## 畫面

**方案：** 無新方案。展示版沿用現有畫面，不另畫 `ui/`。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 版面不動，只讓不放的資料顯示「展示版不提供」 | 廠主定的範圍是改讀哪些 API，沒有要改版面 |

**故意不照參考做的地方：** 無。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 任務完整版只打 `/api/tasks` 一次，本機拆檔 | 廠主：任務內文「廠主定的範圍」表 | 任務詳細頁 | Requirement 1 第 1、2、3 條 |
| 2 | 關掉的任務路線圖要放 | 廠主：任務內文「廠主定的範圍」表 | 任務詳細頁 | Requirement 2 第 1、2、3 條 |
| 3 | 容器不放 | 廠主：任務內文「廠主定的範圍」表 | 任務詳細頁 | Requirement 3 第 1、4 條 |
| 4 | 用量、額度要放 | 廠主：「用量 額度我覺得需要 其他照你建議」 | 用量與額度畫面 | Requirement 4 第 1、4 條 |
| 5 | 通知、版本不放 | 廠主：「其他照你建議」，照工人建議，廠主同意 | 頂端列的鈴鐺與版本 | Requirement 3 第 2、3、4 條 |
| 6 | 產線頁、詳細頁、決定頁用的其他 API 照舊 | 廠主：任務內文「廠主定的範圍」表 | 產線頁、詳細頁、決定頁 | Requirement 5 第 1、2 條 |

**要廠主回答：** 無。

## 驗收條件與不變量

這一筆不改 `SPEC.md` 的不變量。快照仍只從本機往外推，不開 tunnel。用量與額度放出去是廠主明講的決定，過濾與機密掃描照 #1018。
