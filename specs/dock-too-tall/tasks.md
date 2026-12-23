# 實作任務 — dock-too-tall

- [x] 1. 長題目的預覽情境
- [x] 1.1 初始資料加一筆題目很多的待裁決任務
  - _偏離原計畫：規格說題目放內文。但畫面讀題目是看工人停下來問的那則留言（「## 要廠主決定」），內文不會被讀成題目。所以 30 題放在 #9140 的那則留言，內文只有一句說明。測試也讀那則留言。另外 `seed/poll/clear.json`、`routes.tasks.test.ts` 的等廠主清單、`seed-verify.test.mjs` 的待決定清單各補了 9140，不然既有測試會紅_
  - `seed/issues.json` 加一筆：開著、帶 `fac-needs-decision`、沒有 `parked`。編號挑沒用過的 9 開頭編號
  - 內文照現有待裁決的格式（`### 問題 N`，每題一張選項表與一行建議），共 30 題，其中一題選項很長、一題字很長
  - 可觀察完成狀態：`npm run seed:verify` 過；測試讀 `seed/` 看得到這一筆帶 `fac-needs-decision`、沒有 `parked`，內文有 30 個 `### 問題`；現有比對筆數的測試照樣綠（不寫死筆數）
  - _Requirements: 2.1, 2.2, 2.3, 3.1_
  - _Boundary: 長題目的預覽情境_
- [x] 1.2 登記預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加 `{ name: "待決定：題目很長", how, from: "specs/dock-too-tall/" }`，`how` 照 design 第 6 節第 1 塊
  - 可觀察完成狀態：`contract.json` 的 `preview.scenarios` 有名為「待決定：題目很長」的一條，`how` 寫的編號就是 1.1 加的那一筆；合約宣告的檢查（若有）仍綠
  - _Requirements: 2.1_
  - _Boundary: 長題目的預覽情境_
- 驗證：沒有可操作的畫面（只加初始資料與登記）。證據指向 seed 驗證與測試

- [ ] 2. 等決定的固定列
- [ ] 2.1 等決定時固定列不貼底
  - `src/web/task/ActionDock.tsx`：`box === "待補充" || box === "待裁決"` 時，根元素帶 `data-flow="true"`，其他 box 不帶。`Triage`、`DecideAnswer`、`AnswerBar`、`TriageButtons` 與送出的路徑、body 不動
  - `src/web/styles.css`：加 `.action-dock[data-flow="true"] { position: static; }`，`margin-top`、`padding`、`border-top` 不動
  - `src/web/task/gatePanels.test.tsx`：加測試
  - 可觀察完成狀態：測試看得到待補充、待裁決的 `.action-dock` 帶 `data-flow="true"`，審查關卡、驗證關卡的不帶；樣式檔裡 `.action-dock[data-flow="true"]` 是 `position: static`，`.answer-bar` 是 `position: sticky; bottom: 0`，既有 `.action-dock` 仍是 sticky；`npm test` 全綠，送出回答的既有測試不改也過
  - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3_
  - _Boundary: 等決定的固定列_
- 驗證站證據：情境「待決定：題目很長」，1905×940。錄中欄捲到題目中間與捲到底各一張：題目完整、「要選一個」不跟下面的字疊、底部只有補充說明與三個按鈕且按得到

- [ ] 3. 目錄按鈕在右上角
- [ ] 3.1 按鈕、選單、留白、層級
  - `src/web/styles.css`：`.reading-toc-button` 靠右（`margin-left: auto`）；`.reading-toc` 改 `right: 0; left: auto`，寬度設定不變；目錄外框的下一個兄弟加 `padding-right: 44px`；`z-index` 由 5 改 7；手機寬度（≤768px）的面板不動
  - `src/web/task/ReadingToc.tsx`：只改註解成右上角，結構、`data-*`、`aria-label` 不動
  - 可觀察完成狀態：測試讀樣式檔看得到目錄的 `z-index` 大於 `.spec-bar`、`.action-dock`、`.answer-bar`，`.reading-toc` 有 `right: 0`，按鈕有 `margin-left: auto`，下一個兄弟有 `padding-right: 44px`；`useReadingToc.test.tsx` 與其他現有找元素的測試不改也過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - _Boundary: 目錄按鈕在右上角_
- 驗證站證據：情境「待決定：題目很長」，#2373 實作站中欄頂端，捲動前與捲動後各一張，按鈕在右上角、四邊框線都在、點了選單往左下展開不超出右邊
- 驗證站證據：另一站有目錄的中欄頂端一張（例如內文站），按鈕整顆看得到、第一行字沒被擋；1280 寬再拍一張
