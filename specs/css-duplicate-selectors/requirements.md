# 需求文件 — css-duplicate-selectors

## 專案描述

#2252：`src/web/updatelog/updatelog.css` 裡寫了兩個 `.ul-card`，後面那個蓋掉前面那個，更新日誌整個跑版。CI 全綠，沒有東西擋得到。

廠主的話：「要怎樣做避免以後上了會把別的弄壞的change」，對三條建議答「1 2>要做」。這是第 2 條：CI 加一道檢查，同一份 CSS 檔裡同一個選擇器寫了兩次就紅，擋合併。

做法：用 stylelint 的 `no-duplicate-selectors`，只開這一條。現有 CSS 裡已經重複的，這一筆先清掉，檢查才會是綠的，清的時候畫面不能變。

它擋不到跨檔案撞名，是過渡。根本的做法（改用 CSS Modules）是同一次對話的第 1 條，另一筆。

## 範圍界定

**本次範圍包含：**
- 新增 `stylelint` 為開發依賴，lockfile 跟著變
- 一份 stylelint 設定，只開 `no-duplicate-selectors`
- 一個 npm 指令，檢查 `src/web/` 底下所有 `.css`
- 把現有 CSS 裡已經重複的選擇器合併，畫面不變
- 登記進 `.factory/checks.json` 的 `ci`，紅了擋合併

**本次範圍不包含（相鄰但不擁有）：**
- 其他 stylelint 規則：廠主指定只開這一條，其他規則會讓現有檔案冒出一大堆無關的紅
- 跨檔案的選擇器撞名：這條規則看不到，根本解法是 CSS Modules，廠主說另一筆
- 改用 CSS Modules：同上，另一筆
- 檢查 `docs/design/` 底下的 CSS：那是設計稿，不進產品，也不進建置
- 修 #2252 的那個 `.ul-card`：#2252 的事，這一筆等它修完再清剩下的

## 沒有人答，照建議走

| 題目 | 建議 | 猜錯了要改哪裡 |
|---|---|---|
| 檢查範圍 | 只管 `src/web/` 底下的 `.css`，不含 `docs/design/` | 改 npm 指令的路徑 |
| 不同 `@media` 裡的同一個選擇器 | 照規則的預設：不同的 at-rule 區塊不算重複，不另外設定 | 改 stylelint 設定 |
| 故意分兩段寫的重複（同一個選擇器在兩處補不同屬性） | 一律合併成一段，順序保持原本最後生效的結果 | 合併的那一塊重做 |

## Requirement 1: 重複的選擇器在 CI 紅

**User Story:** 身為廠主，我希望同一份 CSS 檔裡重複寫同一個選擇器時 CI 就紅，以便後面的覆蓋前面的這種跑版不會上線。

#### Acceptance Criteria

1. If `src/web/` 底下的某個 `.css` 檔裡同一個選擇器出現兩次, then the 檢查 shall 失敗，並列出檔案與行號。
2. The 檢查 shall 只開 `no-duplicate-selectors` 這一條規則。
3. The 檢查 shall 跑在 CI 的 `ci` 清單裡，而且紅了擋合併。
4. The 檢查 shall 有一個測試，證明故意重複的 CSS 會失敗、乾淨的 CSS 不報錯。
5. When 同一個選擇器出現在不同的 `@media` 區塊, the 檢查 shall 不報錯。

## Requirement 2: 現有的重複先清掉

**User Story:** 身為廠主，我希望加上檢查的同時 CI 是綠的，以便第一天起「紅了不能合併」就是真的。

#### Acceptance Criteria

1. When 檢查加進 CI, the `src/web/` 底下所有 `.css` shall 通過檢查。
2. The 清除重複 shall 不改變任何畫面的呈現。
3. When 同一個選擇器的兩段寫了同一個屬性, the 合併後的那一段 shall 保留原本最後生效的值。
4. The 清除重複 shall 不改動選擇器之間的相對順序，除非合併必須移動，而且移動不改變最後生效的樣式。

## Requirement 3: 新增依賴不帶來新風險

**User Story:** 身為廠主，我希望新增的開發依賴不讓現有的資安檢查變紅。

#### Acceptance Criteria

1. The `stylelint` shall 只加在 `devDependencies`。
2. When 加入 `stylelint`, the `npm audit --audit-level=high` shall 仍然通過。
3. The `stylelint` shall 不進建置輸出。
