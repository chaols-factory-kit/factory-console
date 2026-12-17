# 實作任務 — run-record

三塊都沒有畫面，驗證站不錄影，證據指向測試。順序：第 1 塊 → 第 2 塊 → 第 3 塊。

- [x] 1. 型別與合成
- [x] 1.1 型別
  - 新增 `src/shared/run-record.ts`：`RunRecordResult`、`RunRecord`、`RunStep`、`RunCall`、`StepTokens`，欄位照 design 6.1
  - 可觀察完成狀態：`npm run build` 型別檢查過；`RunRecordResult` 有 `ok`、`no-record`、`unreadable` 三個狀態；`alive` 只有 `running`、`gone`、`unknown`；`RunCall.error` 只有文字、`not-saved`、`null` 三種
  - _Requirements: 1.1, 3.1_
  - _Boundary: 型別與合成_
- [x] 1.2 讀檔、分步與費用
  - _偏離原計畫：規格寫 `StepTokens` 取 `usage` 的同名欄位，但 `.jsonl` 裡實際是 `input_tokens` 等原名。改成兩種名字都收，輸出照規格的四個欄位。`startedAt` 沒有加 `export`（任務只列三個），在 `run-record.ts` 裡放了一份同樣的小函式_
  - 新增 `src/server/runs/run-record.ts`，把 `run-logs.ts` 的 `scanRuns`、`NAME_RE`、`reasonOf` 加 `export`（內容不動）
  - 讀這一輪的 `.jsonl` 與 `.log`，各最多開一次，最大 1 MiB 取尾端，符號連結不跟，最後一行與中間壞行略過
  - 依 design 6.1 把 `tool_use` 歸到後一個 `turn`，同一步多指令放同組；最後一批沒有 `turn` 的步驟 `tokens` 是 `null`
  - 按固定單價比例把 `result.total_cost_usd` 攤到有 `turn` 的步驟；沒有 `result` 事件時總額與每步費用都是 `null`
  - 函式收「`alive` 與 Docker 退路的結果」當參數，不自己碰 Docker
  - 可觀察完成狀態：測試用一份有三步、其中一步下兩個指令的 `.jsonl`，得到三步，其中一步的 `calls` 有兩筆；各步 `cost_usd` 加總與 `result` 的總額差在 0.00001 美元內；刪掉最後的 `turn` 後那一步的 `tokens` 與 `cost_usd` 是 `null`；刪掉 `result` 事件後 `total`、`summary`、`outcome` 與每步 `cost_usd` 都是 `null`、步驟照列；最後一行截半時不報錯，少那一行
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 4.1, 4.2, 4.5, 7.2_
  - _Boundary: 型別與合成_
- [x] 1.3 錯誤訊息配對、遮憑證與兩個檔案都空
  - _偏離原計畫：規格說 `.log` 失敗行以 `  失敗：` 開頭，實際 `stream-view.py` 的 `say()` 會在前面加「時:分:秒」。辨認的樣式改成行首可有時間再接空白與 `失敗：`／`被擋：`，測試兩種寫法都釘住_
  - 依出現順序把 `.jsonl` 的失敗與被擋事件，對 `.log` 以 `  失敗：`、`  被擋：` 開頭的行；不用時間
  - 每個字串：去 ANSI → `maskSecrets` → 拿掉 worktree 路徑 → 截斷；回傳不帶 `.jsonl` 原始行
  - 兩個檔案都沒內容：有 Docker 的行就回 `source: "docker"`，否則回 `no-record` 與原因
  - 可觀察完成狀態：測試中，`.log` 有兩行失敗而 `.jsonl` 有三個失敗，前兩個帶文字、第三個是 `not-saved`；`.log` 空時全部 `not-saved` 而步驟照列；被擋的指令 `status` 是 `blocked`；指令裡的 `ghp_` 開頭長字串回傳後是 `[已遮]`，且在超過截斷長度的字串尾端也遮得到；路徑裡的 worktree 前綴不見；回傳的 JSON 序列化後不含 `.jsonl` 裡的 `session_id` 與 `tools`；兩個檔案都空且沒有 Docker 行時回 `no-record` 且有原因
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 型別與合成_

- [x] 2. 還在不在跑與 Docker 退路
- [x] 2.1 找這一輪的容器、判斷還在不在、讀 Docker log
  - 新增 `src/server/docker/run-state.ts`：`findRunContainer`、`dockerLogOf`。在 `docker.ts` 把 `runErrorReason`、`failedReason`、`ID_RE` 加 `export`（內容不動）
  - 只下 `ps`、`inspect`、`logs`；`alive` 依 design 6.2 的表
  - 可觀察完成狀態：用假的 `DockerRun`，在跑的容器得到 `running`、已結束或沒有符合的得到 `gone`、`ps` 逾時或連不上得到 `unknown`（不是 `gone`）；假的 `DockerRun` 收到的每一組參數第一個都是 `ps`、`inspect`、`logs` 之一；一次 `findRunContainer` 只下一組 `ps` 加 `inspect`，`dockerLogOf` 之外不下 `logs`；同站有兩個容器時挑啟動最早且不早於這一輪的那一個；掃 `run-state.ts` 原始碼沒有 `rm`、`kill`、`stop`、`exec`、`run`、`start` 等其他子指令字樣
  - _Requirements: 3.6, 3.7, 4.3, 4.4, 7.3, 7.5_
  - _Boundary: 還在不在跑與 Docker 退路_

- [x] 3. 路由、初始資料與接線
- [x] 3.1 初始資料與 seed 版本
  - _偏離原計畫：design 寫 `docker.json` 放事先寫好的 `alive` 與退路的行，沒說怎麼對到哪一輪。做成以檔名（不含副檔名）為鍵的單一檔。seed 版本與真的版本共用 `run-record.ts` 新匯出的 `composeRun`（已知是哪一輪時的合成），並把 `seed.ts` 的 `seedRuns` 加 `export`，輪的順序因此沿用 `index.json`_
  - 新增 `seed/run-records/`：成功、有失敗與被擋、正在跑、`.log` 空、兩個檔案都空（含事先寫好的 `docker.json`）各一輪，檔名沿用 `seed/run-logs/index.json` 的鍵；內容合成，不含真憑證與 `/home/` 路徑
  - 新增 `src/server/runs/run-record-seed.ts`：讀它，不呼叫 Docker
  - `scripts/seed-verify.mjs` 加一段：檢查這五種都有、沒有憑證樣式
  - 可觀察完成狀態：`npm run seed:verify` 綠，且拿掉其中任何一種會紅；測試從 `seed/run-records/` 列出來比，不寫死筆數；seed 模式下回的紀錄跟 `RunRecordResult` 型別一致，正在跑那一輪 `alive` 是 `running`
  - _Requirements: 6.1, 6.2, 6.3_
  - _Boundary: 路由、初始資料與接線_
- [x] 3.2 路由與接線
  - _偏離原計畫：design 沒寫「兩個檔案都空才下 `logs`」怎麼不重開檔案。路由先用 `dockerLines: null` 合成一次，得到 `no-record` 且找得到容器才讀 Docker log 再合成一次，同一次請求的讀檔函式加一層記憶，檔案仍各只開一次。`run-record.ts` 另匯出 `startedAtOf`_
  - 新增 `src/server/routes/run-record.ts`：`GET /api/tasks/:number/runs/:n/record`，編號檢查同現有路由，`Cache-Control: no-store`；source 是 `seed` 走 3.1，否則走 1 與 2；`src/server/app.ts` 註冊它；`docs/tech-spec.md` 目錄結構與資料模型各補一列
  - 可觀察完成狀態：編號不合法回 400、沒有這一輪回 404「沒有這一輪」；任務沒有任何輪時 `/api/tasks/:number/runs` 仍回空清單；seed 模式下假的 `DockerRun` 一次都沒被叫；現有 `/runs` 與 `/runs/:n/log` 的既有測試不改、全綠；請求預算測試：一次請求 `.jsonl` 與 `.log` 各最多開一次、Docker 的 `ps`+`inspect` 最多一組、兩個檔案有內容時沒有 `logs`，超過就紅；`npm test`、`npm run build`、`npm run check:fs-reads` 全綠
  - _Requirements: 1.5, 6.3, 7.1, 7.2, 7.4, 7.5_
  - _Boundary: 路由、初始資料與接線_
- 驗證站證據：沒有可操作的畫面，證據指向測試與 `npm run seed:verify` 的輸出

## 跟別的規格重疊

由 `push-spec.sh` 比對後補寫。
