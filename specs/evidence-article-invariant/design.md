# 設計文件 — evidence-article-invariant

## 1. Overview

把 `SPEC.md` 的不變量 7 改成「PR 的證據文章一打開就是展開的。」。照抄那一句的 `README.md`，與鎖住字面的測試，一起改。只改字，不改任何畫面與行為。

## 2. Goals / Non-Goals

**Goals**

- 不變量 7 跟 #2949 上線後的畫面一致。
- 現在還在用的地方只有一種說法。

**Non-Goals**

- 不改證據節點的順序與收合。那是 #2949 的事。
- 不改 `specs/` 底下舊規格抄的舊句子。它們是別的任務核准過的規格。
- 不改 `docs/design/` 底下畫面稿的範例資料。它記的是過去的證據說明。
- 不另外加一句說明「驗證紀錄」收合。見第 11 節。

## 3. Boundary Commitments

| Boundary | 擁有什麼 | 不擁有什麼 |
|---|---|---|
| A. 不變量字句 | `SPEC.md` 不變量 7 的字，以及照抄它的兩處 | 其他不變量、畫面、舊規格、畫面稿 |

只有一個 Boundary。`SPEC.md` 與測試分開合併的話，先合併的那一筆 CI 一定紅。

## 4. Architecture

沒有架構改動。`SPEC.md` 是驗證站的判準來源。`src/shared/specInvariants.test.ts` 讀 `SPEC.md`，逐條核對第 1 到 12 條的字。`README.md` 是照抄給人讀的一份。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `SPEC.md` | 改：不變量表第 7 列的字 | A |
| `README.md` | 改：「設計思維」底下照抄的那一行 | A |
| `src/shared/specInvariants.test.ts` | 改：第 7 條的預期字串 | A |

沒有新增檔案。

## 6. Components & Interfaces

### A. 不變量字句（Summary Only）

三處各換一句。

| 檔案 | 舊 | 新 |
|---|---|---|
| `SPEC.md` 第 7 列 | PR 的證據一打開就是展開的。 | PR 的證據文章一打開就是展開的。 |
| `README.md`「設計思維」 | PR 的證據一打開就是展開的 | PR 的證據文章一打開就是展開的 |
| `src/shared/specInvariants.test.ts` 第 7 條 | PR 的證據一打開就是展開的。 | PR 的證據文章一打開就是展開的。 |

`README.md` 那一行是清單項目，跟原來一樣不加句號。表格其他列、編號、其他段落一個字都不動。

沒有畫面欄位，沒有介面與型別的改動。

## 7. Data Models

沒有資料模型改動。

## 8. System Flows

沒有執行期的流程改動。沒有輪詢、計時器或路由被改到。

改完之後，兩個地方讀到新的字：CI 跑測試時讀 `SPEC.md`，驗證站之後產證據時拿它當判準。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 第 7 條是新的字 | `specInvariants.test.ts` 的「第 1 到 12 條的字與編號不變」 | 1.1、2.2 |
| 其他各條與編號不變 | 同一支測試既有的四條斷言 | 1.2 |
| `README.md` 是新的字 | 在 `README.md` 找舊句子，找不到；找新句子，找得到 | 2.1 |

`npm test` 要綠。這一筆沒有可操作的畫面，驗證站不錄影，證據指向測試。

## 10. Integration & Migration Notes

三個檔案放在同一個 PR。沒有資料搬移，沒有部署步驟。

先後順序：要等 #2949。派工查過，#2949 已經關了。

退回的方法：還原那一個 PR。

## 11. Open Questions / Risks

| 事項 | 處理 |
|---|---|
| 不變量是產品決定。新的字是 Claude 依廠主授權選的，廠主沒有看過這一題 | requirements 的專案描述與任務留言已寫明。廠主不同意就還原 |
| 新的那一句沒有提到「驗證紀錄」那一章預設收合 | 照 requirements 的「採用建議之事項」：那是 #2949 定的畫面，不算違反 |
| 舊規格仍抄舊句子，讀的人可能看到兩種說法 | 判準只看 `SPEC.md`。舊規格記的是當時的判準 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 不變量 7 寫新句子 | A |
| 1.2 其他各條的字與編號不變 | A |
| 2.1 `README.md` 那一句 | A |
| 2.2 測試用新句子核對 | A |
