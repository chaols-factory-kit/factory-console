# 需求文件 — run-record

## 專案描述

廠主想在任務頁看每一輪工人做了什麼、錯在哪、總結是什麼、每一步花了多少 token 與費用。今天這些散在兩個檔案：`.factory/runs/*.log` 有動作與錯誤訊息，同名的 `.jsonl` 有 token、時間、費用、模型與總結。現有的 `/api/tasks/:number/runs` 只回 `.log` 的內容。

這一筆只做 server：把兩個檔案與 Docker 的狀態合成一份「一輪的紀錄」，讓畫面那一筆（#1748）直接拿來畫。它是新增，不改現有的兩個讀取路由。

來源：廠主在 Claude Code 對話裡的五句話（照順序）：「對了 還包括各站container log也要找地方放」「所以要改成以後都只拿container產的.log」「claude code這裡也會拿 但會跟.log合併 可以知道每一個指令操作消耗token 與cost」「好 盡可能拆單 除非不得已 不然盡量不要是重大」「好」。

## 範圍界定

**本次範圍包含：**
- 一輪一份合成的紀錄：總結、模型、時間、成敗、總額、每一步的動作、token、約略費用、失敗的錯誤訊息
- 正在跑與跑完的輪都讀同一份檔案
- 工人還在不在，向 Docker 問
- `.log` 是空的、兩個檔案都沒有內容時的退路
- 顯示之前先遮憑證、拿掉路徑前面的 worktree 那一段
- 預覽與展示用的初始資料

**本次範圍不包含（相鄰但不擁有）：**
- 畫面：那是 #1748 的事，這一筆沒有任何畫面
- 把每一輪存成檔案的方式（`stream-view.py`、`run-worker.sh`）：#1578 已做完，廠主說不改
- 改現有的 `/api/tasks/:number/runs` 與 `/api/tasks/:number/runs/:n/log`：畫面還在用它們，換掉是 #1748 的事
- 補回 2026-12-17 23:34 重建映像之前那 309 輪的 `.log`：檔案是 0 byte，補不回來
- 清舊檔案、保留期限：#1578 已決定另開任務

**沒有人答，照建議走：**

| 題 | 照哪個走 | 猜錯了要改哪裡 |
|---|---|---|
| `.log` 的行與 `.jsonl` 的事件怎麼對 | 以 `.jsonl` 的動作為準，只從 `.log` 取失敗那一行的訊息 | 合成資料的那一段，不動畫面 |

## Requirement 1: 一輪的紀錄是一份資料

**User Story:** 身為廠主，我希望每一輪的做了什麼、錯在哪、總結與花費合成一份，以便畫面一次拿到。

#### Acceptance Criteria

1. When 控制台被問某一筆任務的某一輪紀錄，the server shall 回一份包含站、開始時間、模型、成敗、總結、整輪總額與步驟清單的資料。
2. The server shall 以這一輪的 `.jsonl` 的動作為準列出步驟，不以 `.log` 的行為準。
3. When 這一輪的 `.jsonl` 帶有 `result` 事件，the server shall 從它取總結、整輪費用、整輪 token 與整輪時間。
4. If 這一輪還沒有 `result` 事件，then the server shall 把總結、整輪費用與整輪時間標成「還沒有」，步驟照寫。
5. If 任務編號或輪數沒有對到任何檔案，then the server shall 回「沒有這一輪」。

## Requirement 2: 每一步的 token 與費用

**User Story:** 身為廠主，我希望知道每一步花了多少，以便看出哪一步貴。

#### Acceptance Criteria

1. The server shall 讓每一步帶一個 token 數字，來源是同一步的 `turn` 事件的 usage。
2. When 一步同時下了好幾個指令，the server shall 把它們放在同一組，不拆成多步。
3. The server shall 用整輪的總額，按 token 種類的單價比例攤到每一步，得到每一步的費用。
4. The server shall 把每一步的費用標成「約」。
5. When 把所有步驟的約略費用加起來，the server shall 得到整輪的總額（四捨五入的差在一美分的千分之一以內）。
6. If 一步找不到對應的 `turn` 事件，then the server shall 把那一步的 token 與費用標成「沒有」，不拿別步的數字湊。
7. If 整輪沒有總額，then the server shall 把每一步的費用標成「沒有」。

## Requirement 3: 失敗與被擋的錯誤訊息

**User Story:** 身為廠主，我希望看到錯在哪，以便不用去翻整份 log。

#### Acceptance Criteria

1. The server shall 讓每一個失敗或被擋的指令帶成敗；被擋的另外標出被擋。
2. When 一個指令失敗或被擋且 `.log` 有對應的那一行，the server shall 取那一行的訊息當錯誤訊息。
3. The server shall 依出現順序把 `.jsonl` 的失敗事件與 `.log` 的失敗行一一對起來，不用時間對。
4. If `.log` 是空的而 `.jsonl` 有內容，then the server shall 用 `.jsonl` 列出動作，並把錯誤訊息標成「沒有存」。
5. If `.log` 的失敗行比 `.jsonl` 的失敗事件少，then the server shall 把對不上的那幾個指令的錯誤訊息標成「沒有存」。
6. If `.log` 與 `.jsonl` 都沒有內容，then the server shall 讀這一輪的 Docker log 當紀錄的內容，並標明來源是 Docker。
7. If 兩個檔案都沒有內容且 Docker 也讀不到，then the server shall 回「這一輪沒有紀錄」並寫明讀不到的原因。

## Requirement 4: 正在跑與跑完一樣

**User Story:** 身為廠主，我希望工人還在跑的時候也能看，以便知道它卡在哪。

#### Acceptance Criteria

1. The server shall 對正在跑的輪與跑完的輪，讀同一份 `.log` 與 `.jsonl`。
2. When 一輪還在寫，the server shall 回目前已寫的部分，不等它寫完。
3. When 被問一輪，the server shall 向 Docker 問這一輪的工人還在不在跑，並把「在跑」與「不在了」放進紀錄。
4. If Docker 讀不到，then the server shall 把「還在不在跑」標成「讀不到」，不當成「不在了」。
5. If 檔案最後一行寫到一半，then the server shall 略過那一行，不讓整份紀錄讀失敗。

## Requirement 5: 顯示前先遮憑證

**User Story:** 身為廠主，我希望紀錄裡不會出現憑證，以便放心看。

#### Acceptance Criteria

1. The server shall 在回傳之前，對所有來自 `.jsonl` 的指令、輸入與總結文字遮憑證，使用跟 `.log` 同一套樣式。
2. The server shall 在遮憑證之後才截斷過長的文字。
3. The server shall 把路徑前面的 worktree 那一段拿掉，只留專案內的相對路徑。
4. The server shall 不在回傳的資料裡帶 `.jsonl` 的原始行。

## Requirement 6: 預覽與展示

**User Story:** 身為廠主，我希望預覽與展示版也看得到紀錄的樣子，以便驗證站有東西可以操作。

#### Acceptance Criteria

1. Where 來源是初始資料，the server shall 從 `seed/` 讀同樣形狀的紀錄，不讀真的 `.factory/runs/`。
2. The 初始資料 shall 至少涵蓋：成功的一輪、有失敗與被擋的一輪、正在跑的一輪、`.log` 是空的一輪。
3. The server shall 不碰真的 Docker 當來源是初始資料。

## Requirement 7: 不傷現有的東西

**User Story:** 身為廠主，我希望這一筆合併之後，現有的頁面照常能用。

#### Acceptance Criteria

1. The server shall 讓現有兩個讀取路由的回應跟合併前一樣。
2. The server shall 只讀 `.factory/runs/`、`.factory/traces/` 與 Docker，不寫、不刪任何檔案。
3. The server shall 只對 Docker 下 `ps`、`inspect`、`logs`。
4. While 這一筆任務沒有任何存下來的輪，the server shall 回空的清單，不報錯。
5. While 單一次請求，the server shall 最多讀這一輪的兩個檔案與 Docker 一組查詢。
