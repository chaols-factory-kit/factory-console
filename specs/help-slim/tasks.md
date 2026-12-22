# 實作任務 — help-slim

- [x] 1. 15 區換成純文字
- [x] 1.1 `CONTEXT.md` 15 條說明換成新說明
  - 「區塊說明」那一節裡，決定模式、產線圖、目前、現在誰在動、合併佇列的經過、經過、各站紀錄、PR、container、風險說明、這一輪派了、關卡的 container 警示、核准列、時間線、手機答覆這 15 條，內文換成 requirements「畫面」表的「新說明」，逐字照貼
  - 每一條拿掉小標題與「想了解更多」那一行
  - 節首那一句改成對得上的話（不再提「名詞與筆數」「你該怎麼做」）
  - 條目名稱不變，前端不動
  - 「這一站跑過的輪」與六條定稿（待決定、重大與重要、進行中、待派工與等待中、待決定任務、重讀）、學習順序一個字不動
  - 可觀察完成狀態：解析 `CONTEXT.md` 之後，這 15 條都有 `plain`、`what` 與 `terms` 是空字串、沒有 `learn`；每一條的 `plain` 與 requirements 表逐字相同，「。」不超過 2 個，不含「配對算出」「不分頁」「一次一輪」「每次開頁重算」；六條定稿的現有逐字測試仍然綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 3.1, 3.2, 3.3_
  - _Boundary: 15 區換成純文字_
- [x] 1.2 測試跟著新內容
  - `src/shared/blockHelpParse.test.ts`：產線圖兩條舊斷言換成新內容的斷言；加 1.1 完成狀態寫的那幾條測試，新說明的字寫在測試裡
  - `src/web/help/coverage.test.ts`：「想了解更多的課名不在學習順序就失敗」改成用自己造的條目解析，不靠 `CONTEXT.md` 裡的字串
  - `src/server/glossary/statusHelp.test.ts`：「格」那一條的略過規則要放行風險說明新說明裡的「落在難撤銷的格」；只改這一個地方，兩條路擇一
  - _偏離原計畫：略過規則原本就放行「落在難撤銷的格」，新說明不用改它，所以 `statusHelp.test.ts` 沒動_
  - 可觀察完成狀態：`commands.test` 全綠；把 15 條中任何一條改成三段格式、加上「想了解更多」或寫成三句，上面的測試會紅並指出條目名
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 15 區換成純文字_
- 驗證站證據：seed 模式，不需要特殊情境。開 `#/task/112`，點「經過」「PR」「目前」旁的問號，視窗只有一段最多兩句的字，沒有小標題與「想了解更多」連結。實作站的完成狀態是上面的測試

- [x] 2. 8 區拿掉問號
- [x] 2.1 `Heading` 的 `help` 改選填，7 個畫面檔拿掉問號
  - `src/web/heading/Heading.tsx`：`help` 改選填；沒給就不畫 `HelpButton`；檔頭註解的「help 必填」改掉
  - 拿掉問號：`TaskSummary.tsx`（摘要）、`Timeline.tsx`（標籤紀錄）、`TaskBody.tsx`（描述）、`Relations.tsx`（相關）、`FactoryPanel.tsx`（專有名詞）、`decide/Header.tsx`（決定頁頭）、`MobileHome.tsx`（手機首頁，連同只裝它的空 `heading-row`）、`MobileSpec.tsx`（手機規格，`heading-row` 留著）
  - 其他區的問號與 `HelpPop`、`InfoRail` 的 `helpKey` 不動
  - 可觀察完成狀態：`Heading` 沒給 `help` 時渲染結果沒有問號按鈕、給了仍然有；這 8 個畫面渲染結果標題旁都沒有問號按鈕；前端原始碼已不再有這 8 個名字當 `help=` 或 `block=` 的字面值；原本斷言這 8 區問號存在的測試已改成不存在
  - _Requirements: 2.1, 3.4_
  - _Boundary: 8 區拿掉問號_
- [x] 2.2 `CONTEXT.md` 刪 8 條，名單與覆蓋測試跟著改
  - 刪摘要、標籤紀錄、描述、相關、專有名詞、決定頁頭、手機首頁、手機規格 8 條；學習順序一個字不動
  - `src/shared/blockHelpParse.test.ts`：區塊名單改成剩下的 21 條
  - `src/web/help/coverage.test.ts`：加一條，8 個名字前端都不再用、`CONTEXT.md` 也不再有
  - 可觀察完成狀態：解析 `CONTEXT.md` 得到的區塊名單剛好是 21 條，不含那 8 個名字；覆蓋測試綠；把其中一條加回 `CONTEXT.md`，覆蓋測試紅並指出「前端沒用到」與該名稱
  - _Requirements: 2.2, 2.3, 2.4, 3.2, 3.3_
  - _Boundary: 8 區拿掉問號_
- 驗證站證據：seed 模式，不需要特殊情境。開 `#/task/112`，摘要、描述、標籤紀錄、相關、專有名詞、頂端這幾區標題旁都沒有問號；同一頁「經過」「PR」「目前」的問號還在。手機寬度開首頁與一筆規格頁，標題旁沒有問號。實作站的完成狀態是上面的測試

## 跟別的規格重疊

`push-spec.sh` 還沒比對過；它若印出重疊的規格，在推完之後補在這一節。
