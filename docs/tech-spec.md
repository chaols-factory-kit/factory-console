# 技術規格 — factory-console

白話規格在 `../SPEC.md`。這一份描述架構與程式碼的形狀，會隨實作反覆調整。

---

## 技術棧

全部用 TypeScript。前後端同一種語言、同一套工具鏈。

| 層 | 用什麼 |
|---|---|
| 執行環境 | Node 26（Active LTS，支援到 2029-04-30） |
| 後端 | Hono。綁 `127.0.0.1`，檢查 Host 與 Origin |
| GitHub | Octokit。權杖在 server 端用 `gh auth token` 拿，前端碰不到 |
| 前端 | React + Vite，元件庫 Mantine，產品產線圖 React Flow。樣式全部在建置時產出成靜態 CSS，執行時不插 `<style>`。新寫的 CSS 一律用 `*.module.css`（建置時 class 自動加上獨一無二的後綴），不再加全域 class，免得跨元件撞名。測試找元素用 `role` 或 `data-*`，不用 class 名稱。舊的全域 CSS（`src/web/styles.css`、`src/web/updatelog/updatelog.css`、`src/web/mobile/mobile.css`）改到哪一塊再順手搬文字角色與資料呈現照 `docs/design-system.md` |
| 測試 | Vitest |
| 資料庫 | 不用。控制台不存狀態 |

### 指令

```
npm ci                  # 裝依賴
npm test                # vitest run
npm run build           # tsc 檢查型別，vite build 前端到 dist/web，server 建到 dist/server
npm start               # node dist/server/main.js
npm run seed:verify     # 檢查 seed/ 涵蓋每一種情況
npm run check:secrets   # 掃 dist/ 有沒有像憑證的字串
npm run check:node      # Node 版本低於最低修補版本就失敗
npm run check:lockfile  # package-lock.json 單獨變動就失敗
npm run check:fs-reads  # src/server/ 直接讀檔（繞過 fs-cache）就失敗
```

### 測試慣例

**比對初始資料的筆數或清單時，從 `seed/` 讀出來比，不要寫死數字。** 例如任務的編號清單，從 `seed/issues/` 列（一筆一檔，`<編號>.json`）；動作紀錄的檔案清單，從 `seed/traces/` 列。

寫死的數字跟初始資料是兩份真相。每加一筆初始資料，就有一條無關的測試變紅，下一個工人要花回合去修（#52 寫死 15、#79 寫死 23、#104 寫死檔案清單）。

要驗的是「某一筆在不在、長什麼樣」，就直接寫那一筆。要驗的是「全部都有」，就跟 `seed/` 比。

**開 PR 或推上去之前跑 `npm run test:related`，不跑整套。** 它只跑跟這個分支的改動有關的測試：跟 `origin/main` 的分岔點比，還沒 commit 的與新檔案也算。整套 `npm test` 由 CI 跑，紅了不能合併。

**整批一輪只跑一次：都改完了、推上去之前才跑。** 一輪是工人從開始到結束的那一次。

| 什麼時候 | 跑什麼 |
|---|---|
| 還在改 | 只跑自己改到的那幾支：`npx vitest run <檔案>` |
| 都改完了。改到畫面的，先在預覽裡看過 | `npm run test:related`，一次 |
| 整批跑出紅的，或跑完之後又改了東西 | 不重跑整批。跑紅的那幾支與改到的那幾支，再跑 `npx tsc --noEmit`，都過了就推，其餘交給 CI |

PR 內文寫明整批跑完之後又改了什麼、重跑了哪幾支。為什麼：2026-12-29 到 12-30 的 138 輪裡，等重跑的時間約 13 小時，占實作站的兩成；CI 跑整套約 6 分鐘，這裡跑一次相關的多半要 12 分鐘。

- 挑法在 `scripts/test-related.mjs`：順著 import 往上找，再加上用字串提到檔名的、列到那個資料夾的。`vitest --changed` 只看 import，直接讀檔案的測試它挑不到（#3132）。
- 加 `-- --list` 只列出會跑哪幾支。
- 檔名是組出來的（例如 `${name}.css`）它挑不到。知道有哪一支守著你改的東西，就自己加跑。
- 改到 `package.json`、`vitest.config.ts` 這類影響全部測試的檔案，它不展開成整套，會印出來。
- 先用 `-- --list` 看支數，超過 100 支就放背景跑，等它結束的通知。最近的 PR 多半挑到 100 到 300 支；機器忙時 100 支量到 6 分鐘（#3132）。

**真的要跑整套，一律放背景。** 它在工人機器上要 11 分半到 14 分鐘（#3015 連跑三次：811、838、692 秒，同時另有 1 到 2 個工人；另有 3 個工人時量過一次，約 19 分鐘），超過一次指令的 10 分鐘上限。

計時類測試（`runningLog.cost`、`StationRunningLog.budget`）並行時可能誤紅：單獨重跑那一支，過了就在 PR 內文寫明重跑過、量到多少（#2386、#2389、#2392、#2409、#2414、#2443、#2475、#2510）。

**全站守門測試**。碰到左邊那一種改動，右邊那一支會擋。改到 `src/web/`，`npm run test:related` 一定會帶上這四支：

| 改動 | 會擋的測試 |
|---|---|
| 新增讀 `line.stations` 或 `line.edges` 的檔案 | `src/web/poll/mergeSlim.test.tsx`：補它的讀取點清單 |
| 畫面用原生控件 | `src/web/noDefaultControls.test.ts`：改用 Mantine 元件 |
| 加或拿掉區塊的說明 | `src/web/help/coverage.test.ts` |
| 圖示 | `src/web/icons/guard.test.ts` |

這幾支只在 CI 紅了才被發現，退回一輪（`mergeSlim` #2387、#2496、#2504、#2507、#2513；`noDefaultControls` #2384、#2387、#2391）。

### Node 的版本規則

Node 幾乎每個月都有安全更新，而且常是高風險。所以選對版本線不夠：

1. **鎖版本線，也鎖最低修補版本。** `package.json` 的 `engines` 寫 `>=26.13.1 <27`，加一份 `.nvmrc`。每次 Node 發安全更新，把最低版本往上調。
2. **CI 擋過期版本。** 跑在低於最低修補版本的 Node 上就不過。`npm audit` 擋已知的套件漏洞。
3. **只用偶數版的 LTS。** 奇數版沒有 LTS，幾個月就停止支援。
4. **在版本線停止支援之前換掉它。** 26 停在 2029-04-30。

這是**起始值**，不是決定。建廠產線第二站給一個預設值，因為第五站的驗收要一個跑得起來的空產品。

**它可以被一筆任務換掉。** 換的時候改這一節、改 `.factory/contract.json`、改 `.factory/checks.json`，不改 `fac-*`。清單見腳手架的 `docs/product-contract.md` 第 8 節。

2026-12-02 廠主選定。原本建議 Node 22，廠主提醒版本安全，改成 Node 26：22 已在維護期，2027-04-30 停止支援。

---

## 架構規則

這些規則不能改。它們限制架構，不限制技術棧。

1. **前端不持有任何可以直接存取資料的憑證。** 只准 PKCE flow，session 存 HttpOnly cookie。
2. **預覽碰不到生產。** 它跑在 CI 的一次性容器裡，沒有任何帳號，也拿不到生產的密鑰。
3. **測試帳號的登入方式只開在預覽。**
4. **預覽外面連不到。** 它只在那台 CI 機器上開著。
5. **生產密鑰不進工人的執行層。** 工人只能觸發部署，不能讀密鑰。

第 4 題答「會」時再加三條，見 `.factory/security.md`。

---

## 部署

**預覽不寫在這裡。** 它是工廠基礎設施：CI 上的一次性容器，起法寫在 `.factory/contract.json` 的 `preview`。

這一節只寫**生產**。生產部署在哪是產品的需求，由規格站決定，一筆任務換得掉。

建廠給的起始值是「合併就是上線」：沒有部署這一步，上線站做完確認就關掉任務。第一筆決定生產部署的任務把它換掉。

| | |
|---|---|
| 生產部署 | 廠主筆電上的 systemd user 服務 `factory-console`。沒有部署平台 |
| 怎麼觸發 | 兩條路都叫起 `factory-console-update`，由 `scripts/auto-update/run.mjs` 負責。一，timer 每分鐘一次。二，`.path` 單元（`factory-console-update.path`）盯觸發檔 `<工廠目錄>/.factory/deploy/request`，上線站用 `.factory/deploy-wait.py` 寫它，一變動就起一輪。更新程序不讀觸發檔，只認它叫起的這件事。工廠目錄由環境變數 `AUTO_UPDATE_FACTORY` 給（service 範本裡一行，廠主填）；沒設就不寫狀態檔 |
| 換版間隔 | 兩次換版之間最短 5 分鐘。觸發檔引起的更新也受這個限制。間隔內有新 commit，不換，把 `state/queued` 寫成「排隊中」記號（一行，只含時間與 commit）。`state/last-swapped` 記上次換版成功的時間 |
| 怎麼確認 | 上線站用 `.factory/deploy-wait.py` 寫觸發檔，然後等狀態檔 `<工廠目錄>/.factory/deploy/status.json`，等多久由 `factory.json` 的 `deploy.wait_minutes` 定。`run.mjs` 在每一個結局寫它（`wait`、取 main 失敗、沒有 `current`、換回失敗不寫），內容只有四個欄位：`commit`（跑著的 commit）、`result`（`ok`、`rolled_back`、`failed`）、`tried`（這一輪試的 commit）、`at`（UTC ISO 8601）。格式由腳手架 `docs/factory.md` 5.6.3 定。`run.mjs` 重啟後打 health，不過就換回去，並把那個 commit 寫進狀態目錄的 `last-failed`。壞了看狀態檔、`last-failed` 與 `factory-console-update` 的 journal |

### 確認上線

| 要確認 | 怎麼確認 |
|---|---|
| 狀態檔 | `.factory/deploy/status.json`。`result` 是 `ok`，而且 `commit` 是要確認的 commit 或它的後代（或只差 `specs/`、`docs/`），就算上去了。`at` 沒變表示那一輪沒寫，不是成功 |
| 回應得了 | `curl -fsS http://127.0.0.1:4870/api/health`。回 `ok` 只證明服務活著，不證明版本 |
| 跑著的 commit | `~/.local/share/factory-console/current` 這個 symlink 指向的目錄名。確認某個 commit 上線了沒有，就拿該目錄名與該 commit 比對 |
| 兩者不同 | 看該 commit 與跑著的 commit 之間改到的檔案。全部在 `specs/` 或 `docs/` 底下，落後是正常的，該 commit 算已上線。有任何一個不在，該 commit 還沒上線，要看更新程序的紀錄 |
| 跑著的 commit 與 main 不同，而 `queued` 存在 | 排隊中，不是失敗。等間隔過了會換。失敗看 `last-failed` |
| 更新程序的紀錄 | systemd 的 journal，單元是 `factory-console-update` |

換的時候守一條：**生產的密鑰由生產部署那一邊注入，工人讀不到。**

---

## 資料

| | 預覽 | 生產 |
|---|---|---|
| 位置 | 不用資料庫。預覽讀 `seed/` | 不用資料庫。讀 GitHub |
| email + password | 不適用。沒有登入 | 不適用 |
| 第三方 OAuth | 不適用 | 不適用。憑證是 server 端跑 `gh auth token` 拿的 |

初始資料在 `seed/`。重置指令是 `npm run seed:verify`。`seed` 模式只讀不寫，所以重置就是確認初始資料完整。

`CONSOLE_SOURCE=seed` 環境變數蓋過設定檔的 `source`，只認 `seed`。`seed` 模式不跑 `gh auth token`，一律當沒有憑證。

區網模式預設要配對。設定檔的 `lan_pairing` 設成 `false`，或環境變數 `CONSOLE_LAN_PAIRING=0`，才關掉配對；預設是要配對。

**每個預覽有自己的一份資料，在它自己的容器裡。** 託管的資料庫或認證，預覽要在容器裡有替身。

---

## 資料模型

控制台不存資料。下面是 server 算好交給前端的形狀，每一次請求重算。型別寫在 `src/shared/model.ts`，server 與前端共用。

| 模型 | 欄位 |
|---|---|
| `Console` | 看的 `repo`、`has_credential`、`source` |
| `Task` | 編號、標題、內文、開或關、狀態標籤、類型標籤、等級、`Line`、對應的 `PullRequest`、選填的 `closed_at`（關掉的任務才有，ISO 字串）、選填的 `wont_do`（只有 `true`：已關的任務帶 `fac-wont-do`，或 GitHub 的關閉原因是 `not_planned`） |
| `Line` | 七個 `StationView`、全部 `PathEdge`、現在所在的站、上一個狀態、是否異常、等廠主做什麼 |
| `StationView` | 站名、走過沒、是不是現在、skill 名稱、標籤事件、留言、派工紀錄、動作紀錄、沒走過時的說明 |
| `LabelEvent` | 標籤、貼或撕、時間、誰 |
| `Comment` | 全文、時間、歸到哪一站、是不是推定 |
| `PathEdge` | 從、到、走過幾次、在不在一定畫的路上 |
| `DispatchRecord` | 原始簽名、拆出來的標籤、`phase`、三道記號 |
| `PullRequest` | 編號、分支、狀態、CI 狀態、head commit、風險說明、風險說明看的 commit、證據、證據算不算數 |
| `SpecFeature` | 功能名稱、來源任務、`spec.json` 內容與 sha、三份文件各自的內容與 sha |
| `Relations` | `status`（`ok`、`unreadable`、`no-credential`）、父任務、子任務、擋住它的、它擋住的、提到它的、失敗時的原文。`status` 不是 `ok` 時其他欄位全空 |
| `GateSettings` | `status`（`ok` 或 `unreadable`）、失敗原文、五格（`gates`）、模式（`presets`）、五格現在的值（`cells`，每格 `stop`、`auto` 或 `unreadable`）、目前模式名（`preset`）、工人數（`parallel`，沒設是 `null`）、舊 autopilot 提示（`legacy`）、`factory.json` 的 sha、能不能存（`saveable`）。從 `gates.json` 與 `factory.json` 算出，不存任何狀態。另有 `EffectiveGates`：一筆任務實際用的五格、來源（自己、主任務、預設）、是不是多個 |
| `EventResult` | 成功與連結，或失敗與 GitHub 的狀態碼與原文 |
| `DispatchRun` | 正在跑沒、上一輪的派工清單、上一輪的原始輸出與錯誤輸出 |
| `RunRecordResult` | 一輪的合成紀錄。`status`（`ok`、`no-record`、`unreadable`）；`ok` 時是 `RunRecord`：站、開始時間、模型、結果、摘要、總額、`alive`（`running`、`gone`、`unknown`）、來源（檔案或 Docker）、每一步的指令與 token 與約略費用、Docker 退路的行。型別在 `src/shared/run-record.ts`，路由是 `GET /api/tasks/:number/runs/:n/record` |
| `ContainersResult` | `status`（`ok` 或 `unreadable`）；`ok` 時是 `ContainerView` 清單（名稱、站、`running` 或 `failed`、跑了多久、最後 200 行 log），`unreadable` 時是原因。不含容器 id |
| `HistoryResponse` | 一筆任務的完整歷史。`entries`（新到舊）每一列：時間、來源（`status`、`run`、`pr`、`decision`、`dispatch`）、一句白話、原始資料（`raw`）、選填的輪數。`failed`：讀不到的來源與原因，一個來源讀不到不影響其他。型別在 `src/shared/history.ts`，路由是 `GET /api/tasks/:number/history`，只讀 |
| `ScaffoldView` | 這座工廠跟腳手架的差異。`ok: false` 帶原因與查的時間；`ok: true` 是 `latest`（裝的版本、有沒有比較新的版本），或 `available`、`skipped`、`upgrading`、`waiting-owner`、`stopped`（現在與最新版、改動、三項檢查、停下來的原因、在哪一筆確認）。都帶 `card`（待決定的升級卡或 `null`）。從派工寫的 `.factory/dispatch-upgrade.json`、`.factory/manifest.json` 與升級任務推出，不存任何狀態。型別在 `src/shared/scaffold-diff.ts`，路由是 `GET /api/scaffold-diff`，只讀。帶 `fac-upgrade` 或 `fac-upgrade-skip` 的 issue 不是任務，任務清單與單筆讀取都不回它 |

完整定義見 `specs/console/design.md` 第 7 節。

### 重讀

`GET /api/poll`，只讀。回開著的任務；`open=` 帶的編號不在開著清單裡的，放進 `gone`。

已完成頁多帶 `closed_since=`（ISO 時間，讀不懂當沒帶）。server 從它往前 5 分鐘起，把那之後關掉的任務一併放進 `gone`（精簡版），用戶端沒看過它開著的也算。讀清單或某一筆失敗，`gaps` 有 `gone`，其他照回；用戶端下一次用原本的時間再要。規則見 `specs/done-page/design.md` 第 6 節 B5。

### 工廠外迴圈

`GET /api/outer-loop`，只讀。回 `{ ok: true, view }` 或 `{ ok: false, reason }`。型別與判斷在 `src/shared/outer-loop.ts`，路由在 `src/server/routes/outer.ts`。

| 項目 | 怎麼做 |
|---|---|
| 狀態檔 | 派工寫的 `<工廠目錄>/.factory/outer/<任務編號>.json`。`src/server/outer/state.ts` 經 `fs-cache` 讀，同目錄的其他檔案不讀。目錄由 `main.ts` 給，瀏覽器不能指定 |
| 讀不到 | 狀態檔壞掉、`stage` 認不得、任務清單讀不到，回 `ok: false`。目錄不存在是「還沒跑過」 |
| 頁首的狀況 | `GET /api/notify-watch` 的 `outer`，`?only=outer` 只回 `{ now, outer }`。`src/server/outer/status.ts` 每一次請求重算，不進任務暫存；同一刻的開著清單讀取併成一次（1 秒內重用）。讀不到是 `{ ok: false }`，不帶原因 |
| 比對與停下來 | `stage` 是 `check` 時 `phase` 跟正在改一樣是 `applying`。`blocked` 是自己的 `phase`，停在進行、要廠主決定，原因在 `apply.asked` |
| 憑證 | 狀態檔的每一個字串送出前過 `maskSecrets` |
| GitHub | 一次讀取只讀開著的任務清單一次。PR 只在 `apply.step` 到了合併之後用 `listPullsForTask` 找，找到記在記憶體 |
| 預覽 | 頁面網址帶 `?seed-outer=<種類>` 才有外迴圈任務，資料在 `seed/outer/<種類>/`。沒帶是「還沒跑過」 |

`GET /api/outer-loop/sources?issue=&problem=&from=&take=`，只讀。回一個問題的來源，點開才查。解析在 `src/server/outer/sources.ts`。狀態檔的 `run` 只跟列出來的檔名比對，不拼路徑。停在哪與平常的數字跟任務抽屜用同一支（`src/server/runs/round-at.ts`），不碰 Docker。

三條 POST 在 `src/server/routes/outer-actions.ts`。授權跟其他動作走同一支。送之前都重讀任務（直接問 GitHub）與狀態檔。

| 路由 | 請求內容 | GitHub 事件 |
|---|---|---|
| `/api/outer-loop/start` | 無 | 開一筆帶 `fac-outer` 的任務 |
| `/api/outer-loop/:issue/decision` | `k`、`version`、`decision`、退回要 `note` | 貼 `fac-outer-<approve｜decline｜return>-<k>-<version>`。退回先留言再貼 |
| `/api/outer-loop/:issue/choice` | `head`、`choice` | 貼 `fac-outer-<choice>` |

`choice` 送得出哪些，看停在哪裡：

| 情況 | `choice` |
|---|---|
| `blocked` | `drop`。沒有分支，不比 `head` |
| `different`，內容不一樣（`different` 有值） | `keep-<k>`、`drop-<k>`、`drop` |
| `different`，只有多出檔案或沒有記帳 | `keep-approved`、`keep-all`、`drop` |

決定的標籤帶建議的版本，照派工的格式；版本對不上派工不認。原有的任務動作（回答、換狀態、重跑、關閉、改模式）碰到 `fac-outer` 任務一律拒絕。

---

## 目錄結構

測試檔放在被測檔旁邊，檔名加 `.test`。

| 路徑 | 做什麼 |
|---|---|
| `src/server/` | server。`main.ts` 起點、`config.ts` 設定、`credential.ts` 憑證、`guard.ts` 擋外來請求與安全標頭、`app.ts` 路由 |
| `src/server/routes/` | 全部 API 路由，分讀、動作、派工 |
| `src/server/source/` | 讀取來源。`github.ts` 用 Octokit，`seed.ts` 讀 `seed/` |
| `src/server/local/` | 筆電上的兩個檔案：派工紀錄與動作紀錄 |
| `src/server/line/` | 產品產線推導 |
| `src/server/events/` | 送 GitHub 事件 |
| `src/server/specs/` | 讀與改規格檔案、三道核准 |
| `src/server/dispatch/` | 跑派工的子程序 |
| `src/server/monitor-log/` | 請求日誌：一行的格式、寫入與保留 30 天、日誌中介層。一般行記花幾毫秒，算到回應全部送完或連線中斷。唯讀路由讀取失敗回 502 時，`kind` 寫固定六種讀取失敗的種類之一（`read-failure.ts`），`errors` 指令另列在 `read_failures`，不算例外 |
| `src/server/docker/` | 讀 Docker 的容器與 log（只下 `ps`、`inspect`、`logs`）、遮憑證、預覽用的 `seed/containers.json` |
| `src/server/runs/` | 存下來的輪：`run-logs.ts` 列輪與讀 log，`run-record.ts` 合成一輪的紀錄，`run-record-seed.ts` 與 `seed.ts` 是預覽用的版本（讀 `seed/run-logs/`、`seed/run-records/`，不碰 Docker） |
| `src/shared/` | server 與前端共用的型別 |
| `src/web/` | 前端，React + Vite，輸出到 `dist/web` |
| `seed/` | 初始資料。合成的，不從真實任務複製 |
| `scripts/` | 檢查腳本：`check-secrets`、`check-node`、`check-lockfile`、`check-fs-reads`、`seed-verify` |
| `scripts/auto-update/` | 自動更新：`decide.mjs` 判斷、`run.mjs` 更新程序 |
| `scripts/console-release/` | 掛到別座工廠：`pack.mjs` 打包發行檔，`cli.mjs` 的 `install`、`update`、`rollback`，以及目錄配置、下載核對、挑埠、服務檔、換版 |
| `deploy/` | systemd user 的服務、timer 與 `.path` 單元範本，以及安裝說明 |
| `specs/` | 功能規格 |
| `dist/` | 建置輸出。不進版本控制 |

每一個檔案屬於哪一塊，見 `specs/console/design.md` 第 5 節。
