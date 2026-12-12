# 需求文件 — relations-open-only

## 專案描述

產線頁每次 poll 成功之後，會再打一次 `/api/relations`（`useRelationsFollowPoll`）。這一次 server 自己把全部任務讀一遍（`reader.listTasks()`），再逐筆讀關係。已關的任務很多，而且它們的關係幾乎不再變，每一輪重讀沒有意義。#1052 已經讓每筆的 4 個請求同時發、頁數同時讀，但每一輪仍然讀全部。

這一筆要讓 `/api/relations` 每一輪只讀**開著的**任務：

- 開著的清單用 poll 那一邊的 `listOpenTasks`（#1051，`specs/poll-open-only/`），不自己再讀全部。
- 已關任務的關係，在要看它的那一頁打開時才讀。

**任務內文說「已關任務的關係只有任務頁用」，查下來不完全對。** 目前讀 `relationOf` 的畫面有三處會碰到已關任務：

| 畫面 | 讀已關任務的什麼 |
|---|---|
| 任務頁 | 這一筆自己的關係，不論開著或已關 |
| 已完成頁（`history/threads.ts` 的 `buildThreads`） | 每一筆已關任務的 `parent`，用來把已完成的任務串成脈絡。有任何一筆已關任務讀不到，整頁退成平面清單 |
| 規格頁（手機版 `MobileSpec`） | 規格對到的那一筆任務的關係，該筆可能已關 |

所以「打開任務頁時再讀」不夠，已完成頁與規格頁也要在打開時讀。下面的需求照這個範圍寫。

## 範圍界定

**本次範圍包含：**
- `/api/relations` 的輪詢那一條路：只讀開著的任務，清單來自 `listOpenTasks`
- 任務頁、已完成頁、規格頁打開時，讀它要看的已關任務的關係
- 開著的任務的關係內容與現在一致，包括指向已關任務的那幾條
- 請求預算測試：每一輪讀的任務數只跟開著的筆數有關，不隨已關增加

**本次範圍不包含（相鄰但不擁有）：**
- `/api/load` 開頁那一次的關係讀取（`load.ts` 的 `readRelations`）：它只在打開頁面時跑一次，不是每一輪。要改它是另一個題目，先把每一輪的成本降下來
- 已關任務的關係快取（`cached.ts` 的 `readPerTask`）：它已經讓已關且快取過的任務不打請求，這一筆沿用，不改它
- 改輪詢間隔、改 poll 的重讀時機：這一筆只改讀什麼，不改何時讀
- 只重讀 `updated_at` 有變的任務：#1052 已判定查不清楚就不做，這一筆同樣不做
- `/api/poll` 本身怎麼只讀開著的：那是 #1051 的事，已有規格 `specs/poll-open-only/`。這一筆只引用它的 `listOpenTasks`

## 沒有人答，照建議走

| 題 | 照哪個走 | 猜錯了要改哪裡 |
|---|---|---|
| 開著的清單從哪來 | 與 #1051 對齊，用 `listOpenTasks`。任務內文已寫明 | design 改來源 |
| 任務頁打開已關任務時，關係怎麼讀 | 打開時向 server 讀那一筆（或那幾筆）的關係，每次打開讀一次，用 server 既有的已關快取，畫面上不再另外快取 | 要在畫面存一份，改 Requirement 3 |
| 已完成頁、規格頁也要讀已關任務的關係 | 要。理由見專案描述的表。打開那一頁時讀它要看的已關任務，不放進每一輪 | 若廠主想讓已完成頁退成平面清單，改 Requirement 3 的第 2 條 |
| 已關任務指向開著任務的「擋住」（`blocks`） | 只從開著的任務反推 `blocks`。已關任務不再被讀，所以「已關任務被某個開著任務擋住」這一條不會出現在那個開著任務的 `blocks` 裡 | 要補回，就在每一輪多讀那幾筆已關任務，成本回來一部分。改 Requirement 2 的第 3 條 |

## Requirement 1: 每一輪只讀開著的任務

**User Story:** 身為廠主，我希望產線頁每一輪更新關係時不要把幾百筆已關任務再讀一遍，以便「被誰擋住」很快更新。

#### Acceptance Criteria

1. When 產線頁在 poll 成功之後讀關係，the server shall 只對開著的任務讀關係。
2. The server shall 用 `listOpenTasks` 取得開著的清單，而不是讀全部任務。
3. The server shall 讓一輪讀關係所發的請求數只跟開著的任務筆數有關，不隨已關任務的筆數增加。
4. If `listOpenTasks` 失敗，then the server shall 讓這一次 `/api/relations` 整個失敗，與現在清單讀失敗時一樣。
5. If 開著的某一筆讀關係失敗，then the server shall 只標那一筆讀不到，別筆照常，與現在一樣。

## Requirement 2: 開著的任務的關係內容不變

**User Story:** 身為廠主，我希望只讀開著的之後，畫面上開著的任務顯示的關係與以前一樣，以便我不用懷疑它。

#### Acceptance Criteria

1. The server shall 對每一筆開著的任務回傳與改動之前同樣的 `parent`、`children`、`blocked_by`、`mentioned_by`，包括指向已關任務的那幾條。
2. If 一筆開著的任務指向已關任務，then the server shall 讓它與改動之前一樣算在「有」，而不是變成「清單外」。
3. The server shall 只用開著的任務反推 `blocks`。
4. When 一筆開著的任務被已關任務擋住，the server shall 與現在一樣把那個已關任務列在它的 `blocked_by`。

## Requirement 3: 已關任務的關係在要看的那一頁打開時才讀

**User Story:** 身為廠主，我希望打開任務頁、已完成頁或規格頁時看得到已關任務的關係，以便我查已完成的事情還是看得到脈絡。

#### Acceptance Criteria

1. When 廠主打開一筆已關任務的任務頁，the web shall 在打開時讀那一筆的關係，並顯示它。
2. When 廠主打開已完成頁，the web shall 在打開時讀頁面上已關任務的關係，用它們串出脈絡。
3. When 廠主打開規格頁而規格對到的任務已關，the web shall 在打開時讀那一筆的關係。
4. While 已關任務的關係還在讀，the web shall 與現在「關係讀取中」一樣顯示讀取中，不顯示成讀不到。
5. If 讀已關任務的關係失敗，then the web shall 與現在一樣顯示讀不到，並提供重試。
6. The web shall 不在每一輪 poll 之後重讀已關任務的關係。
7. The server shall 讓已關且已快取的任務不打任何 GitHub 請求，沿用現有快取。

## Requirement 4: 請求預算有測試守著

**User Story:** 身為廠主，我希望這一筆省下來的請求不會悄悄退回去，以便下一次有人改這一塊時 CI 會紅。

#### Acceptance Criteria

1. The test suite shall 在 `commands.test` 裡數 `/api/relations` 輪詢那一條路發了幾個 GitHub 請求，超過寫死的上限就紅。
2. The test suite shall 驗證已關任務從 496 增加到 2000 筆時，這一輪的請求數不增加。
3. The test suite shall 驗證輪詢那一條路沒有呼叫 `listTasks`。
4. The test suite shall 驗證打開已完成頁與任務頁時，已關任務的關係才被讀。
