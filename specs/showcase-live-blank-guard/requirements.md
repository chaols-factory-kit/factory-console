# 需求文件 — showcase-live-blank-guard

## 專案描述

2026-12-14 02:30 那一輪（gh-pages commit `7843412`）的 Pages 部署跑了 341 秒，平常約 25 秒。部署中途 CDN 快取到一份 0 位元組的 `index.html`（etag 結尾 `-0`，`cache-control: max-age=600`），打開的人約 10 分鐘看到全白。下一輪 02:48 部署完才恢復。程式碼本身沒有壞。

快照每 15 分鐘一輪。「內容沒變就不推」已由 #1184（`specs/showcase-snapshot-stable/`）做完，部署次數已經減少。剩下的缺口是：推完之後沒有人知道線上是不是空的。

這一筆讓快照腳本在每一輪檢查線上 `index.html` 是不是空的，空的就在日誌與結束碼上回報。它不自動再推。

## 範圍界定

**本次範圍包含：**
- 每一輪（包含判成「沒變，不推」的那一輪）檢查線上 `index.html` 是不是空的
- 線上是空的，日誌寫出來，並讓這一輪以失敗結束
- 線上恢復之後，日誌寫一行恢復
- 檢查本身失敗（連不上、逾時）不當成「空的」

**本次範圍不包含（相鄰但不擁有）：**
- 內容沒變就不推：#1184 已完成，這一筆不動
- 自動再推一次：空檔被 CDN 快取住時，再推也要等最多 10 分鐘快取過期才會好，還多觸發一次部署，可能讓慢部署更慢
- 降低推送頻率或改 `MAX_PER_HOUR`：頻率是另一個旋鈕，而且沒變不推之後次數已經少了
- 讓 Pages 部署變快、或繞過 CDN 快取：那是 GitHub 那一側的事，我們控制不了
- 通知廠主（推播、訊息）：這座產品沒有對外送通知的通道，日誌與結束碼之外的出口是另一筆任務

**沒有人答，照建議走：**

| 題目 | 建議 | 猜錯了要改哪裡 |
|---|---|---|
| 怎麼預防 | 組合：內容沒變就不推（已有）加上線上檢查，空的就回報。照 fac-triage 的建議，廠主沒有另外答 | 改這一道的範圍，可能退回 |
| 「回報」是什麼 | 寫進 `run.log` 並讓該輪 `main()` 以非零結束，systemd 的 `journalctl` 與服務狀態看得到。不新增通知通道 | 若廠主要推播：另開任務加通道，這一筆的驗收條件 Requirement 2 加一條 |
| 線上網址從哪來 | 由 `SHOWCASE_REMOTE`（形如 `https://github.com/<owner>/factory-console-snapshot`）推出 `https://<owner>.github.io/factory-console-snapshot/`，不新增設定項 | 若 remote 不是 github.com 的形狀，就是另有網址：加一個設定項 |
| 幾輪之後才判定空白 | 看到空的就回報，不等第二輪。部署中途的瞬間空白也會回報，下一輪恢復會寫恢復 | 太吵的話改成連兩輪空才回報 |
| 檢查要不要躲 CDN 快取 | 不躲，讀使用者實際會拿到的那一份 | 若要看源站：改取法，驗收條件不變 |

## Requirement 1: 每一輪檢查線上 index.html

**User Story:** 身為廠主，我希望快照腳本自己看線上是不是空白，以便不用等人打開才發現。

#### Acceptance Criteria

1. When 一輪開始，the 快照腳本 shall 取線上 `index.html` 並檢查回應內容是否為 0 位元組。
2. When 一輪判定「沒變，不推」，the 快照腳本 shall 照樣檢查線上 `index.html`。
3. The 快照腳本 shall 由 `SHOWCASE_REMOTE` 推出線上網址，並只對這一個網址發出檢查請求。
4. The 快照腳本 shall 每一輪最多發出一次檢查請求。
5. The 快照腳本 shall 給檢查請求寫死的逾時上限。

## Requirement 2: 空的要回報，而且不自動再推

**User Story:** 身為廠主，我希望線上空白時日誌與服務狀態都看得到，以便我決定要不要處理。

#### Acceptance Criteria

1. When 線上 `index.html` 是 0 位元組，the 快照腳本 shall 在 `run.log` 寫一行說明線上是空的。
2. When 線上 `index.html` 是 0 位元組，the 快照腳本 shall 讓這一輪以非零結束碼結束。
3. If 線上是空的，then the 快照腳本 shall 不因此自動推送。
4. When 線上從空的變成不是空的，the 快照腳本 shall 在 `run.log` 寫一行說明已恢復。
5. The 日誌 shall 不包含回應內容與權杖。

## Requirement 3: 檢查失敗不等於空白

**User Story:** 身為廠主，我希望網路不通時不被誤報成全白，以便空白的回報可信。

#### Acceptance Criteria

1. If 檢查請求連不上、逾時或回非 2xx，then the 快照腳本 shall 在 `run.log` 寫「檢查失敗」與種類，而不是寫線上是空的。
2. If 檢查請求失敗，then the 快照腳本 shall 不改變這一輪原本的推送判斷與結果。
3. If 檢查請求失敗，then the 快照腳本 shall 不讓這一輪因此以非零結束碼結束。

## Requirement 4: 其他性質不變

**User Story:** 身為廠主，我希望這一筆只加檢查，不動推送與資安，以便風險小。

#### Acceptance Criteria

1. The 快照腳本 shall 照舊在發布之前讀、過濾、寫暫存並整份掃描。
2. The 發布 shall 照舊受每小時推送上限約束。
3. The 快照腳本 shall 不增加對控制台的請求數。
4. The 狀態檔 shall 不因為檢查結果而改變推送比對用的內容。
