# 實作任務 — console-release

四塊依序做：1 → 2 → 3 → 4。每塊都沒有可操作的畫面，驗證站不錄影，證據指向測試。

- [ ] 1. 發行檔
- [ ] 1.1 打包腳本
  - 新增 `scripts/console-release/pack.mjs` 與 `pack.test.mjs`。`pack({ root, version, repo, outDir })` 產出 `factory-console-<版本>.tgz`、`.sha256`、檔案清單
  - 放進去：`dist/`、`package.json`、`package-lock.json`、只含 production 的 `node_modules/`、`scripts/console-release/*.mjs`（不含測試檔）、`release.json`
  - 不放：`src/`、任何 `*.test.*`、`console.config.json`、`.env*`、`seed/`、`.factory/`、`specs/`
  - `release.json` 有 `version`、`repo`、`node` 三欄，`repo` 由參數傳入，不寫死
  - 可觀察完成狀態：測試打一個假的 root，清單裡找不到 `src/` 與 `*.test.*`、找不到 `console.config.json`，找得到 `dist/` 與 `release.json`；`.sha256` 的雜湊與檔案實際的 SHA-256 一致；對解開後的內容跑 `scripts/check-secrets.mjs` 沒有命中
  - _Requirements: 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 發行檔_
- [ ] 1.2 CI 發版工作流程
  - 新增 `.github/workflows/console-release.yml`：只在 `v*` 標籤上跑，建置、打包、用 `GITHUB_TOKEN` 發 release 並附檔案與 `.sha256`
  - 權限 `contents: write` 只開在這個工作流程；不改 `factory-checks.yml`
  - 標籤不是 `v<數字>.<數字>.<數字>` 就不發
  - 可觀察完成狀態：測試讀工作流程檔，確認觸發只有標籤、`contents: write` 只出現在這一個檔、不含任何寫死的帳號；標籤格式的判斷有測試
  - 驗證站證據：沒有可操作的畫面，證據指向測試。第一次真的發版要有人補：廠主打第一個版本標籤，看 Releases 頁有檔案與 `.sha256`
  - _Requirements: 1.1, 1.2, 1.5_
  - _Boundary: 發行檔_

- [ ] 2. 安裝
- [ ] 2.1 共用函式庫
  - 新增 `layout.mjs`、`fetch.mjs`、`ports.mjs`、`unit.mjs`、`manifest.mjs` 與各自的測試。外部動作（`gh`、`systemctl`、健康檢查、檔案系統根）由參數注入
  - `pickPorts` 從 4880 起兩個一組找；掃資料基底下全部 `factory-console-*/console.config.json`，加上 4870、4879 算已占用；指定的埠只驗證不替換
  - `renderUnit` 不寫 `User=`、不寫家目錄與使用者名稱
  - `writeManifestVersion` 只改 `console.version`，沒有 `manifest.json` 就丟錯
  - 可觀察完成狀態：測試顯示 `verify` 對不上雜湊會丟 `hash-mismatch`；`pickPorts` 全空時回 4880/4881、4880 被占時回 4882/4883、別份設定占著的略過、指定的撞了就失敗、兩個埠永遠不相等；`renderUnit` 輸出含 `CONSOLE_CONFIG`、`WorkingDirectory=<根目錄>/current`、`Restart=on-failure`、不含 `User=`；`writeManifestVersion` 之後 `manifest.json` 除 `console.version` 外位元組不變
  - _Requirements: 2.2, 2.3, 2.6, 2.7, 3.1, 3.3, 4.1, 4.2, 4.3_
  - _Boundary: 安裝_
- [ ] 2.2 install 指令
  - 新增 `scripts/console-release/cli.mjs` 的 `install`：實際順序是挑埠或驗證指定的埠、檢查沒裝過、下載核對、解開、寫 `console.config.json`、寫服務檔並 `daemon-reload`、寫 `console.version`、印網址與埠與啟用指令
  - 已裝過就不動任何東西並說明用 `update`
  - 不自己啟用服務
  - 可觀察完成狀態：測試顯示雜湊對不上時，沒有 `releases/<版本>`、沒有服務檔、沒有 `console.config.json`；第二次 install 不改 `console.config.json` 的內容與修改時間，輸出提到 `update`；兩個不同的假家目錄與使用者名稱各跑一次，輸出的服務檔與設定檔不含對方或任何一方的字串；輸出有網址與兩個埠；服務檔的 `local_path` 路徑不含 `releases`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.4_
  - _Boundary: 安裝_

- [ ] 3. 更新與退回
- [ ] 3.1 換版與健康檢查
  - 新增 `swap.mjs`：`switchCurrent` 用暫時 symlink 加 `rename`；更新時 `previous` 指舊的 `current`；重起後打 `http://127.0.0.1:<port>/api/health`，最多 30 次、間隔 1 秒；不回 `ok` 就切回舊版再重起
  - 清掉比 `previous` 更舊的 `releases/*`
  - 可觀察完成狀態：測試顯示 health 回 ok 時 `current` 在新版、`previous` 在舊版、`releases/` 只剩這兩個；health 一直失敗時 `current` 回到舊版且 health 呼叫數不超過 30；任何時刻 `current` 都存在
  - _Requirements: 5.2, 5.3, 5.4, 6.1_
  - _Boundary: 更新與退回_
- [ ] 3.2 update 與 rollback 指令
  - 在 `cli.mjs` 加 `update`、`rollback`
  - `update` 沒給版本：只列版本，不寫任何東西
  - `update` 下載、核對或解開失敗：保持原版本不動，說明失敗在哪一步，不留新目錄
  - `update` 成功：寫 `console.version`，`console.config.json` 位元組不變
  - `rollback`：沒有 `previous` 就說明並結束；有就互換、重起、寫回 `console.version`；不呼叫 `gh`
  - 可觀察完成狀態：測試顯示沒給版本時只呼叫列版本、沒有任何寫入；下載失敗、核對失敗、解開失敗三種各自輸出對應步驟名稱，`current` 不變；成功更新後 `console.config.json` 的雜湊值與更新前相同；`rollback` 在沒有 `previous` 時沒有任何寫入，有 `previous` 時 `gh` 呼叫 0 次、`console.version` 回到舊版；一次 update 的 health 呼叫最多 30 次，install 與 rollback 為 0 次
  - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4_
  - _Boundary: 更新與退回_

- [ ] 4. 說明
- [ ] 4.1 部署說明
  - `deploy/README.md` 加「掛到別座工廠」一節：第一次取得 `cli.mjs` 的步驟（`gh release download`、核對雜湊、解開、執行 `install`）、`install`、`update`、`rollback` 的指令、埠的規則、啟用服務的指令
  - 寫明這座工廠自己的控制台走自動更新，不走這一節
  - `docs/tech-spec.md` 的目錄結構表加一列 `scripts/console-release/`
  - 全部用 `<工廠路徑>`、`<版本>` 這類佔位
  - 可觀察完成狀態：測試讀 `deploy/README.md`，找得到該節標題與 `install`、`update`、`rollback` 三個指令與「自動更新」的說明；整份文件不含 `/home/`、不含憑證樣式的字串；`docs/tech-spec.md` 有 `scripts/console-release/` 一列
  - _Requirements: 7.1, 7.2, 7.3_
  - _Boundary: 說明_

## 跟別的規格重疊

`push-spec.sh` 沒有印出重疊的規格。
