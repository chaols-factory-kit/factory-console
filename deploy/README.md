# deploy

控制台（生產）在廠主筆電上跑成 systemd user 服務 `factory-console`。timer 每分鐘叫起 `factory-console-update`，由 `scripts/auto-update/run.mjs` 取 main、建置、換版。

這裡只有範本與說明。安裝由廠主在自己的筆電上做。這些檔案不含憑證，也不含任何密鑰值；生產的密鑰由 `factory-console` 服務那一邊注入。

根目錄預設 `~/.local/share/factory-console/`，下面簡稱 `<根目錄>`。要換位置，設環境變數 `AUTO_UPDATE_ROOT`。

## 第一次遷移

遷移之前，舊的 `console-update` 照常用。

1. 建根目錄：`mkdir -p <根目錄>/releases <根目錄>/state`。`run.mjs` 預設在 `<根目錄>/repo` 取 main，所以也在那裡放一份 clone。
2. 從 `<根目錄>/repo` 開 worktree 到第一個 `releases/<commit>`：`git -C <根目錄>/repo worktree add --detach <根目錄>/releases/<commit> <commit>`，`<commit>` 是現在跑的那一版。進去 `npm ci`、`npm run build`。不要搬工廠的主 checkout，搬了工廠會壞。
3. `current` 指過去：`ln -sfn <根目錄>/releases/<commit> <根目錄>/current`。
4. 把設定檔放到根目錄：`cp <現在跑的目錄>/console.config.json <根目錄>/console.config.json`。控制台換 release 之後，從這裡讀到同一份設定，`local_path` 不會因為換目錄而丟掉。服務檔也可以明講位置，在 `[Service]` 加 `Environment=CONSOLE_CONFIG=<根目錄>/console.config.json`（可選）。不要把設定檔內容貼進文件或 commit。
5. 把 `factory-console` 服務的 `WorkingDirectory` 改成 `<根目錄>/current`，再 `systemctl --user daemon-reload`、`systemctl --user restart factory-console`。
6. 讓 timer 找得到 node：先 `mkdir -p ~/.local/lib`，再 `ln -sfn "$(dirname "$(command -v node)")" ~/.local/lib/factory-console-node`。範本的 `PATH` 從這個固定連結找 node 與 npm。
7. 安裝並啟用 timer：把 `factory-console-update.service` 與 `factory-console-update.timer` 複製到 `~/.config/systemd/user/`，然後 `systemctl --user daemon-reload`、`systemctl --user enable --now factory-console-update.timer`。
8. 停用 `console-update`：不要再手動跑 `~/.local/bin/console-update`，也停掉任何叫起它的排程。

已安裝的範本要更新：手動複製新的 `factory-console-update.service` 到 `~/.config/systemd/user/`，再 `systemctl --user daemon-reload`。順序是先 `ln -sfn`（第 6 步），再複製。

## 觸發

上線站寫觸發檔 `<工廠目錄>/.factory/deploy/request`，`.path` 單元看到它變動，就叫起 `factory-console-update` 跑一輪。更新程序不讀觸發檔的內容。每一輪跑完，把結果寫到 `<工廠目錄>/.factory/deploy/status.json`，上線站讀它。`<工廠目錄>` 是工廠主 checkout 的絕對路徑。

1. 建目錄：`mkdir -p <工廠目錄>/.factory/deploy`。`.path` 盯的目錄必須在，更新程序不會替你建。
2. 改路徑：把 `factory-console-update.path` 的 `PathChanged=` 換成 `<工廠目錄>/.factory/deploy/request`；把 `factory-console-update.service` 的 `Environment=AUTO_UPDATE_FACTORY=` 換成 `<工廠目錄>`。單元不能讀環境變數，所以兩處都要自己寫。
3. 安裝：把 `factory-console-update.path` 與更新後的 `factory-console-update.service` 複製到 `~/.config/systemd/user/`，然後 `systemctl --user daemon-reload`。
4. 啟用：`systemctl --user enable --now factory-console-update.path`。

安裝後檢查：

1. `systemctl --user list-units factory-console-update.path`：狀態是 `active (waiting)`。
2. 記下 `<工廠目錄>/.factory/deploy/status.json` 的 `at`，然後 `touch <工廠目錄>/.factory/deploy/request`。
3. `journalctl --user -u factory-console-update`：多了一輪紀錄。
4. 再看 `status.json`：`at` 變了。`at` 沒變，就是 `AUTO_UPDATE_FACTORY` 沒設或目錄不在。

## 展示版快照（factory-console-snapshot）

timer 每 15 分鐘叫起 `factory-console-snapshot`，由 `scripts/showcase/run.mjs` 讀本機控制台、過濾、掃機密，有變才 force-push 單一 commit 到公開 repo `factory-console-snapshot` 的 `gh-pages` 分支。

**這一節的前置沒做完之前，不要啟用 timer。** 下面第 1 到 3 步是帳號操作，工人做不到，要廠主自己做：

1. 建公開 repo `factory-console-snapshot`。
2. 在那個 repo 開 Pages，來源選 `gh-pages` 分支。
3. 建 fine-grained 權杖：只授權 `factory-console-snapshot` 這一個 repo，權限只有 Contents 寫入。

### 權杖放置

權杖放在 `~/.config/factory-console-snapshot/token`，權限 `600`：

1. `mkdir -p ~/.config/factory-console-snapshot`
2. 把權杖貼進 `~/.config/factory-console-snapshot/token`，只有權杖，不要別的字。
3. `chmod 600 ~/.config/factory-console-snapshot/token`

權杖不進 `factory-console` repo，不進 `.factory/`，不放在工人讀得到的路徑，不寫進 remote 網址或命令列。`.service` 用 `LoadCredential=` 把它交給服務；推送時 `GIT_ASKPASS` 腳本讀這個憑證檔。

### 安裝

1. 自動更新會在每一版建展示版，不用每次手動建。只有第一次安裝、還沒經過自動更新時，才在跑著的那一版（`<根目錄>/current`）手動建：`npm run build:showcase`。推出去的 commit 要放 `dist/showcase`。
2. 改 `factory-console-snapshot.service` 的 `SHOWCASE_REMOTE`，把 `<owner>` 換成自己的帳號。
3. 把 `factory-console-snapshot.service` 與 `factory-console-snapshot.timer` 複製到 `~/.config/systemd/user/`，然後 `systemctl --user daemon-reload`。
4. 手動跑一次：`systemctl --user start factory-console-snapshot`，再 `journalctl --user -u factory-console-snapshot` 與 `~/.local/state/factory-console-snapshot/run.log` 看結果。
5. 沒問題再 `systemctl --user enable --now factory-console-snapshot.timer`。

### 日誌與狀態

| 檔 | 內容 |
|---|---|
| `~/.local/state/factory-console-snapshot/run.log` | 每一輪的結果。推送失敗只寫種類：`auth`、`network`、`rejected`、`other`。掃描命中只寫前綴與檔，不寫命中的內容 |
| `~/.local/state/factory-console-snapshot/last.json` | 上次推出去的內容雜湊與最近一小時的推送時間。推送失敗不更新，下一輪自然重試 |

一小時內推送達 8 次就跳過那一輪。

### 展示版建置失敗

自動更新建展示版失敗或掃描命中時，那一版照樣換上去，但 `dist/showcase` 會被移除。排程因此停在「沒有 index.html」，不會推送。

紀錄在 `journalctl --user -u factory-console-update`，搜：

| 搜什麼 | 意思 |
|---|---|
| `showcase-build-failed` | 展示版建置失敗 |
| `showcase-scan-failed` | 掃描命中，或掃描本身出錯 |

## 掛到別座工廠

把控制台裝到另一座工廠上，讓它看那座工廠。每座工廠一份獨立的根目錄、設定、埠與服務。

**這座工廠自己的控制台走自動更新，不走這一節。** 這一節只給別座工廠用。

前置：這台機器有 `gh`（已登入，讀得到發行檔所在的 repo）、`node`、`tar`，而且 `<工廠路徑>` 底下已經有 `.factory/manifest.json`。

### 第一次取得 cli.mjs

第一次還沒有 `cli.mjs`，要先從發行檔手動取一次：

1. 下載到一個空的暫存目錄：`gh release download v<版本> --repo <owner>/<name> --dir <暫存目錄> --pattern "factory-console-<版本>.tgz" --pattern "factory-console-<版本>.tgz.sha256"`
2. 核對雜湊，要印出 OK：`cd <暫存目錄> && sha256sum -c factory-console-<版本>.tgz.sha256`。對不上就停，不要解開。
3. 解開：`mkdir <暫存目錄>/pkg && tar -xzf <暫存目錄>/factory-console-<版本>.tgz -C <暫存目錄>/pkg`。
4. 執行解開後的 `cli.mjs`，見下面的 `install`。

裝好之後，`update` 與 `rollback` 用裝好的那一份：`<根目錄>/current/scripts/console-release/cli.mjs`。這一節的 `<根目錄>` 是 `$XDG_DATA_HOME/factory-console-<識別>/`（沒設 `XDG_DATA_HOME` 就是 `~/.local/share/factory-console-<識別>/`）。`<識別>` 是 `<工廠路徑>` 最後一段加路徑雜湊前 6 碼。注意：這跟上面「第一次遷移」的 `<根目錄>`（這座工廠自己的）不同。

### install

```
node <暫存目錄>/pkg/scripts/console-release/cli.mjs install --factory <工廠路徑> --version <版本> --from <owner>/<name> [--port N] [--annotate-port N] [--repo <owner>/<name>]
```

- `--from` 必填：發 release 的控制台 repo，下載從這裡拿。
- 做的事：核對、解開、寫 `console.config.json`、寫 systemd user 服務檔並 `daemon-reload`、寫那座工廠的 `console.version`。
- `--repo` 只管設定檔裡「控制台看哪座工廠」，跟下載來源無關。不給，就從那座工廠的 `origin` 推。推不出來要自己給。
- 已經裝過就停，不覆蓋設定。要換版本用 `update`。
- 失敗時清掉這一次寫的東西。

### 埠的規則

每座工廠要兩個埠：`port`（控制台）與 `annotate_port`。

- 不給 `--port`、`--annotate-port`：從 4880 起，兩個一組往上找，跳過這台機器上別座工廠設定檔已用的埠，也跳過這座工廠自己控制台的預設埠 4870 與 4879，並實際試著綁一次確認沒被占用。
- 只給其中一個：另一個自動挑。兩個都給：照給的，但不能相等、不能已被用掉。
- 指定的埠不能用，`install` 會說明原因並停下來，不會改挑別的。
- 只綁 `127.0.0.1`。

### 啟用服務

`install` 不自己啟用。結束時會印網址、埠與這一行，由你下：

```
systemctl --user enable --now factory-console-<識別>.service
```

服務名稱照 `install` 印的那一行。

### update

```
node <根目錄>/current/scripts/console-release/cli.mjs update --factory <工廠路徑> [--version <版本>]
```

- 下載來源讀裝好那一版的 `release.json` 裡的 `repo`（打包時寫的控制台 repo），不讀設定檔的 `repo`。
- 不給 `--version`：只列出可用的版本，不寫任何東西。
- 給了：下載、核對、解開、切換、重起，然後最多檢查 30 次 `/api/health`（每次間隔 1 秒）。沒回 `ok` 就自動切回舊版並重起。
- 下載、核對、解開任何一步失敗，原版本不動，訊息會寫是哪一步。
- 不動 `console.config.json`。舊版保留一份當 `previous`，更舊的清掉。

### rollback

```
node <根目錄>/current/scripts/console-release/cli.mjs rollback --factory <工廠路徑>
```

- 把 `current` 與 `previous` 互換並重起，不連網。
- 沒有 `previous` 就說明並結束，什麼都不動。
- 再執行一次會換回去。

## node 換版之後

node 換了版本（例如用 nvm 升級），重跑同一行：

`ln -sfn "$(dirname "$(command -v node)")" ~/.local/lib/factory-console-node`

連結重指就生效，不用 `daemon-reload`。

## 安裝後檢查

1. `systemctl --user list-timers`：看得到 `factory-console-update.timer`，有下一次觸發時間。
2. 手動跑一次：`systemctl --user start factory-console-update`，再 `journalctl --user -u factory-console-update` 看紀錄。每行是 `<ISO 時間> <步驟> <錯誤種類>`。
3. 第 2 項跑完之後，`journalctl --user -u factory-console-update` 裡沒有 `node: No such file`，也沒有 `npm: command not found`。
4. 確認控制台讀的 `local_path` 是工廠的本機路徑，不是 release 目錄：路徑裡不該有 `releases` 這一段，也不該是 `current` 連結的目標。控制台找不到可信的 `local_path` 會啟動失敗並寫出找到的目錄，照訊息在 `console.config.json` 設 `local_path`，或用 `CONSOLE_CONFIG` 指到設定檔。
