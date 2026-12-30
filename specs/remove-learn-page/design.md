# 設計文件 — remove-learn-page

## 1. Overview

拿掉「前情知識」頁，電腦與手機一起。跟著拿掉的有：導覽項目、手機「更多」頁那一項、網址、課文的解析、問號說明視窗的「想了解更多」連結、開頁次數表的那一列、`CONTEXT.md` 的「學習順序」那一節。只刪不加，沒有新的畫面、路由、欄位或請求。

## 2. Goals / Non-Goals

**Goals：**
- 控制台沒有「前情知識」頁，也沒有連到它的入口。
- 只有它在用的程式與測試一起刪掉。
- 舊網址開得出首頁。
- 問號說明與其他頁的開頁次數不變。

**Non-Goals：**
- 不改 `CONTEXT.md` 的名詞定義與區塊說明。
- 不改、不刪以前的開頁紀錄。
- 不改以前的規格、設計稿與更新日誌。
- 不替舊網址做轉址，網址列的字照舊。

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| B1 拿掉前情知識 | 上面列的全部，加上對應的測試與預覽的初始資料 | Summary Only |

只切一個。拆開的話，中間那一版會有「頁還在、課文沒了」或「連結還在、頁沒了」的樣子。

## 4. Architecture

架構不變。課文照舊由 `virtual:block-help` 在建置時打包，只是打包的東西只剩區塊說明。沒有新的相依套件，沒有新的伺服器路由，沒有碰憑證。

## 5. File Structure Plan

| 檔案 | Boundary | 怎麼改 |
|---|---|---|
| `src/web/learn/LearnPage.tsx` | B1 | 刪掉 |
| `src/web/learn/LearnPage.test.tsx` | B1 | 刪掉 |
| `src/web/nav/NavBar.tsx` | B1 | 拿掉導覽項目 |
| `src/web/nav/navModel.ts` | B1 | 拿掉 `learn` 這個 `NavKey` 與兩個路由分支 |
| `src/web/mobile/MobileMore.tsx` | B1 | 拿掉那一項，檔頭註解一起改 |
| `src/web/mobile/MobileShell.tsx` | B1 | 拿掉 `m-learn` 分支 |
| `src/web/route.ts` | B1 | 拿掉 `learn`、`m-learn` 兩種路由與 `learnLesson` |
| `src/web/load/pageNeeds.ts` | B1 | 拿掉兩個分支 |
| `src/web/App.tsx` | B1 | 拿掉匯入與兩個路由分支 |
| `src/web/ready/ReadyRegistry.tsx` | B1 | 拿掉 `useReadyNow`。只有這一頁在用 |
| `src/web/page-opens/record.ts` | B1 | 拿掉兩條規則 |
| `src/shared/page-opens.ts` | B1 | `PAGES` 拿掉 `learn`。順序那一行註解寫明比舊規格少這一種 |
| `seed/page-opens.json` | B1 | 拿掉三處 `learn` 的次數 |
| `src/web/help/HelpDialog.tsx` | B1 | 拿掉「想了解更多」連結 |
| `src/web/styles.css` | B1 | 拿掉 `.help-learn` |
| `src/shared/blockHelpParse.ts` | B1 | 只解析區塊說明。課文與「想了解更多」的解析拿掉 |
| `src/shared/model.ts` | B1 | 拿掉 `Lesson` 型別與 `BlockHelp.learn` |
| `src/web/virtual-block-help.d.ts` | B1 | 型別只剩 `blocks` |
| `CONTEXT.md` | B1 | 刪掉「學習順序」那一節 |
| `src/web/route.test.ts` | B1 | 路由測試換成舊網址回首頁 |
| `src/web/nav/NavBar.test.tsx` | B1 | 五個改四個 |
| `src/web/nav/TopBar.test.tsx` | B1 | 五格改四格 |
| `src/web/nav/navModel.test.ts` | B1 | 拿掉三列 |
| `src/web/nav/useSlideIndicator.test.tsx` | B1 | 「換行到第二行」那一例改用別的項目 |
| `src/web/task/taskRoute.test.tsx` | B1 | 導覽清單 |
| `src/web/usage/usage.test.tsx` | B1 | 順序改跟「更新日誌」比 |
| `src/web/mobile/MobileShell.test.tsx` | B1 | 「更多」頁八項改七項 |
| `src/web/mobile/MobileHome.test.tsx` | B1 | 拿掉只測這一頁連結的那一組 |
| `src/web/mobile/mobile.test.tsx` | B1 | 註解 |
| `src/web/mobile/Pager.test.tsx` | B1 | 清單拿掉 `m-learn` |
| `src/web/mobile/MobileGateTip.test.tsx` | B1 | 清單拿掉 `m-learn` |
| `src/web/mobile/MobileUsageBudget.test.tsx` | B1 | 「別的手機頁」改用新任務頁 |
| `src/web/ready/ReadyPages.test.tsx` | B1 | 拿掉這一頁的就緒測試與 `useReadyNow` 的替身 |
| `src/web/ready/ReadyRegistry.test.tsx` | B1 | 拿掉 `useReadyNow` 那一條 |
| `src/web/relations/routeUsesRelations.test.ts` | B1 | 清單拿掉 `learn` |
| `src/shared/page-opens.test.ts` | B1 | 17 種改 16 種 |
| `src/server/local/page-opens.test.ts` | B1 | 加一條：舊的 `learn` 行不算 |
| `src/web/page-opens/record.test.ts` | B1 | 拿掉兩列 |
| `src/web/page-opens/model.test.ts` | B1 | 沒打開過的頁少一種，排序的例子換一種頁 |
| `src/web/page-opens/PageOpensSection.test.tsx` | B1 | 例子換一種頁 |
| `src/web/page-opens/MobilePageOpens.test.tsx` | B1 | 17 列改 16 列，例子換一種頁 |
| `src/web/page-opens/MobilePageOpens.showcase.test.tsx` | B1 | 等「更多」頁畫好的依據改用別的連結 |
| `src/shared/blockHelpParse.test.ts` | B1 | 拿掉課文的斷言 |
| `src/server/glossary/statusHelp.test.ts` | B1 | 拿掉學習順序那一條 |
| `src/web/help/coverage.test.ts` | B1 | 只對區塊說明。插入測試用條目改加在檔尾 |
| `src/web/help/HelpDialog.test.tsx` | B1 | 連結的測試換成「沒有連結」 |

## 6. Components & Interfaces

### B1 拿掉前情知識（Summary Only）

照第 5 節刪。三件事要注意：

1. **舊網址不另外寫規則。** 拿掉兩條路由比對之後，`#/learn…` 落到 `parseRoute` 最後的首頁，`#/m/learn…` 落到手機路由的「其他 `#/m/` 一律手機首頁」。手機打開的第一個落點照舊判。
2. **解析的回傳形狀只少一格。** `parseBlockHelp` 回 `{ blocks }`。`screenName` 照舊套用。
3. **開頁次數不改讀法。** `learn` 不在 `PAGES` 裡之後，舊紀錄的 `desktop/learn`、`mobile/learn` 認不得，不會算進去。紀錄檔不動。

畫面上的東西從哪裡來。全部是既有的來源，沒有新欄位：

| 畫面 | 欄位 | 從哪裡來 |
|---|---|---|
| 電腦版主導覽 | 四個項目 | `NavBar.tsx` 的項目清單 |
| 手機「更多」頁 | 各項目 | `MobileMore.tsx` 寫死的清單 |
| 每一頁被打開幾次 | 各列、總種數、結論 | `PAGES` 經 `pageOpensView` |
| 問號說明視窗 | 說明文字 | `virtual:block-help` 的 `blockHelp.blocks` |

## 7. Data Models

| 型別 | 改動 |
|---|---|
| `Route` | 少 `learn`、`m-learn` |
| `NavKey` | 少 `learn` |
| `PageKind` | 少 `learn`。由 `PAGES` 推出 |
| `BlockHelp` | 少 `learn` |
| `Lesson` | 刪掉 |

沒有要搬移的資料。

## 8. System Flows

| 開什麼 | 走到哪 |
|---|---|
| 電腦開 `#/learn`、`#/learn/工廠` | 首頁（產線） |
| 手機開 `#/learn` | 手機首頁 |
| 手機開 `#/m/learn` | 手機首頁。沒有要停在首頁的任務時，接著換到產線頁 |
| 電腦開 `#/m/learn` | 產線 |

沒有新增或改到輪詢、計時器，也沒有每一次請求都會跑的新路由。

## 9. Testing Strategy

`npm test`（含型別檢查）與 `npm run build`。型別會抓出漏拿掉的路由分支。

預覽要看的情境，全部用現有的初始資料就造得出來：

| 看什麼 | 情境 |
|---|---|
| 主導覽四個項目 | 不加參數，電腦開 `#/` |
| 手機「更多」頁 | 不加參數，寬 390 開 `#/m/more` |
| 舊網址 | 不加參數，開 `#/learn`、`#/learn/工廠`，寬 390 開 `#/m/learn` |
| 問號說明照常、沒有連結 | 不加參數，首頁點任一個問號 |
| 次數表沒有這一列 | 登記的「每一頁：預設」與「每一頁：每一種頁都打開過」 |

手機首頁換到產線頁那一支走現有的落點程式，這次不改它。預覽的預設資料有待決定任務，錄到的是停在手機首頁。

## 10. Integration & Migration Notes

一個 PR 一次上線。沒有資料搬移，沒有上線順序。上線時還開著舊畫面的分頁會多送一次 `learn` 的開頁，伺服器不認，不影響畫面。

`CONTEXT.md` 只改「這個產品」那一節。

## 11. Open Questions / Risks

沒有還沒決定的事。

| 風險 | 處理 |
|---|---|
| 以後有人在區塊說明寫「想了解更多：」，會當一般字顯示 | 現在一則都沒有。不另外擋 |
| 別的進行中的任務剛好改到導覽或開頁清單 | 合併時照舊解衝突 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 主導覽四個項目 | B1 |
| 1.2 兩邊都沒有這一頁 | B1 |
| 1.3 不留只有它在用的程式 | B1 |
| 1.4 不留只測它的測試 | B1 |
| 2.1 「更多」頁不列 | B1 |
| 2.2 其他項目與順序照舊 | B1 |
| 3.1 舊網址顯示首頁 | B1 |
| 3.2 手機舊網址回手機首頁 | B1 |
| 3.3 照現在的規則換到產線頁 | B1 |
| 3.4 不出現空白或錯誤 | B1 |
| 4.1 問號照常打開 | B1 |
| 4.2 內容相同 | B1 |
| 4.3 沒有連結 | B1 |
| 4.4 連結的程式拿掉 | B1 |
| 5.1 次數表不列 | B1 |
| 5.2 保留舊紀錄 | B1 |
| 5.3 其他頁次數照舊 | B1 |
| 5.4 總種數與結論只算剩下的 | B1 |
| 6.1 沒有「學習順序」那一節 | B1 |
| 6.2 其餘照舊 | B1 |
