# 設計文件 — monitor-errors-current

## 1. Overview

要判斷的只有一件：監控站往後直接跑工廠目錄的原始碼，合併進預設分支的改動不經任何人建置就會被它執行。這樣可不可以。可以就核准，不可以就退回。

做法是把兩條來源指令從 `dist/` 的那一份換成原始碼。Node 26 直接跑得了 TypeScript，產品程式不用改。要改的是兩個工廠自己的零件（廠主 2026-12-29 已確認），再加一支測試。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 兩條來源指令執行工廠目錄目前的原始碼 | 改指令的輸出欄位或參數 |
| 監控工人拿到的指令還是兩條寫死的完整指令 | 改自動更新、派工、`fac-monitor`、`tools.json` |
| 指令跑不起來時 CI 變紅 | 改工人映像 |
| | 拿掉 `npm run build` 建出的 `dist/server/monitor-log/`，以及 `cli.test.ts` 裡測它的那一條 |

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 |
|---|---|---|
| 監控來源指令 | 換兩條指令、換兩條允許指令、加測試 | Full Block |

只切一個。宣告的指令與允許清單要在同一次合併裡換掉，分開合併的話中間那段時間監控站一條都跑不了。

## 4. Architecture

```mermaid
flowchart LR
  A --> B --> C --> D --> E
  F --> B
```

| 代號 | 是什麼 |
|---|---|
| A | 派工起監控站 |
| B | `.factory/run-worker.sh`，給監控工人兩條寫死的允許指令 |
| C | 監控工人照 `.factory/factory.json` 的 `monitor.sources` 下指令 |
| D | `node` 直接跑 `src/server/monitor-log/cli.ts` 與它匯入的檔案 |
| E | 一份 JSON |
| F | 工廠目錄，派工拉新版 |

直接執行原始碼有兩個前提。往後改到這幾支檔案的任務都要守住。

| 前提 | 現在的樣子 | 誰守 |
|---|---|---|
| 只用拿掉型別就能跑的寫法。匯入寫 `.ts` 副檔名，只匯入型別的要標 `type` | 讀過匯入鏈，符合。沒有實際跑過 | 第 9 節的測試 |
| 不匯入任何套件，只匯入 `node:` 內建模組與相對路徑 | 符合 | 第 9 節的測試 |

匯入鏈是 `cli.ts`、`summarize.ts`、`record.ts`、`src/server/config.ts`、`src/server/local/fs-cache.ts`。

第二個前提的理由：工廠目錄的 `node_modules` 跟 `dist/` 一樣，沒有人保證是新的。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `.factory/factory.json` | 改：`monitor.sources` 兩個 `command` | 監控來源指令 |
| `.factory/run-worker.sh` | 改：監控站那兩條允許指令，以及上面提到 `dist/` 的註解 | 監控來源指令 |
| `scripts/monitor-sources.test.mjs` | 新增 | 監控來源指令 |

## 6. Components & Interfaces

### 6.1 監控來源指令 — Full Block

**指令。** 兩處一字不差：

| 名稱 | `factory.json` 的 `command` | `run-worker.sh` 的允許指令 |
|---|---|---|
| `errors` | `node src/server/monitor-log/cli.ts errors` | `Bash(node src/server/monitor-log/cli.ts errors)` |
| `traffic` | `node src/server/monitor-log/cli.ts traffic` | `Bash(node src/server/monitor-log/cli.ts traffic)` |

**`factory.json`。** 只改那兩個字串。`name`、`outputs`、`note` 與其他欄位不動。

**`run-worker.sh`。**

| 項 | 要求 |
|---|---|
| 位置 | 只改 `if [[ $skill == fac-monitor ]]` 那一段與它上面的註解 |
| 寫法 | 兩條寫死。不用萬用字元，不開整個 `node`，不從 `factory.json` 動態讀。跟現在一樣 |
| 舊的兩條 | 拿掉，不並存 |
| 註解 | 「`dist/` 沒建的話指令會失敗」改成現在的情況：直接跑原始碼，跑不起來時監控站記「沒有來源」 |

**邊界條件。**

| 情況 | 結果 |
|---|---|
| 工廠目錄沒有 `dist/`，或是舊的 | 沒有影響 |
| 工廠目錄沒有 `node_modules` | 沒有影響 |
| 日誌檔不存在 | 跟現在一樣，退出碼 0，`log` 是 `missing` |
| 在容器外跑，機器的 Node 太舊 | 指令失敗，監控站記「沒有來源」。監控站現在列在容器裡跑 |

## 7. Data Models

沒有新的資料。日誌的兩種行與兩個指令的輸出欄位都不動。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as W
  participant N as N
  participant L as L
  W->>N: 1
  N->>L: 2
  L-->>N: 3
  N-->>W: 4
```

| 代號 | 是什麼 |
|---|---|
| W | 監控工人，站在工廠目錄 |
| N | `node` 與原始碼 |
| L | 工廠目錄的 `.factory/monitor/console.jsonl` |
| 1 | 來源指令，不帶其他參數 |
| 2 | 讀整份日誌 |
| 3 | 一行一行的紀錄 |
| 4 | 一份 JSON |

一天只跑一次監控，不是輪詢，也不在請求路徑上。

## 9. Testing Strategy

`scripts/monitor-sources.test.mjs`，跑在 `npm test` 裡。

| 測什麼 | 怎麼測 |
|---|---|
| 宣告的是那兩條原始碼指令 | 讀 `.factory/factory.json`，兩個 `command` 跟 6.1 的表一字不差 |
| 原始碼直接跑得起來 | 把 `src/` 與 `package.json` 複製到暫存目錄。那裡沒有 `dist/`，也沒有 `node_modules`。照 `command` 用子程序跑 |
| 讀得到對的資料 | 暫存目錄放設定檔（`CONSOLE_CONFIG` 指它，`local_path` 是暫存目錄）與一份日誌：一行 5xx、一行合格的用時行，時間在 24 小時內 |
| 輸出對 | `errors` 有 `by_time`、`first_5xx_at`、`last_5xx_at`，後兩個是那一行 5xx 的時間。兩條的 `skipped_lines` 都是 0 |
| 權限沒有變寬 | 照 `scripts/run-worker-model.test.mjs` 的做法，用假的 `claude` 跑 `run-worker.sh fac-monitor`。`--allowedTools` 等於 `tools.json` 的監控站清單加上 `factory.json` 的兩條，不多不少 |

要用子程序跑，不能在測試裡 `import`：測試工具會自己轉譯，跑不起來的寫法也會過。

測試驗不到的：監控站在容器裡讀正式日誌的那一次。合併後下一輪監控才看得到。

這一筆沒有畫面，證據指向這支測試。

## 10. Integration & Migration Notes

| 項 | 說明 |
|---|---|
| 生效 | 合併後工廠目錄拉到新版，下一輪監控就照新的跑。不用建置，不用重啟，不用重建映像 |
| 順序 | 三個檔案在同一次合併裡 |
| 退回 | 還原這一次合併。指令回到 `dist/` 的舊行為 |
| 帳本 | 舊的列不改 |

## 11. Open Questions / Risks

| # | 風險 | 處理 |
|---|---|---|
| 1 | 監控工人會執行合併進預設分支的原始碼。現在它跑的是廠主上次手動建置的那一份 | 改動要過審查、驗證與 CI。監控站跑在容器裡。監控工人改不了這幾支檔案。自動更新本來就在廠主機器上建置並執行合併後的程式 |
| 2 | 原始碼直接執行沒有實際跑過 | 第 9 節的測試是第一次。跑不起來就改匯入鏈上的寫法，列為偏離原計畫 |
| 3 | 換完之後 `skipped_lines` 可能還不是 0 | 不算失敗。舊版多算的只有用時行，其他不合格的行照舊略過 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 怎麼看得到 |
|---|---|---|
| 1.1 執行目前的原始碼 | 監控來源指令 | 6.1 的指令表。測試比對 `command` |
| 1.2 拉到新版就生效，不用建置 | 監控來源指令 | 測試在沒有 `dist/` 的目錄跑 |
| 1.3 輸出帶三個時間欄位 | 監控來源指令 | 測試看 `errors` 的輸出 |
| 1.4 用時行不算進 `skipped_lines` | 監控來源指令 | 測試看兩條的 `skipped_lines` |
| 2.1 只多那兩條完整指令 | 監控來源指令 | 測試比對 `--allowedTools` |
| 2.2 兩處一字不差 | 監控來源指令 | 同上 |
| 3.1 跑不起來時測試失敗 | 監控來源指令 | 測試用子程序跑，不帶 `node_modules` |
