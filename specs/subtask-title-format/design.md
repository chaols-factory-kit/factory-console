# 技術設計 — subtask-title-format

## 1. Overview

規格站開子任務的標題從「`<英文代號> 第 K 塊：<名稱>`」改成「`<英文代號> 子任務 K：<名稱>`」（腳手架 #322）。控制台有兩處各自用正規表示式認舊寫法，一處負責拿掉標題開頭，一處負責把規格步驟對到子任務。這一筆讓兩處都多認新寫法，舊寫法照認。再補初始資料、驗證腳本與名詞表。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 兩處正規表示式多認新寫法 | 改 GitHub 上已開的標題 |
| 初始資料加新舊並排的一組子任務 | 動腳手架、`CONTEXT.md`「工廠運作」 |
| `seed:verify` 認得新寫法的合成標題 | 改程式碼註解與變數名稱（`blockOf` 等） |
| 畫面上的字逐處查過，鎖住不用「塊」指子任務 | 動不指子任務的「塊」 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 認得標題 | `src/shared/subtask.ts` 與 `src/web/task/stations/taskRows.ts` 兩處多認新寫法，含測試與畫面字串的守住測試 |
| 初始資料與名詞 | `seed/` 加合成子任務、`scripts/seed-verify.mjs` 放行、`CONTEXT.md`「這個產品」改寫 |

兩塊互不點名對方新增的東西。「初始資料與名詞」只要新寫法被認得才看得出效果，但它的完成狀態靠 `seed:verify` 與測試驗得到，不必等第一塊；兩塊可並行。畫面上要錄的並排情境靠第二塊的資料與第一塊的辨認一起才成立，所以**第二塊 `--blocked-by` 第一塊**，驗證站才錄得到新標題顯示乾淨（5.3 第三關）。

## 4. Architecture

純前後端共用的字串辨認，不加路由、不加按鈕、不碰 GitHub。

```mermaid
flowchart LR
  T[子任務標題] --> S[shared/subtask.ts]
  T --> R[task/stations/taskRows.ts]
  S --> V[畫面顯示與排序]
  R --> P[規格步驟對子任務]
```

| 節點 | 說明 |
|---|---|
| `shared/subtask.ts` | 拿掉開頭，回傳 K 與名稱。任務頁、產線、清單排序都走它 |
| `taskRows.ts` | 從標題取 K，對 `tasks.md` 頂層項目 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/subtask.ts` | 開頭的正規表示式多認「子任務 K：」 |
| `src/shared/subtask.test.ts` | 新寫法、舊寫法、冒號、空名稱、非兩種寫法的案例 |
| `src/web/task/stations/taskRows.ts` | 取 K 的正規表示式多認新寫法 |
| `src/web/task/stations/taskRows.test.ts` | 新舊混合對得上、兩種都不是對不上 |
| `src/web/task/subtaskRows.test.ts` | 新舊一起照 K 排序、沒有 K 的排後面 |
| `src/web/ui-wording.test.ts` | 新增。掃 `src/web` 與 `src/shared` 的非測試檔，畫面字串不含指子任務的「塊」 |
| `seed/issues.json` | 加一個合成主任務與兩筆子任務（新舊各一） |
| `seed/specs/title-demo/` | 加 `spec.json` 與 `tasks.md`，讓規格步驟對得到 |
| `scripts/seed-verify.mjs` | `SYNTHETIC_SUBTASK` 放行新寫法 |
| `scripts/seed-verify.test.mjs` | 新寫法的合成標題通過、非 `demo-` 開頭的不通過 |
| `CONTEXT.md` | 「這個產品」那一節第 116、540、542 行附近改寫 |

## 6. Components & Interfaces

### 6.1 標題辨認（Full Block）

碰辨認規則，有兩處要對得上，寫清楚。

| 項目 | 規則 |
|---|---|
| 開頭（`shared/subtask.ts`） | 錨在開頭。英文代號、空白，然後「子任務 K」或「第 K 塊」，冒號全形半形，後面的空白吃掉。K 是整數。兩種寫法各自成一個分支，K 從哪個分支取都是同一個數字 |
| 取 K（`taskRows.ts`） | 不錨在開頭，沿用現況：標題任何位置出現「第 K 塊：」或「子任務 K：」就算。現有的初始資料標題有「範例：parent-demo 第 4 塊：已關」，錨住會對不上 |
| 兩處的差異 | 開頭那處要錨，因為它拿掉的是開頭；取 K 那處不錨，因為它只取數字。這是現況，不改 |
| 空名稱 | 拿掉之後剩空白，顯示原標題（Requirement 1 第 5 條） |
| 都不是 | 原樣顯示、不對項目、排序當沒有 K |
| 純文字 | 回傳字串，由 React 當文字顯示，不用 `dangerouslySetInnerHTML` |

「子任務」後的空白允許零個以上，跟舊寫法「第」「塊」中間的寬容一致。

`splitBlockTitle` 與 `blockOf` 的名字與回傳型別不變，呼叫端不用動。

| 畫面欄位 | 來源 |
|---|---|
| 子任務顯示名稱 | 既有的 `SubtaskView.shown`，由 `splitBlockTitle(...).name` 給 |
| `of #N` | 既有的 `SubtaskView.of`，由關係的 `parent` 給，這一筆不動 |
| 規格步驟的對應 | 既有的 `childOfRow`，由 `blockOf` 給 |

沒有新欄位，所以第 5 節不用為畫面列新的介面。

### 6.2 初始資料與名詞（Summary Only）

合成主任務一筆，下面掛兩筆子任務：一筆「`demo-title 子任務 1：…`」、一筆「`demo-title 第 2 塊：…`」，都掛 `parent`，主任務的 `sub_issues` 列出它們。編號用沒人用的 524 起。`seed/specs/title-demo/` 照 `seed/specs/parent-demo/` 的形狀放 `spec.json`（`issue` 指主任務，`phase` 為 `implementing`）與 `tasks.md`，頂層項目 1、2 對得上兩筆。主任務停在規格站，這樣任務頁看得到規格步驟。`SYNTHETIC_SUBTASK` 改成兩種寫法都放行，且仍要求 `demo-` 開頭。`CONTEXT.md` 的三處改成新寫法，並寫明舊寫法照認；「工廠運作」不動。

## 7. Data Models

沒有新資料模型。seed 的新增列用既有欄位。

## 8. System Flows

一筆請求怎麼走沒有變：子任務列表進來，逐筆用 `splitBlockTitle` 取顯示名稱，任務頁用 `blockOf` 把頂層項目對到子任務。

多久被叫一次 × 一次多貴：畫面每次繪製，每筆子任務跑一次正規表示式（字串長度級，不讀檔、不打請求）。規格步驟每列對一次，列數乘子任務數，皆為個位數到數十。比現況多的只是多一個分支，成本同量級。

## 9. Testing Strategy

| 測試 | 驗什麼 | 對到 |
|---|---|---|
| `subtask.test.ts` | 「action-feedback 子任務 8：手機的按鈕換過去」顯示「手機的按鈕換過去」，有主任務 #2614；舊寫法同結果；半形冒號；拿掉後是空就回原標題；不是兩種寫法就原樣；原標題仍在 `full` | R1 |
| `taskRows.test.ts` | 新舊標題對到各自的 K；新舊混在同一個主任務底下各自對；兩種都不是對不到 | R2 |
| `subtaskRows.test.ts` | 新舊一起按 K 由小到大；沒有 K 的排在後面，各依編號 | R3 |
| `ui-wording.test.ts` | 掃 `src/web`、`src/shared` 非測試檔的字串字面值與 JSX 文字，以及 `aria-label`、`title` 屬性，沒有「塊」；允許清單只放「區塊」「占位塊」「框一塊區域」與註解。逐處查過目前沒有指子任務的「塊」，這支測試把它鎖住 | R4 |
| `seed-verify.test.mjs` | 新寫法的 `demo-` 標題通過，非 `demo-` 開頭的新寫法不通過 | R5.3、R5.4 |
| 既有的 `seed:verify`、`npm test`、`npm run build`、`npm run check:secrets` | 照樣通過 | R7 |
| 文字守住 | `CONTEXT.md`「工廠運作」節的內容與合併前一字不差，由 diff 檢查，不另寫測試 | R6.3 |

請求預算：這一筆不新增輪詢與路由，不排請求預算測試。

純文字顯示（R7.4）由一條單元測試保證：標題含 `<b>` 時，顯示結果是字面字串。

## 10. Integration & Migration Notes

| 事項 | 說明 |
|---|---|
| 上線順序 | 腳手架 #322 改格式那一版要等這一筆上線才升級，升級那一側守，這一筆不掛 |
| 預覽情境 | 不必登記新的情境：新舊並排靠初始資料就造得出來，沒有新的造法，所以合約宣告不動 |
| 並排看得到 | 驗證站錄任務頁（#524 的規格步驟）與產線，新舊兩筆顯示名稱相同形狀、旁邊都有 `of #524` |
| 舊資料 | GitHub 上已開的舊標題照認，沒有遷移 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 腳手架 #322 最後採的字 | 任務內文寫「子任務 K」。若 #322 改了別的字，要另開一筆 |
| 編號 524 起是否與日後初始資料撞 | `seed:verify` 已檢查編號唯一，撞了會紅 |
| 「塊」掃描太鬆或太緊 | 允許清單只放三個已知詞，新增其他不指子任務的詞要手動加，這是刻意的，不然會被默默放過 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（合約宣告）。這一筆其實不改它，列在這裡只是 10 的敘述被比對到 | 不用等 |
| #2614 | 不是，只是改同一個檔案（合約宣告）。這一筆不改它 | 不用等 |
| #2602 | 不是，只是改同一個檔案（`seed/issues.json`）。它補 9 開頭的編號，這一筆用 524 起的編號，不撞 | 不用等 |
| #2598 | 不是，只是改同一個檔案。它把 `seed/issues.json` 拆成每筆一個檔、`seed-verify.mjs` 改讀模組。我加的是新編號的幾筆資料與一條放行的正規表示式，不是它加的東西 | 不用等。實作時若 #2598 已合併，新資料就放進它的新位置、照它的格式；還沒合併就加進現有的檔案 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.7 | 6.1 開頭規則；測試 `subtask.test.ts` |
| R2.1–R2.4 | 6.1 取 K 規則；測試 `taskRows.test.ts` |
| R3.1、R3.2 | 6.1（排序走 `splitBlockTitle`）；測試 `subtaskRows.test.ts` |
| R4.1、R4.2 | 9 的 `ui-wording.test.ts` |
| R5.1–R5.4 | 6.2；`seed-verify.mjs` 與其測試 |
| R6.1–R6.3 | 6.2 的 `CONTEXT.md` |
| R7.1–R7.4 | 4 架構（不加路由與寫入）；9 的既有檢查與純文字測試 |

反向：6.1 對到 R1、R2、R3；6.2 對到 R5、R6；`ui-wording.test.ts` 對到 R4；沒有對不到驗收條件的塊。
