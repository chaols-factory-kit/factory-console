# 技術設計 — settings-decide-mode-help

## 1. Overview

設定選單的「決定模式」標題旁加一個問號，點開是既有的說明視窗。說明文字寫在 `CONTEXT.md`「區塊說明」的新條目 `#### 決定模式`。不新增元件、不新增 API、不動資料形狀。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 標題旁放 `HelpButton block="決定模式"` | 工人數那一區的問號 |
| `CONTEXT.md` 新增 `#### 決定模式` | 改開關行為、預設值、儲存流程 |
| 讀取中占位與讀不到時不畫問號 | 改 `LoosenDialog` 的文字 |
| 測試鎖住問號與說明內容 | 在說明加「你該怎麼做」 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 決定模式說明與問號 | `CONTEXT.md` 新條目、`SettingsContent.tsx` 標題旁的 `HelpButton`、對應測試 |

只有一塊。條目與問號缺一就會讓 `src/web/help/coverage.test.ts` 紅（前端用了而 `CONTEXT.md` 沒有，或反過來），所以兩者必須在同一塊、同一個 PR。

## 4. Architecture

沿用現有的區塊說明機制：前端 `HelpButton` 只帶區塊名稱，說明由 server 每次請求重讀 `CONTEXT.md` 解析後回給說明視窗。這一筆只新增一個區塊名稱。

```mermaid
flowchart LR
  A[SettingsContent 標題] --> B[HelpButton 決定模式]
  B --> C[說明視窗]
  C --> D[CONTEXT.md 決定模式]
```

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `CONTEXT.md` | 改：「區塊說明」新增 `#### 決定模式` | A |
| `src/web/settings/SettingsContent.tsx` | 改：標題旁加 `HelpButton` | A |
| `src/web/settings/SettingsContent.test.tsx` | 改：加問號的測試 | A |

## 6. Components & Interfaces

### 6.1 標題旁的問號（Summary Only）

在 `SettingsContent.tsx` 畫標題的那一列，`<h3 className="settings-title">` 後面、「自訂」標記前面，加 `<HelpButton block="決定模式" />`。問號放在 `<h3>` 外面，標題文字仍是「決定模式」。區塊名稱必須是字面字串，覆蓋測試只認字面字串。

畫的欄位與來源：

| 欄位 | 從哪來 |
|---|---|
| 問號 | 既有元件 `HelpButton`（`src/web/help/HelpButton.tsx`），只帶 `block` |
| 說明內容 | 既有的區塊說明讀取，來源是 `CONTEXT.md` 的 `#### 決定模式` |

讀取中占位（`SettingsSkeleton`）與「設定讀不到」的提早回傳都在標題那一列之前，本來就不畫標題列。問號放在標題列裡，自然不出現。不需要另外加判斷。

### 6.2 `CONTEXT.md` 條目（Summary Only）

格式同「待決定」：`##### 這一區是什麼`、`##### 名詞與筆數`，不寫「你該怎麼做」。條目放在「區塊說明」那一節裡，位置與其他條目同層。內容照 requirements 已定的事：

| 寫什麼 | 對到 |
|---|---|
| 親自：任務停在這一格，等廠主決定 | Requirement 2 第 1 條 |
| 自動：派工代為核准，不代為拒絕 | Requirement 2 第 2 條 |
| 全域設定，個別任務可用模式標籤覆寫 | Requirement 2 第 3 條 |
| 以下即使自動照樣會停：難撤銷 × 大範圍、待補充、待裁決、工人失敗 | Requirement 2 第 4 條 |
| 不寫「要退回仍是廠主的事」 | Requirement 2 第 5 條 |

用詞只用 `CONTEXT.md` 名詞表的詞，實作時對照名詞表與 `_避免_` 欄。

## 7. Data Models

無變動。

## 8. System Flows

廠主點問號，說明視窗向既有的區塊說明讀取發一次請求，取得「決定模式」條目。這一塊沒有新增輪詢、計時器或每次請求都跑的路由，不排請求預算測試。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `SettingsContent.test.tsx` | 設定載入後，決定模式標題旁有名為「決定模式」的問號，且 `.settings-title` 文字仍是「決定模式」 |
| `SettingsContent.test.tsx` | 讀取中占位沒有問號；設定讀不到時沒有問號 |
| `src/web/help/coverage.test.ts`（既有，不改） | 前端用到「決定模式」而 `CONTEXT.md` 沒有條目時失敗，對到 Requirement 3 第 2 條 |
| 說明內容 | 說明含五條已定的事（含「以下即使自動照樣會停」與四種例外），不含「要退回仍是廠主的事」。以 `CONTEXT.md` 解析結果驗，或以 grep 為準 |

既有 `SettingsContent.test.tsx` 有一條斷言「沒有副標與說明」，問號是按鈕不是副標文字，實作時確認它不被新增的按鈕弄紅，必要時只調整那一條的斷言範圍。

## 10. Integration & Migration Notes

`CONTEXT.md` 與問號同一個 PR 上線。無資料遷移。

## 11. Open Questions / Risks

- 無。

## 跟別的規格重疊

由 `push-spec.sh` 比對。它印出重疊的規格時，在這一節逐一補上。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2 | 6.1 標題旁的問號 |
| 1.3、1.4 | 6.1 提早回傳不畫標題列 |
| 2.1、2.2、2.3、2.4、2.5、2.6 | 6.2 `CONTEXT.md` 條目 |
| 3.1 | 6.2 格式同「待決定」 |
| 3.2 | 第 9 節 既有的 `coverage.test.ts` |
