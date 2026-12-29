# 實作任務 — parent-waiting-order

- [x] 1. 框內排序
  - _Depends: none_
- [x] 1.1 等子任務的主任務排到待派工後面
  - `src/web/map/PipelineMap.tsx` 的 `orderInBox`：排隊任務的分類是 `waiting`、`children`、`merging` 的進「等待中」那一組。`spawning` 與其他照舊在待派工那一組。註解跟著改
  - 不改 `waitingOn`、`countsOf`、`sortInBox`、`compareSince`、`waitingTasks`，不改卡片樣子
  - `src/web/map/orderInBox.test.tsx` 加三種主任務的測試，用任務與關係經過 `classifyQueued` 再排（design 第 9 節）
  - `src/web/map/StationDrawer.test.tsx` 加一條：抽屜裡三種主任務的順序
  - 可觀察完成狀態：測試裡，在等子任務的主任務與子任務都關了等合併的主任務，排在所有待派工後面，等級比較高也一樣
  - 可觀察完成狀態：測試裡，子任務還沒開齊的主任務、子任務都關了而且合併都到了的主任務，留在待派工那一組
  - 可觀察完成狀態：測試裡，「等待中」那一組把等子任務的與被別的任務擋住的混排，等級高的在前，同級編號小的在前
  - 可觀察完成狀態：測試裡，抽屜列出的順序與同一框的 `orderInBox` 相同；既有的 `orderInBox` 測試不改就通過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1_
  - _Boundary: 框內排序_
- [x] 1.2 名詞表與預覽情境的說明跟著改
  - `CONTEXT.md`「這個產品」的「等待中」那一詞：寫明還開著子任務的主任務、子任務都關了等合併的主任務、子任務還沒開齊的主任務各排在哪一組（design 第 6 節最後一張表）。不改「工廠運作」那一節，不改「區塊說明」
  - 改 `.factory/contract.json` 的 `preview.scenarios`：「站的抽屜：每一種說明」那一條裡，講 #9880、#9883、#9885 在規格框卡片位置的那幾句。開預覽看過改完的實際位置再寫。不加新情境，不改別條
  - 可觀察完成狀態：`CONTEXT.md` 的「等待中」那一詞三種主任務都寫到；`contract.json` 是合法 JSON，那一條的說明跟預覽看到的位置一致；`npm test` 通過
  - 驗證站證據：情境「站的抽屜：每一種說明」。電腦首頁的規格框，與點開的規格站抽屜，兩個都拍。抽屜裡 #9880、#1302 排在 #9883、#9885、#811 前面
  - 驗證站證據：同一個情境，寬 390，開 `#/m/line`，拍手機的規格框與點開的抽屜
  - _Requirements: 3.2, 3.3, 3.4_
  - _Boundary: 框內排序_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改預覽的啟動指令與展示版情境 | 不用等 |
| #3204 page-opens | 不是，只是改同一個檔案 `.factory/contract.json`。它加新情境 | 不用等 |
| #3255 machine-history | 不是，只是改同一個檔案 `.factory/contract.json`。它加新情境 | 不用等 |
