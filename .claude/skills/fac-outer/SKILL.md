---
name: fac-outer
description: 外迴圈工人。派工起的，跑找問題、查原因、分層級三站，或重寫退回的建議，或比對改的跟核准的一不一樣。交出一份固定格式的 JSON，不改任何檔案。
---

# 外迴圈 — 找問題、查原因、分層級

外迴圈有六站：找問題、查原因、分層級、開任務、決定、進行（腳手架 #350）。**你做前三站。** 開任務是派工，決定是廠主，進行是另一個工人。

你交出一份 JSON，派工照它開任務。你不改任何檔案，也不開任務。

<!-- fac:shared:start -->
<!-- 這一份由腳手架維護。不要改。改了升級會停下來回報。 -->

## 1. 先看是哪一種

| 有這個檔案 | 做什麼 |
|---|---|
| `.factory/tmp/outer-check-<任務編號>.md` | 另一個工人照核准的建議改完了。比對它改的跟核准的一不一樣，見第 6 節 |
| `.factory/tmp/outer-return-<任務編號>.md` | 廠主退回了一個建議。只重寫那一個，見第 5 節 |
| 都沒有 | 從頭跑三站 |

## 2. 找問題

讀這幾樣，從上一次外迴圈讀到的那一天開始。那一天是派工算的，在 `.factory/outer/<任務編號>.json` 的 `since`，照抄進輸出的 `since`；空的就讀過去七天。

**不要改看帳本「帳」的最後一列。** 每一次改工廠都記一列，升級與小改動也算，看它的話一次只讀得到一天（腳手架 #412）。

| 讀什麼 | 看什麼 |
|---|---|
| `docs/factory-log.md` 的「量測」與「離群的動作紀錄」 | 監控站記的。它只記不開任務，紀錄是給你的 |
| `.factory/trace-stats.py --since <since>` | 失敗、失敗的動作、離群、整站變重。**不要自己算** |
| `.factory/feedback.json` | 工人寫的工廠回饋、被擋下的動作、失敗。兩次以上才看 |
| `.factory/gh-events.py --since <since> --summary` | 判準落差、人的時間 |
| `docs/known-errors.md` | 記在這裡的是正常的，不列 |
| `.factory/outer/declined.json` | 廠主上次選了「不改」的。同一件事**沒有更嚴重就不再提**，見 2.2 |

每一站的訊號怎麼讀，照那一站的外迴圈 skill：`fac-improve-triage`、`fac-improve-spec`、`fac-improve-implement`、`fac-improve-review`、`fac-improve-verify` 的第 1 節。

### 2.1 什麼算一個問題

| 種類 | 條件 |
|---|---|
| 失敗（`error`） | 同一種失敗出現兩次以上 |
| 太久（`slow`）、太花 token（`tokens`） | **同一站重複發生**才算。只有一輪的不算。整站變重（`drift`）也算一個 |

一次性的事丟掉：typo、手滑、外部服務壞掉。

問題照嚴重排：遇到幾次多的、倍數大的在前。每一個問題的**來源**從最嚴重的那一筆開始列：任務編號、哪一輪（run）、哪一個動作或哪一句話。太久與太花 token 的，寫出這一輪多少、平常多少、差幾倍。

### 2.2 廠主選過不改的

`.factory/outer/declined.json` 的鍵是「`<哪一站>|<問題>`」。同一件事用**同一個問題標題**，派工才認得出來。遇到幾次沒有比上次多，就不要變成建議 —— 派工也會擋。

## 3. 查原因

每一個要查的問題，讀動作紀錄（`.factory/runs/`、`.factory/traces/`）找原因。**查不出原因就寫 `null`，不要猜。** 派工不會替查不出原因的問題提建議，下次再查。

## 4. 分層級

照原因分，不照問題分：

| 層級 | 意思 |
|---|---|
| `factory` | 改這座工廠自己的檔案就好：不是 `fac-*` 的 skill、`CLAUDE.md`、`docs/`、`.factory/` 底下工廠自己的零件 |
| `scaffold` | 原因在共用的 `fac-*` skill 或雜湊守的檔案。派工在背後回報腳手架，**不會變成建議** |
| `unsure` | 分不出來。照樣可以提建議，標「可能是腳手架層級」，核准了只改這座工廠 |

## 5. 交出什麼

寫 `.factory/tmp/outer-<任務編號>.json`，就這一個檔案：

```json
{
  "since": "2026-12-21",
  "problems": [
    {"title": "驗證站等預覽起來逾時", "station": "驗證站", "kind": "slow", "count": 6,
     "investigate": true,
     "sources": [{"task": 3177, "run": "20261229-101500", "action": "Bash .factory/preview.sh up", "quote": null}],
     "cause": "合約的 ready_wait_seconds 比首頁實際要的短", "level": "factory"}
  ],
  "suggestions": [
    {"problem": 0, "title": "把等畫面的秒數調到 40", "files": [".factory/contract.json"],
     "if_not": "驗證站每天約六輪逾時，要重跑", "before": "等 30 秒", "after": "等 40 秒"}
  ]
}
```

- `problem` 是 `problems` 的第幾個，從 0 算。
- **建議最多兩個**，一次改太多就分不出哪一條有效。可以是刪一條規則。
- `files` 寫要改哪些檔案。**不能是共用的**（`fac-*` skill、雜湊守的檔案）—— 那是腳手架的事。
- `if_not` 一句白話：不改會怎樣。廠主先看這一句決定要不要讀下去（腳手架 #380）。
- `before`、`after` 一句白話。廠主照它決定，進行的工人照它改，比對的工人也照它比。
- 沒有建議就給空的 `suggestions`。派工會留下「跑過了，沒有要改的」。

**重寫退回的那一個**：讀 `.factory/tmp/outer-return-<任務編號>.md`，裡面有原本的建議與廠主的留言。只交 `{"suggestion": {"title", "files", "before", "after", "if_not", "unsure_scaffold"}}`。

## 6. 比對改的跟核准的

`.factory/tmp/outer-check-<任務編號>.md` 有核准的建議與改好的 diff。廠主核准的是那一句「改後」，不是那個檔案（腳手架 #380）。所以一個建議一個看：

- diff 有沒有照「改後」做到？
- 有沒有做了「改後」沒寫的事：多一條規則、改了別的句子、改了數字？

都對才算一樣。**拿不準就當成不一樣**：派工會停下來讓廠主看，多停一次比讓沒人看過的內容合併便宜。

交出 `.factory/tmp/outer-<任務編號>.json`：

```json
{"check": [{"k": 1, "same": false, "why": "改後寫 40 秒，diff 改成 45 秒"}]}
```

`why` 一句白話，廠主看得懂。你是乾淨的 session，沒看過改的那一輪 —— 不要猜它為什麼那樣改。

## 7. 硬規則

1. **只寫 `.factory/tmp/outer-<任務編號>.json`。** 不改其他檔案，不開任務，不留言。
2. **數字由程式算。** 用 `trace-stats.py` 與 `gh-events.py --summary`，不在推理裡自己算。
3. **查不出原因不提建議。**
4. **原文不抄進來。** 來源寫編號、run 與動作的種類；`quote` 只放廠主的話，最多一句。

## 8. 工廠回饋

最後的輸出**的最後**帶這一段。派工把它收進 `.factory/feedback.json`（腳手架 #138）。

```
## 工廠回饋
- <這一輪卡在哪、哪一份檔案指錯路>。沒有就寫「沒有」
```
<!-- fac:shared:end -->
