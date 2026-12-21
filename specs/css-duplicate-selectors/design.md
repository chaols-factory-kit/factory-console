# 技術設計 — css-duplicate-selectors

## 1. Overview

加一道 CI 檢查：`src/web/` 底下同一份 `.css` 裡同一個選擇器寫兩次就紅。用 stylelint，只開 `no-duplicate-selectors`。現有的重複先合併，畫面不變，再把檢查登記進 `.factory/checks.json` 的 `ci`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 新增 `stylelint` 開發依賴與一份只開一條規則的設定 | 其他 stylelint 規則 |
| 一個 npm 指令掃 `src/web/` 的 `.css` | 掃 `docs/design/` |
| 合併現有的重複選擇器 | 跨檔案撞名、CSS Modules（另一筆） |
| 登記進 `checks.json`，紅了擋合併 | 修 #2252 的 `.ul-card`（已合併 #2257） |

## 3. Boundary Commitments

| Boundary | 內容 | 合併後 CI |
|---|---|---|
| A. 檢查機制 | 依賴、設定、npm 指令、測試。**不登記進 `checks.json`** | 綠。檢查還沒進 CI，現有重複不會讓它紅 |
| B. 清重複並登記 | 用 A 的指令找出現有重複並合併，然後登記進 `checks.json` | 綠。登記與清除在同一塊 |

B 等 A：B 要用 A 的指令找重複。

## 4. Architecture

```mermaid
flowchart LR
  CI[CI ci 清單] --> NPM[npm run check:css-dup]
  NPM --> SL[stylelint]
  SL --> CFG[stylelint 設定]
  SL --> CSS[src/web 底下的 css]
```

| 節點 | 意思 |
|---|---|
| npm run check:css-dup | 跟 `check:fs-reads` 同一種：一個 npm 指令，退出碼非零就紅 |
| stylelint 設定 | 只列 `no-duplicate-selectors`，不繼承任何預設組 |
| css | 目前三份：`src/web/styles.css`、`src/web/mobile/mobile.css`、`src/web/updatelog/updatelog.css` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `package.json` | 加 `stylelint` 到 `devDependencies`，加 `check:css-dup` 指令 | A |
| `package-lock.json` | 跟著變 | A |
| `.stylelintrc.json` | 新增，只開一條規則 | A |
| `scripts/check-css-dup.test.mjs` | 新增，測試 | A |
| `scripts/fixtures/css-dup/dup.css`、`clean.css`、`media.css` | 新增，測試用的 CSS | A |
| `src/web/styles.css` | 合併重複 | B |
| `src/web/mobile/mobile.css` | 合併重複（有才改） | B |
| `src/web/updatelog/updatelog.css` | 合併重複（有才改） | B |
| `.factory/checks.json` | `ci` 加一列 | B |

## 6. Components & Interfaces

### 6.1 A. 檢查機制（Full Block）

| 項目 | 規格 |
|---|---|
| 指令 | `npm run check:css-dup` 等於 `stylelint "src/web/**/*.css"`。`docs/design/` 不在路徑裡 |
| 設定 | `{"rules": {"no-duplicate-selectors": true}}`，沒有 `extends` |
| 失敗輸出 | stylelint 預設格式，含檔案與行號（Requirement 1 第 1 條） |
| 退出碼 | 有重複非零，沒有為零 |
| `@media` | 規則預設：不同 at-rule 區塊內的同一選擇器不算重複，不另設定 |
| 依賴 | 只進 `devDependencies`。建置工具只打包 `src/web` 的進入點，stylelint 不被匯入，所以不進建置輸出 |
| 測試 | 用 stylelint 的 Node API 對 fixtures 跑：`dup.css` 要有警告且含該規則名；`clean.css` 零警告；`media.css`（同選擇器在不同 `@media`）零警告。測試走 `npm test` 的 vitest，所以在 CI 裡 |

### 6.2 B. 清重複並登記（Summary Only）

跑 A 的指令列出現有重複，逐處合併成一段：

- 兩段寫了同一個屬性：保留原本最後生效的值。
- 合併後落在較早那段的位置時，要確認中間沒有別的選擇器會因為順序而改變結果（同樣特異性、會命中同一個元素的規則）。有疑慮就把合併後的一段放在較後面那段的位置。
- 合併完 `npm run check:css-dup` 要零警告，`npm test` 與 `npm run build` 要過。
- 最後在 `checks.json` 的 `ci` 加一列：`blocks` 為「同一份 CSS 裡重複的選擇器」，`command` 為 `npm run check:css-dup`，`red_blocks_merge: true`。

## 7. Data Models

沒有。

## 8. System Flows

CI 每次跑一遍，一次掃三份 CSS。不是輪詢、不是每個請求都跑，沒有執行期成本。多久被叫一次：每個 PR 的 CI 一次。一次做多少事：解析三份檔案。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 重複會失敗、乾淨不報錯、不同 `@media` 不報錯 | 6.1 的 vitest 測試 |
| 現有 CSS 全過 | `npm run check:css-dup` 零警告 |
| 畫面不變 | 合併前後各用 `npm run build` 的 CSS 輸出比對：把每個選擇器的最終樣式展開比較（B 的工人在 PR 內文貼比對方式與結果）。驗證站再錄畫面證據 |
| 依賴不帶風險 | `npm audit --audit-level=high` 過 |

沒有輪詢或計時器，不排請求預算測試。

## 10. Integration & Migration Notes

順序：A 先合併，B 再合併。B 登記之後 CI 才開始擋。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 合併移動了規則位置，改變了層疊結果 | 6.2 的順序規則，加驗證站錄畫面 |
| stylelint 版本帶來高風險漏洞 | A 加依賴後跑 `npm audit`；紅了就換版本，不降低 audit 門檻 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176 mobile-diff-gate | 不是，只是改同一個檔案（`src/web/mobile/mobile.css`）。對方加樣式區段，這一筆合併既有重複 | 不用等。B 動手時以當時預設分支上的檔案為準，對方新加的選擇器也要過檢查 |
| #2199 media-annotate | 不是，只是改同一個檔案（`src/web/updatelog/updatelog.css`）。對方加標註樣式，這一筆合併既有重複 | 不用等。同上 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.1 指令與失敗輸出 |
| R1.2 | 6.1 設定 |
| R1.3 | 6.2 登記 `checks.json` |
| R1.4 | 6.1 測試 |
| R1.5 | 6.1 `@media` 與 `media.css` 測試 |
| R2.1 | 6.2 合併後零警告 |
| R2.2 | 6.2 與第 9 節畫面比對 |
| R2.3 | 6.2 第一條 |
| R2.4 | 6.2 第二條 |
| R3.1 | 6.1 依賴 |
| R3.2 | 第 9 節 audit |
| R3.3 | 6.1 依賴 |
