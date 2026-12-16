# 技術設計 — console-release

## 1. Overview

控制台發成 release，掛到別座工廠時用一組指令裝、升、退。三件事：

1. CI 在打版本標籤時把建置好的控制台打成一個檔案，附雜湊，發到 GitHub Releases。
2. 一支只用 Node 內建模組的命令列工具 `scripts/console-release/cli.mjs`，做 `install`、`update`、`rollback`。它跟著 release 檔案一起發，所以裝好之後 `update` 與 `rollback` 用裝好的那一份。
3. 每座工廠一個資料根目錄、一個 systemd user 服務、一份 `console.config.json`。

這座工廠自己的控制台走 `scripts/auto-update/`，不動它。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 發行檔、雜湊、CI 發版 | 畫面上的升級按鈕（照建議走，見 requirements） |
| install、update、rollback 三個指令 | 自動跟最新版、控制台自己檢查新版 |
| 每座工廠獨立的目錄、服務、埠 | 一份控制台切換多座工廠 |
| 版本寫進那座工廠的 `.factory/manifest.json` | 改 `src/server/config.ts` 的設定欄位 |
| `deploy/README.md` 加「掛到別座工廠」一節 | macOS、Windows、沒裝 Node 的機器 |

## 3. Boundary Commitments

| # | Boundary | 可以獨立完成的單位 |
|---|---|---|
| 1 | 發行檔 | 打包腳本、雜湊、CI 工作流程。做完能產出一個符合 Requirement 1 的檔案 |
| 2 | 安裝 | `cli.mjs install` 與它用到的共用函式庫（目錄配置、下載核對、埠、服務檔產生、manifest 寫入） |
| 3 | 更新與退回 | `cli.mjs update`、`rollback`，換版、健康檢查、自動退回 |
| 4 | 說明 | `deploy/README.md` 一節與 `docs/tech-spec.md` 的目錄結構補一列 |

順序：1 → 2 → 3 → 4。2 要有 1 的檔案格式；3 用 2 的共用函式庫；4 寫的是前三塊的實際指令。

## 4. Architecture

```mermaid
flowchart LR
  A[打版本標籤] --> B[CI 打包]
  B --> C[GitHub Release]
  C --> D[cli install / update]
  D --> E[資料根目錄]
  E --> F[systemd user 服務]
  F --> G[控制台]
  D --> H[工廠 manifest.json]
```

每座工廠的資料根目錄：

| 路徑 | 內容 |
|---|---|
| `<資料基底>/factory-console-<識別>/` | 這一份的根目錄 |
| `…/releases/<版本>/` | 解開的 release |
| `…/current` | symlink，指向跑著的版本 |
| `…/previous` | symlink，指向最近一個被換下來的版本 |
| `…/console.config.json` | 這一份的設定。不在 release 目錄裡，換版不動它 |

資料基底預設 `$XDG_DATA_HOME` 或 `~/.local/share`，從執行當下的環境取。

`src/server/config.ts` 的 `resolveConfigPath` 已經會從 `releases/<版本>` 往上兩層找到 `console.config.json`，`local_path` 在設定檔裡寫明，`isReleaseDir` 擋掉指到 release 目錄的情況。**所以這一筆不改 server。**

**識別**：工廠本機路徑的最後一段（只留 `a-z0-9-`），加上完整真實路徑雜湊的前 6 碼。同名不同路徑的工廠不衝突。

## 5. File Structure Plan

| 檔案 | 動作 | 所屬 Boundary |
|---|---|---|
| `scripts/console-release/pack.mjs` | 新增。收集要放進發行檔的東西、寫 `release.json`、算雜湊 | 1 |
| `scripts/console-release/pack.test.mjs` | 新增 | 1 |
| `.github/workflows/console-release.yml` | 新增。打 `v*` 標籤時跑建置、打包、發 release | 1 |
| `scripts/console-release/layout.mjs` | 新增。識別、路徑、symlink 切換 | 2 |
| `scripts/console-release/fetch.mjs` | 新增。下載、核對雜湊、解開 | 2 |
| `scripts/console-release/ports.mjs` | 新增。挑埠、檢查衝突 | 2 |
| `scripts/console-release/unit.mjs` | 新增。產生 systemd 服務檔 | 2 |
| `scripts/console-release/manifest.mjs` | 新增。讀寫 `console.version` | 2 |
| `scripts/console-release/cli.mjs` | 新增。`install` 子指令與參數解析 | 2 |
| `scripts/console-release/*.test.mjs` | 新增。各模組的測試 | 2 |
| `scripts/console-release/swap.mjs` | 新增。換版、健康檢查、退回 | 3 |
| `scripts/console-release/cli.mjs` | 修改。加 `update`、`rollback` | 3 |
| `scripts/console-release/swap.test.mjs` | 新增 | 3 |
| `deploy/README.md` | 修改。加「掛到別座工廠」一節 | 4 |
| `docs/tech-spec.md` | 修改。目錄結構加 `scripts/console-release/` | 4 |

`scripts/console-release/*.test.mjs` 由 vitest 跑（`scripts/auto-update/*.test.mjs` 已是這個做法），所以 CI 擋得到。

## 6. Components & Interfaces

### 6.1 發行檔（Full Block）

深度：Full Block。它決定什麼東西跑在廠主的機器上，而且含密鑰檢查。

| 項目 | 規定 |
|---|---|
| 檔名 | `factory-console-<版本>.tgz` 與同名加 `.sha256` |
| 版本 | 標籤去掉開頭的 `v`。標籤格式 `v<數字>.<數字>.<數字>`，其他標籤 CI 不發 |
| 內容 | `dist/`、`package.json`、`package-lock.json`、只含 production 的 `node_modules/`、`scripts/console-release/*.mjs`（不含 `*.test.mjs`）、`release.json` |
| `release.json` | `version`、`repo`（來自 CI 的 `GITHUB_REPOSITORY`，不寫死）、`node`（`engines.node`） |
| 不放 | `src/`、任何 `*.test.*`、`console.config.json`、`.env*`、`seed/`、`.factory/`、`specs/` |
| 雜湊 | SHA-256，`.sha256` 檔一行：雜湊與檔名 |
| 自檢 | 打包完在 CI 裡跑 `scripts/check-secrets.mjs` 掃一次解開後的內容；找得到 `src/` 或測試檔就失敗 |

`pack.mjs` 介面：`pack({ root, version, repo, outDir }) → { archive, sha256File, files }`。`files` 是放進去的清單，給測試比對。

CI 工作流程用 `contents: write`，只在 `v*` 標籤上跑，用 `GITHUB_TOKEN` 發 release。權限只開在這個工作流程，不動 `factory-checks.yml`。

### 6.2 共用函式庫（Full Block）

深度：Full Block。碰檔案系統、下載、systemd，錯了會裝壞機器。

所有外部動作（`gh`、`systemctl`、`fetch` 健康檢查、時鐘、檔案系統根）都由參數注入，測試用假的。沿用 `scripts/auto-update/run.mjs` 的 `deps` 做法。

| 函式 | 簽名 | 邊界條件 |
|---|---|---|
| `factoryId(path)` | → `string` | 路徑不存在就丟錯；用真實路徑算雜湊 |
| `rootOf(base, id)` | → 根目錄路徑 | 不建目錄 |
| `download({ gh, repo, version, dest })` | → `{ archive, sha256File }` | 用 `gh release download`，憑證由 `gh` 自己管，不經過這支程式 |
| `verify(archive, sha256File)` | → 通過或丟錯 | 對不上丟 `hash-mismatch`，**呼叫端不得在這之後解開** |
| `extract(archive, destDir)` | → 解到 `destDir` | 先解到 `destDir.partial`，成功才改名；失敗刪掉 `.partial` |
| `pickPorts({ base, probe, want })` | → `{ port, annotate_port }` | 見 7 節 |
| `renderUnit({ id, root, nodePath })` | → 服務檔文字 | 不寫使用者名稱、家目錄；用 `%h` 與傳進來的路徑 |
| `switchCurrent(root, version)` | → 切換 symlink | 先建暫時 symlink 再 `rename`，不留下沒有 `current` 的瞬間 |
| `writeManifestVersion(factoryPath, version)` | → 寫入 | 沒有 `.factory/manifest.json` 就丟錯，不建；只改 `console.version`，其餘欄位原樣保留 |

### 6.3 install（Full Block）

`node cli.mjs install --factory <本機路徑> --version <版本> [--port N] [--annotate-port N] [--repo <owner/name>]`

| 步驟 | 失敗時 |
|---|---|
| 1. 解出工廠真實路徑、算識別、檢查 `…/console.config.json` 不存在 | 已存在：不動任何東西，說明改版本請用 `update`（R2.5） |
| 2. 下載、核對雜湊 | 對不上：結束，沒有解開、沒有寫服務或設定（R2.2） |
| 3. 解到 `releases/<版本>`、`current` 指過去 | 失敗：刪掉這一次建的目錄 |
| 4. 挑埠或驗證廠主指定的埠 | 衝突：在寫任何檔之前失敗（R4.2）。所以這一步排在 3 之前做；上表為了讀起來順序放這裡 |
| 5. 寫 `console.config.json`：`local_path`、`repo`、`port`、`annotate_port` | — |
| 6. 寫服務檔到 `~/.config/systemd/user/`，`daemon-reload` | — |
| 7. 寫 `manifest.json` 的 `console.version` | — |
| 8. 印網址與埠，印啟用指令 | — |

**實際執行順序：4 → 1 → 2 → 3 → 5 → 6 → 7 → 8。** 所有可能失敗又不能留下痕跡的檢查在前。

`repo` 預設從那座工廠的 `git remote get-url origin` 推（沿用 `config.ts` 的 `repoFromOrigin` 邏輯，推不出來就要求 `--repo`）。`console.config.json` 不寫 `source`、`account`、任何憑證（R2.7）。

啟用不由安裝程序做：它印出 `systemctl --user enable --now <服務名稱>`，由廠主下。理由：R3.2 寫「廠主啟用那個服務」。

### 6.4 服務檔（Full Block）

| 欄位 | 值 |
|---|---|
| 檔名 | `factory-console-<識別>.service` |
| `WorkingDirectory` | `<根目錄>/current` |
| `Environment` | `CONSOLE_CONFIG=<根目錄>/console.config.json` |
| `ExecStart` | `<node 的絕對路徑> dist/server/main.js`。node 路徑取自執行安裝當下的 `process.execPath` |
| `Restart` | `on-failure` |
| `WantedBy` | `default.target` |

不放 `User=`、不放密鑰。憑證照舊由控制台執行時跑 `gh auth token` 拿，跟 `gh` 登入的那個使用者一起（`docs/tech-spec.md` 資料一節）。

R3.4 由 `local_path` 指向那座工廠、設定檔只列一座工廠達成；控制台沒有讀其他工廠的路徑。R3.5 由既有的 `resolveLocalPath` 達成，這一筆加一條測試確認服務檔不含 `releases` 在 `local_path` 裡。

### 6.5 update 與 rollback（Full Block）

`node cli.mjs update --factory <路徑> [--version <版本>]`、`node cli.mjs rollback --factory <路徑>`。

update：

| 步驟 | 失敗時 |
|---|---|
| 沒給版本 | 用 `gh release list` 列版本，結束，不動任何東西（R5.6） |
| 下載、核對、解到 `releases/<新版本>` | 保持原本的版本不動，說明失敗在 `download`、`verify`、`extract` 哪一步，刪掉新目錄（R5.3） |
| `previous` 指向舊的 `current`，`current` 切到新的 | — |
| `systemctl --user restart <服務>` | — |
| 打 `http://127.0.0.1:<port>/api/health`，最多 30 次、每次間隔 1 秒 | 都沒回 `ok`：把 `current` 切回、`previous` 還原、再 restart，說明（R5.4） |
| 寫 `console.version`，不碰 `console.config.json`（R5.5） | — |
| 清掉比 `previous` 更舊的 `releases/*` | — |

`port` 從 `console.config.json` 讀。

rollback：沒有 `previous` 就說明並結束（R6.3）。有就 `current` 與 `previous` 互換、restart、寫回 `console.version`。不下載，不打網路（R6.4）；不做健康檢查退回，因為它本身就是退回。連續退回兩次會回到原版本，說明裡寫出來。

`releases/` 只留 `current` 與 `previous` 指到的（R6.1）。

### 6.6 說明（Summary Only）

`deploy/README.md` 加「掛到別座工廠」一節：安裝、更新、退回的指令、埠的規則、取得 `cli.mjs` 的第一步（`gh release download` 取檔、核對、解開、執行解開後的 `cli.mjs install`）。寫明這座工廠自己的控制台走自動更新。全部用 `<工廠路徑>`、`<版本>` 這類佔位，不放使用者名稱或家目錄。

## 7. Data Models

`console.config.json`（安裝產出）：

| 欄位 | 值 |
|---|---|
| `local_path` | 工廠真實路徑 |
| `repo` | `<owner>/<name>` |
| `port` | 整數 |
| `annotate_port` | 整數，不等於 `port` |

`release.json`：`version`、`repo`、`node`。

工廠 `.factory/manifest.json`：只動 `console.version`（字串）。

**挑埠規則**：

1. 收集這台機器上別份控制台已佔的埠：掃資料基底下全部 `factory-console-*/console.config.json` 的 `port` 與 `annotate_port`，加上這座工廠自己控制台的預設 4870、4879（沒有設定檔時也算它占著）。
2. 從 4880 起，每次兩個一組（`port` 與 `port+1`）往上找，兩個都不在占用清單、而且 `probe`（綁 `127.0.0.1` 試開再關）都成功的第一組。
3. 找到 65000 還沒有就失敗。
4. 廠主指定了，就只驗證：撞清單或 `probe` 失敗就失敗，不替他換。

## 8. System Flows

```mermaid
flowchart TD
  A[update 指令] --> B{有給版本}
  B -- 沒有 --> C[列版本結束]
  B -- 有 --> D[下載核對解開]
  D -- 失敗 --> E[原版本不動]
  D -- 成功 --> F[切 current 並重起]
  F --> G{health 回 ok}
  G -- 是 --> H[寫 console.version]
  G -- 否 --> I[切回舊版重起]
```

這一塊沒有輪詢、計時器或每次請求都會跑的路由。唯一重複的是 update 的健康檢查：每秒一次、最多 30 次、一次一個本機請求，只在廠主下 update 的那一輪出現。上線之後常駐的控制台不多做任何事（R5.1：控制台不檢查新版）。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 發行檔內容 | `pack.test.mjs`：建一個假的 root，打包，列清單。斷言沒有 `src/`、`*.test.*`、`console.config.json`；有 `dist/`、`release.json`、`.sha256`；檔案內容用 `check-secrets` 掃過 |
| 雜湊對不上 | 竄改 archive，`install` 失敗，目錄下沒有 `releases/<版本>`、沒有服務檔、沒有 `console.config.json` |
| 不寫死 | 用兩個不同的假家目錄與使用者名稱跑 install，輸出的服務檔與設定檔不含任何一方的字串；README 不含 `/home/` 與已知帳號字串 |
| 已裝過 | 第二次 install 不改 `console.config.json` 的內容與修改時間 |
| 埠 | 假 `probe`：全空時挑 4880/4881；4880 被占時挑 4882/4883；別份設定占著的略過；指定的撞了就失敗；`port` 不等於 `annotate_port` |
| 更新成功 | 假 `gh`、假 `systemctl`、假 health 回 ok：`current` 指到新版、`previous` 指到舊版、`console.version` 是新版、`console.config.json` 位元組不變 |
| 更新時 health 不回 | 假 health 一直失敗：`current` 回到舊版，`console.version` 不變，輸出說明 |
| 更新時下載或核對失敗 | `current` 不動、新目錄不留 |
| 沒給版本 | 只呼叫列版本，沒有任何寫入 |
| 退回 | 有 `previous`：互換並寫回版本；沒有：說明且沒有寫入；整個過程假 `gh` 被呼叫 0 次 |
| 服務檔 | 渲染結果含 `CONSOLE_CONFIG`、`WorkingDirectory=<根目錄>/current`、`Restart=on-failure`；不含 `User=` |
| 請求預算 | 一次 update 的 health 呼叫最多 30 次，超過就紅；install 與 rollback 的 health 呼叫為 0 |

## 10. Integration & Migration Notes

1. 第一塊合併後，由廠主打第一個版本標籤，CI 才會有第一個 release。之後的塊在沒有 release 時用假的 `gh` 測，不等它。
2. 這座工廠自己的控制台不遷移。兩套並存：自己的走 `<資料基底>/factory-console/`，掛上去的走 `<資料基底>/factory-console-<識別>/`，名字不撞。
3. 安裝時 `.factory/manifest.json` 會被改，是那座工廠 working tree 的一個未 commit 變更。要不要 commit 是那座工廠的事，這一筆不替它 commit。
4. 預設埠避開 4870、4871、4879（自己的控制台、展示版、方案埠），所以從 4880 起。

## 11. Open Questions / Risks

| # | 項目 | 影響 |
|---|---|---|
| 1 | `playwright` 在 `dependencies` 裡，打進 production `node_modules` 會讓檔案很大 | 實作站量尺寸；超過 GitHub Release 單檔限制（2 GB）之前都不擋。要拆是另一筆任務 |
| 2 | 第一個 `cli.mjs` 要從 release 取得，廠主得先手動 `gh release download` 一次 | 說明寫清楚。要做成單一 `curl` 的引導腳本是另一筆任務 |
| 3 | `gh release download` 靠廠主機器上已登入的 `gh`，控制台 repo 是私有也行 | 沒登入時失敗並說明，不寫任何憑證 |
| 4 | `manifest.json` 是那座工廠 repo 裡的共用檔，腳手架的雜湊可能守它 | 只動 `console.version`，腳手架 `docs/factory.md` 已定義這一欄。若雜湊守的範圍把它算進去，在「工廠回饋」回報 |
| 5 | 沒有時鐘注入以外的時間依賴 | 無 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.3、R1.5 | 6.1 發行檔 |
| R1.4 | 6.1 發行檔的自檢與 `pack.test.mjs` |
| R2.1 | 6.3 步驟 2、3；6.2 `download`、`verify`、`extract` |
| R2.2 | 6.3 實際執行順序；6.2 `verify` |
| R2.3 | 6.3 步驟 7；6.2 `writeManifestVersion` |
| R2.4 | 6.3 步驟 5；7 節 `console.config.json` |
| R2.5 | 6.3 步驟 1 |
| R2.6、R2.7 | 6.2 `renderUnit`；6.3 步驟 5；9 節「不寫死」 |
| R3.1、R3.2 | 6.4 服務檔；6.3 末段 |
| R3.3、R3.4、R3.5 | 6.4 服務檔 |
| R4.1–R4.3 | 6.2 `pickPorts`；7 節挑埠規則 |
| R4.4 | 6.3 步驟 8 |
| R5.1 | 8 節末段 |
| R5.2、R5.3、R5.5、R5.6 | 6.5 update |
| R5.4 | 6.5 update 的 health 一列 |
| R6.1–R6.4 | 6.5 rollback 與末段 |
| R7.1–R7.3 | 6.6 說明；9 節「不寫死」 |

每一塊都對得到驗收條件：Boundary 1 對 R1，2 對 R2、R3、R4，3 對 R5、R6，4 對 R7。
