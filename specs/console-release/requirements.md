# 需求文件 — console-release

## 專案描述

控制台現在只有一種跑法：手動 clone、寫 `console.config.json`、建置、`npm start`，關掉終端機就停。這座工廠自己的控制台另有自動更新（`specs/auto-update/`），合併進預設分支就換版。

控制台要掛到別座工廠時，沒有固定的裝法。腳手架 `docs/factory.md` 的設計是 release 附加在那座工廠的 `.factory/console/`，版本記在 `manifest.json` 的 `console.version`，但控制台還沒發過 release。

這一筆讓控制台發成 release，並給掛上去的那座工廠一組固定的動作：安裝、啟動、更新、退回上一版。

廠主定的（2026-12-16 對話）：

| 題目 | 選了 |
|---|---|
| 一台機器看多座工廠 | 一座工廠一份控制台，埠錯開，各自更新 |
| 給誰裝 | 只有廠主自己的機器（Linux 加 systemd）。不寫死廠主的路徑與帳號 |
| 新版怎麼上去 | 固定版本，廠主按了才升 |

這座工廠自己的控制台照舊，不動 `specs/auto-update/` 的那一套。

## 範圍界定

**本次範圍包含：**
- 控制台發成 release：每個版本一個可下載的檔案，內含建置好的程式，裝的時候不用再建置
- 安裝：給一座工廠裝一份控制台，產出該廠的設定檔與 systemd 服務
- 啟動：裝好的控制台由 systemd 叫起，關掉終端機不停
- 更新：廠主下一個指令，才把這一份升到指定的版本；不自動升
- 退回：廠主下一個指令，回到上一個裝過的版本
- 埠：安裝時自動挑沒被占的 `port` 與 `annotate_port`，廠主可以自己指定
- 版本記在那座工廠的 `.factory/manifest.json` 的 `console.version`

**本次範圍不包含（相鄰但不擁有）：**
- 產品的 log：那歸那座工廠的監控站，控制台不替別的產品看 log
- 控制台自己出錯時在畫面上說明與回報：排在這一筆之後，另外談
- 腳手架建廠時附加控制台：那在腳手架做，這一筆只做控制台這一側
- 畫面上的「升級」按鈕：廠主沒說要，先做指令。見下面「沒有人答，照建議走」
- 一台機器一份、畫面上切換工廠：廠主選了一座工廠一份
- macOS、Windows、沒裝 Node 的機器：廠主說只有自己的機器
- 自動跟最新版：廠主選了固定版本。這座工廠自己的自動更新不受影響
- 區網模式的配對與其他設定項：沿用現有的 `console.config.json` 欄位，不在這一筆改

## 沒有人答，照建議走

三題廠主沒單獨回答、而且會改範圍。照分辨站的建議寫，不停下來問。

| 題 | 照哪個走 | 猜錯了要改哪裡 |
|---|---|---|
| 「按了才升」放畫面上還是一個指令 | 先做指令，畫面上不做按鈕 | 本檔加一個 Requirement 寫按鈕與畫面，設計那一道補控制台的升級端點 |
| release 放哪裡拿 | GitHub Releases | 設計那一道改下載來源，Requirement 1 的「可下載」換成新的來源 |
| 埠怎麼定 | 安裝時自動挑，廠主可以自己改 | Requirement 4 改成只能自己填 |

## Requirement 1: 控制台發成 release

**User Story:** 身為廠主，我希望控制台每個版本都有一個可下載的 release，以便別座工廠裝的時候不用 clone 也不用建置。

#### Acceptance Criteria

1. The 控制台 repo shall 每個版本一個 release，版本號寫在 release 的標籤上。
2. The release shall 附一個檔案，內含建置好的伺服器與畫面，以及執行時需要的相依套件。
3. The release 檔案 shall 不含 `console.config.json`、任何憑證或密鑰值。
4. When 廠主在 release 檔案裡找 `src/` 與測試檔, the 結果 shall 是找不到。
5. The release shall 附檔案的雜湊值，讓安裝時核對。

## Requirement 2: 安裝

**User Story:** 身為廠主，我希望對一座工廠下一個指令就把控制台裝好，以便我不用手動 clone 與建置。

#### Acceptance Criteria

1. When 廠主對一座工廠的本機路徑下安裝指令並指定版本, the 安裝程序 shall 下載那個版本的 release、核對雜湊、解開到這座工廠專屬的目錄。
2. If 雜湊對不上, then the 安裝程序 shall 失敗，不解開，也不改任何服務或設定。
3. When 安裝完成, the 安裝程序 shall 把版本寫進那座工廠 `.factory/manifest.json` 的 `console.version`。
4. When 安裝完成, the 安裝程序 shall 產出這座工廠的 `console.config.json`，內含 `local_path`、`repo`、`port`、`annotate_port`。
5. If 這座工廠已經裝過, then the 安裝程序 shall 不覆蓋它的 `console.config.json`，並說明要改版本請用更新指令。
6. The 安裝程序 shall 不寫死廠主的使用者名稱、家目錄路徑或 GitHub 帳號；這些從執行安裝那一刻的環境取得。
7. The 安裝程序 shall 不把任何憑證寫進 `console.config.json`、服務檔或 release 目錄。

## Requirement 3: 啟動與常駐

**User Story:** 身為廠主，我希望裝好的控制台關掉終端機也繼續跑，以便我隨時打開瀏覽器就看得到。

#### Acceptance Criteria

1. When 安裝完成, the 安裝程序 shall 為這座工廠產出一個 systemd user 服務，服務名稱含這座工廠的識別，不同工廠的服務不衝突。
2. When 廠主啟用那個服務, the 控制台 shall 在登入後自動啟動，並在崩潰後自動重起。
3. The 服務 shall 以 `console.config.json` 的設定啟動，`local_path` 指向那座工廠的本機路徑，不指向 release 目錄。
4. The 控制台 shall 只讀那座工廠的資料，不讀同一台機器上別座工廠的資料。
5. The 服務 shall 沿用 `specs/release-local-path/` 的檢查：找不到可信的 `local_path` 就啟動失敗並寫出原因。

## Requirement 4: 埠

**User Story:** 身為廠主，我希望同一台機器上跑好幾份控制台時埠不撞，以便每座工廠各看各的。

#### Acceptance Criteria

1. When 安裝時廠主沒有指定埠, the 安裝程序 shall 自動挑一組沒被占用、且沒有被這台機器上別份控制台設定用掉的 `port` 與 `annotate_port`。
2. When 安裝時廠主指定了埠, the 安裝程序 shall 用他指定的，並在撞到別份設定或已被占用時失敗。
3. The 安裝程序 shall 讓 `port` 與 `annotate_port` 不相等。
4. When 安裝完成, the 安裝程序 shall 印出這一份的網址與埠。

## Requirement 5: 更新

**User Story:** 身為廠主，我希望控制台只在我下指令時才升版，以便我決定什麼時候換。

#### Acceptance Criteria

1. The 控制台 shall 不自行檢查或下載新版。
2. When 廠主對一座工廠下更新指令並指定版本, the 更新程序 shall 下載、核對、解開那個版本到新的目錄，成功後才把這一份切過去並重起服務。
3. If 下載、核對或解開失敗, then the 更新程序 shall 保持原本跑著的版本不動，並說明失敗在哪一步。
4. If 重起之後控制台沒有在限定時間內回應, then the 更新程序 shall 自動退回更新前的版本並說明。
5. When 更新成功, the 更新程序 shall 更新 `.factory/manifest.json` 的 `console.version`，並保留 `console.config.json` 不變。
6. When 廠主下更新指令但不指定版本, the 更新程序 shall 列出可用的版本並不更動任何東西。

## Requirement 6: 退回

**User Story:** 身為廠主，我希望新版有問題時一個指令回到上一版，以便不用重裝。

#### Acceptance Criteria

1. The 安裝目錄 shall 保留最近一個被換下來的版本。
2. When 廠主下退回指令, the 退回程序 shall 把這一份切回上一個裝過的版本、重起服務、並把 `console.version` 改回去。
3. If 沒有上一個版本, then the 退回程序 shall 說明沒有可退回的版本，不更動任何東西。
4. The 退回程序 shall 不需要網路。

## Requirement 7: 說明

**User Story:** 身為廠主，我希望有一份寫明安裝、更新、退回步驟的說明，以便我掛新的一座工廠時照著做。

#### Acceptance Criteria

1. The `deploy/README.md` shall 有一節寫「掛到別座工廠」的安裝、更新、退回指令與埠的規則。
2. The 說明 shall 寫明這座工廠自己的控制台走自動更新，不走這一節。
3. The 說明 shall 不含任何憑證或密鑰值，也不含廠主的使用者名稱或家目錄路徑。
