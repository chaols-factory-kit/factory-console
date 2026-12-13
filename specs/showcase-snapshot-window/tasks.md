# 實作任務 — showcase-snapshot-window

- [x] 1. 位址掃描放窄
- [x] 1.1 改 `LOCAL_ADDRESS` 的 `/home/` 樣式
  - `scripts/showcase/scan.mjs`：`/home/` 後面要緊接英數或底線，再接英數、`.`、`_`、`-`
  - `127.0.0.1`、`localhost` 與 `"localhost" or empty` 的例外不動
  - 可觀察完成狀態：`scanAddresses` 對 `/home/ucnsa`、`/home/someone/x` 命中；對 `/home/` 後面接 `"`、`\`、`|`、字串結尾不命中
  - _Requirements: 3.1, 3.2, 3.6_
  - _Boundary: 位址掃描放窄_
- [x] 1.2 測試
  - `src/web/showcase/build.test.ts`：加 `grep -rlE "127\.0\.0\.1|<local>|/home/" dist/showcase`（JSON 字串形式）當資料的案例
  - 既有三筆植入字串（`http://127.0.0.1:4870/api`、`http://localhost:4870`、`/home/someone/factory`）照樣命中
  - 可觀察完成狀態：搜尋指令那筆資料對 `/home/` 那一段不命中，而同一份資料裡若另有 `127.0.0.1` 仍命中；`build.test.ts` 匯入的仍是 `scan.mjs` 的同一份樣式，檔案裡沒有第二份 `/home/` 正規式
  - _Requirements: 3.3, 3.4, 3.5_
  - _Boundary: 位址掃描放窄_

- [x] 2. 快照窗口與拿掉 tasks.json
- [x] 2.1 窗口判斷
  - `scripts/showcase/snapshot.mjs`：讀完 `/api/tasks` 取一次現在時間；開著放，已關掉且 `closed_at` 距現在不超過 24 小時放，其餘不放
  - 沒有編號的那一筆照舊丟 `SnapshotError`，在窗口判斷之前檢查
  - 窗口內每筆放進 `raw` 的 `/api/tasks/<編號>`，內容照舊完整
  - 可觀察完成狀態：測試注入固定時間，closed 差 24 小時的在、差 24 小時加 1 秒的不在，無 `closed_at` 的不在；窗口外任務沒有 `tasks~<編號>.json`；窗口內任務的 `line.stations[].trace` 與 `line.edges` 與輸入逐項相等；沒有任何任務時輸出仍是合法快照（沒有 `tasks~` 檔）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7, 1.8, 1.9_
  - _Boundary: 快照窗口與拿掉 tasks.json_
- [x] 2.2 `load`、`poll` 清單收窄
  - 先讀兩支的回應形狀，只動任務清單的欄位
  - `relations`、`specs` 等其他檔不改寫
  - 可觀察完成狀態：窗口外編號不出現在輸出的 `load.json`、`poll.json` 任務清單；`relations` 裡窗口外編號仍在；若有清單欄位沒收窄，PR 內文列出
  - _Requirements: 1.5, 1.6_
  - _Boundary: 快照窗口與拿掉 tasks.json_
- [x] 2.3 拿掉 `api/tasks.json`
  - `/api/tasks` 讀了但不放進寫出的檔；`allowlist.mjs` 的 `FIXED_PATHS` 註解寫明只讀不寫
  - 確認展示版沒有頁面讀 `api/tasks.json`；有的話改讀 `load.json` 或 `tasks~<編號>.json`
  - `seed-snapshot.mjs` 若寫 `tasks.json` 一併拿掉
  - 可觀察完成狀態：寫出的目錄沒有 `api/tasks.json`；`manifest.files` 沒有 `/api/tasks` 鍵；`/api/tasks` 的請求仍只有一次；`shim.test.ts` 用不含 `/api/tasks` 的 manifest，清單與詳細頁可讀；請求預算測試上限不放寬
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 快照窗口與拿掉 tasks.json_
- [x] 2.4 測試對齊
  - `snapshot.test.mjs`：`removed` 路徑不再有 `/api/tasks#tasks[…]`，只剩 `/api/tasks/<編號>#…`；「首頁讀的三個檔」那一條改成 load、poll 與窗口內任務檔
  - 可觀察完成狀態：`commands.test` 全綠；窗口內植入的機密仍被拿掉並進 `removed`
  - _Requirements: 1.8, 2.5_
  - _Boundary: 快照窗口與拿掉 tasks.json_

- 驗證站證據：沒有可操作的畫面。證據指向測試。

## 跟別的規格重疊

`push-spec.sh` 比對後若列出編號，在這裡一個編號一列，寫「不用等」或「沿用對方的名字」。目前這兩塊不新增任何型別、值或函式名，只改既有檔案內部。
