# 設計文件 — showcase-auto-build

## 1. Overview

自動更新（`scripts/auto-update/run.mjs`）在新的一版建完控制台之後，多跑一步展示版建置，再用 `scripts/showcase/scan.mjs` 的 `scanSnapshot` 掃 `dist/showcase`，才換上去。展示版建置或掃描出問題，只記一筆、只移除 `dist/showcase`，控制台照換。同時改 `deploy/README.md` 展示版快照的安裝第 1 步。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 建置後多一步展示版建置與掃描 | 快照推送前的整包掃描（#1025 的事） |
| 失敗或命中時不拖累控制台更新 | 讓展示版失敗變成整次更新失敗或換回 |
| 紀錄行新增兩種錯誤種類 | 改 `decide.mjs` 的判斷、`last-failed` 的規則 |
| 改部署文件 | 改 `scripts/showcase/` 底下任何檔案、改 `specs/showcase-snapshot/` |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 自動更新建展示版 | `run.mjs` 多一步建置、掃描、失敗處理，加測試 |
| 2 | 部署文件 | `deploy/README.md` 安裝第 1 步與失敗時的說明 |

兩塊互不點名對方新增的東西，可以並行。

## 4. Architecture

步驟 6（`npm run build`）成功之後、步驟 7（改名換上去）之前，插入步驟 6.1：

| 步驟 | 做什麼 | 失敗時 |
|---|---|---|
| 6 | `npm.build(tmpDir)`（不動） | 照舊 `build-failed`，寫 `last-failed` |
| 6.1 | `npm.buildShowcase(tmpDir)` | 記 `showcase-build-failed`，移除 `dist/showcase`，往下走 |
| 6.2 | 建置成功才 `scan(dist/showcase)` | 命中就移除 `dist/showcase`，記一筆，往下走 |
| 7 以後 | 不動 | 不動 |

展示版這一段整個包在 `attempt` 裡，任何例外都當成失敗，不會往外丟。它不呼叫 `failBuild`，所以不寫 `last-failed`、不 `dropTmp`、不 `report("failed")`。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `scripts/auto-update/run.mjs` | 步驟 6.1、6.2；`realDeps` 加 `npm.buildShowcase` 與 `showcase.scan` |
| `scripts/auto-update/run.test.mjs` | 新增展示版相關測試 |
| `deploy/README.md` | 安裝第 1 步改寫，加失敗時的說明 |

## 6. Components & Interfaces

### 6.1 自動更新建展示版（Full Block）

**新增的依賴**（走現有的 deps 注入，測試用假的）：

| 依賴 | 簽名 | 真實作 |
|---|---|---|
| `npm.buildShowcase` | `(dir) => Promise<void>` | `runQuiet("npm", ["run", "build:showcase"], dir)` |
| `showcase.scan` | `(dir) => Promise<boolean>`，`true` 表示乾淨 | 呼叫 `scanSnapshot(dir).ok`。這是 `scripts/showcase/scan.mjs` 的既有匯出，與快照排程用同一組機密與本機位址樣式（Requirement 2 照建議第 2 題） |

`showcase.scan` 只回布林。命中的檔名、前綴、內容都不離開這個依賴，所以紀錄行寫不出命中內容（Requirement 2 第 3 條、Requirement 3 第 5 條）。

**流程：**

1. `npm.build` 成功之後，`attempt(() => npm.buildShowcase(tmpDir))`。
2. 失敗：`emit("showcase", "showcase-build-failed")`，`attempt(() => fs.remove(dist/showcase))`，往下走。
3. 成功：`attempt(() => showcase.scan(dist/showcase))`。回 `false` 或丟例外都當命中：`emit("showcase", "showcase-scan-failed")`，移除 `dist/showcase`，往下走。
4. 乾淨：什麼都不做，`dist/showcase` 隨 `tmpDir` 一起改名換上去。

**邊界條件：**

| 情況 | 行為 |
|---|---|
| 展示版建置只建了一半就失敗 | 移除 `dist/showcase`，不留半份 |
| 掃描本身丟例外 | 當命中處理，寧可停也不放 |
| 移除 `dist/showcase` 失敗 | 吞掉，照樣往下走；`emit` 已先記 |
| 展示版建置不得改到 `dist/` 其他地方 | `build:showcase` 只輸出到 `dist/showcase`，控制台建置已先完成（Requirement 1 第 3、4 條）；測試驗順序 |
| 展示版步驟失敗，結局回報 | `report` 仍是 `ok`（Requirement 3 第 3 條） |

**紀錄行：** 沿用 `<ISO 時間> <步驟> <錯誤種類>`，新增 `showcase-build-failed` 與 `showcase-scan-failed` 兩種，步驟欄都寫 `showcase`。

### 6.2 部署文件（Summary Only）

`deploy/README.md` 安裝第 1 步改成：自動更新會在每一版建展示版；手動 `npm run build:showcase` 只在第一次安裝、還沒經過一次自動更新時需要。加一小段：展示版建置失敗或掃描命中時，排程停在「沒有 index.html」，那一筆紀錄在 `journalctl --user -u factory-console-update`，搜 `showcase-build-failed` 或 `showcase-scan-failed`。

## 7. Data Models

沒有新資料。不新增狀態檔，不改 `status.json`、`last-failed`、`last-seen`。

## 8. System Flows

一次更新在原有流程上多一步：取 main、判斷、checkout、安裝、`build`、**展示版建置、掃描**、改名換 current、重啟、確認。展示版那兩步不影響後面是否繼續。

**頻率 × 成本：** 自動更新每次有新 commit 要換時才跑（受 `decide` 的最小間隔限制）。多出來的是一次 `vite build`（秒到十幾秒）與一次整個 `dist/showcase` 的讀檔掃描。沒有輪詢、沒有每次請求都跑的路由，所以不排請求預算測試。

## 9. Testing Strategy

在 `run.test.mjs` 用假依賴，不起真的 npm：

| 測試 | 驗什麼 |
|---|---|
| 順序 | `buildShowcase` 在 `build` 之後、`rename` 之前被叫 |
| 全成功 | 掃描被叫一次，換上去，沒有展示版紀錄行 |
| 展示版建置失敗 | 記 `showcase-build-failed`，換上去，沒有 `last-failed`，`report` 是 `ok` |
| 掃描命中 | 記 `showcase-scan-failed`，`dist/showcase` 被移除，換上去，沒有 `last-failed` |
| 掃描丟例外 | 同命中 |
| 控制台建置失敗 | 不叫 `buildShowcase`（行為不變） |
| 紀錄行 | 只有三個欄位，不含命中內容 |

另加一條 `showcase.scan` 的真實作測試：對含 `127.0.0.1` 的暫存目錄回 `false`，乾淨目錄回 `true`。

## 10. Integration & Migration Notes

上線順序：這一筆合併並自動更新換過去之後，下一次自動更新才開始建展示版。廠主要啟用 timer 的話，在那之後做（廠主自己的動作）。第一次沒經過自動更新之前，還是要手動建一次，README 照寫。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 掃描器版本 | 掃的是「正在跑的那一版」的 `scan.mjs`，不是新一版的。新一版改了樣式要下一輪才生效。可接受：掃描只會比較舊，不會漏掉既有樣式 |
| 更新時間變長 | 多一次 `vite build`。更新是背景作業，可接受 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 showcase-snapshot | 不是，只是改同一個檔案 `deploy/README.md`。#1018 加的是權杖放置與安裝說明，這一筆只改安裝第 1 步與加失敗時的說明。#1018 的 PR #1134 已合併，內容已在預設分支 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3、R1.4 | 6.1 流程第 1、4 步與邊界條件 |
| R2.1、R2.2、R2.3 | 6.1 流程第 3 步、`showcase.scan` 只回布林 |
| R3.1、R3.2、R3.3、R3.5 | 6.1 流程第 2、3 步、紀錄行 |
| R3.4 | 6.1 流程第 2、3 步移除 `dist/showcase`（快照排程既有的 no-site 行為） |
| R4.1、R4.2、R4.3 | 6.2 |
