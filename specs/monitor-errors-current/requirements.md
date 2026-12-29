# 需求文件 — monitor-errors-current

## 專案描述

監控站跑的兩條來源指令（`errors` 與 `traffic`），吃的是工廠目錄裡建置出來的那一份（`dist/`）。那一份是舊版。所以 502 的時間程式早就會輸出，監控站卻一直看不到。

查到的事：

| 查到什麼 | 怎麼查的 |
|---|---|
| 工廠目錄那一份沒有 `by_time`、`first_5xx_at`、`last_5xx_at` | 讀 `dist/server/monitor-log/summarize.js` |
| 它只認四欄位的行，用時行會被算進 `skipped_lines` | 讀 `dist/server/monitor-log/record.js` |
| 沒有人會重建它。自動更新在自己的版本目錄建置，派工只拉新版、不建置 | 讀 `scripts/auto-update/run.mjs` 與 `.factory/dispatch.py` |

`skipped_lines` 的 649 與 783 裡有多少是用時行，沒有逐行核對。

要達成的是：監控站跑到的指令跟工廠目錄目前的程式是同一版，不靠任何人記得重建。

## 範圍界定

**本次範圍包含：**
- 監控站的兩條來源指令改成直接執行工廠目錄的原始碼，不經過 `dist/`（待廠主答）
- 改 `.factory/factory.json` 的兩條來源指令（待廠主答，工廠自己的零件）
- 改 `.factory/run-worker.sh` 裡監控站那兩條寫死的允許指令（待廠主答，工廠自己的零件）
- 加一條測試：這兩條指令直接執行得起來

**本次範圍不包含（相鄰但不擁有）：**
- 502 的原因：那是 #3189 的事。
- 改指令的輸出欄位：現在的程式已經輸出要的欄位，只是沒有跑到。
- 回頭改帳本舊的列與舊任務：它們記的是當時看到的東西。
- 逐行核對 `skipped_lines`：要讀正式控制台的日誌，工人不讀生產資料。
- 改自動更新：指令不經過 `dist/`，就用不到它重建。
- 改派工與監控站的 skill：那是共用零件，要走外迴圈。

## 要廠主回答

| # | 題目 | 建議 | 定錯了要改哪裡 |
|---|---|---|---|
| 1 | 監控站要怎麼跑到新版？建議的做法要改工廠自己的兩個零件 | 直接執行原始碼，改 `factory.json` 與 `run-worker.sh` 各兩條指令 | 範圍界定、Requirement 1、Requirement 2 |

改這兩支的代價：

| 要改的 | 它決定什麼 | 改錯會怎樣 |
|---|---|---|
| `.factory/factory.json` 的 `monitor.sources` | 監控站從哪裡拿產品的資料 | 監控站拿不到資料，帳本記「沒有來源」 |
| `.factory/run-worker.sh` 的監控站那一段 | 監控工人多拿到哪兩條指令 | 寫寬了，監控工人能跑別的程式。它讀得到陌生人寫的字衍生的資料 |

核准這一道，就是確認要改這兩支。

## Requirement 1: 監控站跑的是目前這一版

**User Story:** 身為廠主，我希望監控站跑到的指令跟工廠目錄的程式同一版，以便看得到 502 發生的時間。

#### Acceptance Criteria

1. The 監控站的兩條來源指令 shall 執行工廠目錄目前的原始碼。
2. When 工廠目錄拉到改過來源指令的新版, the 下一次執行 shall 用新版的行為，不需要重新建置。
3. When 監控站執行 `errors`, the 輸出 shall 帶 `by_time`、`first_5xx_at`、`last_5xx_at`。
4. When 日誌裡有合格的用時行, the 兩條來源指令 shall 不把它算進 `skipped_lines`。

## Requirement 2: 工人的權限不變寬

**User Story:** 身為廠主，我希望換指令不讓監控工人多做得到別的事，以便讀到壞資料時傷害不擴大。

#### Acceptance Criteria

1. The 監控站多拿到的指令 shall 只有那兩條寫死的完整指令。
2. The `factory.json` 宣告的兩條來源指令 shall 與允許清單上的兩條一字不差。

## Requirement 3: 再壞掉時看得到

**User Story:** 身為廠主，我希望指令跑不起來時 CI 就變紅，以便不用等監控帳本出現缺口才發現。

#### Acceptance Criteria

1. If 任一條來源指令用到的程式無法直接執行, then the 測試 shall 失敗。
