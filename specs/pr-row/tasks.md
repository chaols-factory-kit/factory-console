# 實作任務 — pr-row

- [x] 1. B1 初始資料
- [x] 1.1 #2474 補一則風險說明，並登記預覽情境
  - 改 `seed/pulls/9822.json`：`comments` 加一則風險說明，欄位照 `design.md` 第 6 節 B1
  - 改 `contract.json` 的 `preview.scenarios`：加一條「PR 那一列：一個與兩個以上的 PR」，`name`、`how`、`from` 照 `design.md` 第 6 節 B1
  - 可觀察完成狀態：`9822.json` 的 `comments` 有兩則，依序是風險說明與證據；`contract.json` 是合法 JSON 而且有那一條，三個欄位都不空；`npm test` 全綠
  - 驗證站證據：情境「PR 那一列：一個與兩個以上的 PR」，#2474 的審查站看得到那一份風險說明
  - _Requirements: 1.2_
  - _Boundary: B1 初始資料_
  - _偏離原計畫：完成狀態要 `npm test` 全綠。工人的機器上整套跑一次有 32 條紅，看到的是 5 秒逾時與逾時後的斷言失敗。改成：紅的那幾支用單一 worker 重跑、逾時門檻不改，32 條都要過；整套全綠看 PR 的 CI_

- [x] 2. B2 中欄那一列與手機頂端
- [x] 2.1 驗證站、審查站的那一列
  - 改 `PrLine.tsx`、`Review.tsx`、`Verify.tsx`，照 `design.md` 第 6 節 B2
  - `styles.css` 加 `.pr-line` 與 `.pr-line-diff`；`mobile.css` 加「看 diff」高 44px
  - 畫面照 `docs/design/pr-row/mock.html`
  - 可觀察完成狀態：測試看得到一個 PR 時那一列的文字只有「看 diff」；兩個以上（含已關掉的）時多 `PR #<編號>`；舊的輪次一樣；整列沒有版本；連結開 files 頁、新分頁；工人的文章照舊
  - 驗證站證據：情境「PR 那一列：一個與兩個以上的 PR」。電腦與手機各錄一個 PR、兩個以上 PR 的驗證站與審查站，含 #2473 的舊輪次
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 3.1, 3.2_
  - _Boundary: B2 中欄那一列與手機頂端_
  - _偏離原計畫：design.md B1 寫「#2474 有兩個 PR」，實際只對到 #9822 一個（分支 `task/<編號>` 對得到時，`task/2474-b` 的 #9823 不算），預覽看不到寫編號的那一種。改成：初始資料加一個已關掉的 PR `seed/pulls/9820.json`。關掉的不會讓 #2474 變成「多PR」異常_
- [x] 2.2 實作站的那一列
  - 新增 `pullFacts.ts`，`InfoRail.tsx` 改從它拿用字與挑 PR
  - 改 `Implement.tsx`，照 `design.md` 第 6 節 B2
  - 可觀察完成狀態：測試看得到一個 PR 時沒有 `implement-line`，直接是 PR 說明或「這一輪改了什麼」；兩個以上時每一個 PR 上面一列，寫可點的 `PR #<編號>`、「開著／已合併／已關掉」、「CI 通過／失敗／跑著／沒有」；右欄的測試照舊全綠
  - 驗證站證據：同一條情境。電腦與手機各錄 #2470（一個 PR）與 #258（兩個 PR）的實作站
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1_
  - _Boundary: B2 中欄那一列與手機頂端_
  - _偏離原計畫：完成狀態寫「兩個以上時每一個 PR 上面一列」。實作站每一輪的 PR 那一步本來就只畫編號最大的那一個 PR 的內容，design.md 寫內容不動。改成：畫出來的那一份內容上面一列，編號較舊的 PR 照舊不在中欄_
- [x] 2.3 手機頂端的 PR
  - 改 `MobileTaskHead.tsx` 與 `mobile.css`，照 `design.md` 第 6 節 B2
  - 可觀察完成狀態：測試看得到有 PR 時是 PR、CI、commit 三列，內容跟右欄一樣；`#<編號>` 開那個 PR、新分頁，沒有 `repo` 時不能點；沒有 PR 時寫「還沒有 PR」而且沒有 CI 與 commit；兩個以上時挑的跟右欄同一個；其他列照舊；樣式檔裡連結的 `min-height` 是 44px
  - 驗證站證據：同一條情境。手機錄 #110 與 #9731 的頂端；亮色、暗色各一次，360 寬不超出畫面（含中欄那一列）
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 5.1, 5.2_
  - _Boundary: B2 中欄那一列與手機頂端_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`），情境與樣式都是另外的 | 不用等 |
| #2826 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2887 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`、`Verify.tsx`）。它管合併佇列那一行，這一筆管 PR 那一列 | 不用等 |
| #2918 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另外兩條情境 | 不用等 |
