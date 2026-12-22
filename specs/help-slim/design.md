# 設計文件 — help-slim

## 1. Overview

問號說明瘦身，分兩件事：

1. 15 區的說明換成最多兩句的純文字（`CONTEXT.md` 的字）。
2. 8 區連問號一起拿掉：`CONTEXT.md` 的條目刪掉，前端不再畫那 8 個問號。

「純文字」這種格式在 #1256（`specs/help-plain-text/`）已經做好：解析、說明視窗都認得，沒有 `#####` 小標題的條目就是純文字。這一筆不改解析，不改說明視窗。說明文字只活在 `CONTEXT.md`，前端不放字。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 15 區換成 requirements「畫面」表的新說明，逐字 | 「這一站跑過的輪」：#2471 已合併，這一筆不碰 |
| 8 區拿掉條目與問號 | 「待決定」「重大與重要」「進行中」「待派工與等待中」「待決定任務」「重讀」六條，一個字都不改 |
| 覆蓋測試與解析測試跟著改 | 解析、`HelpDialog`、`HelpButton` 的行為 |
| `Heading` 的 `help` 改成選填 | 學習順序與各名詞的定義 |

## 3. Boundary Commitments

| Boundary | 內容 | 順序 |
|---|---|---|
| 一、15 區換成純文字 | `CONTEXT.md` 15 條內文換掉；測試跟著新內容；「想了解更多」的覆蓋測試改用自己造的條目 | 先做 |
| 二、8 區拿掉問號 | `CONTEXT.md` 8 條刪掉；`Heading` 的 `help` 改選填；7 個畫面檔拿掉問號；測試跟著改 | 等第一塊合併 |

兩塊各自合併後 CI 都是綠的：

- 第一塊不動前端。15 區的名稱不變，前端用到的名字都還對得上條目。
- 第二塊刪條目與刪問號在同一塊，覆蓋測試的兩個方向（前端有問號而沒條目、有條目而前端沒用）都不會紅。

**為什麼第二塊要等第一塊**：兩塊都改 `CONTEXT.md` 的同一節、都改 `src/shared/blockHelpParse.test.ts`（第一塊改產線圖的斷言，第二塊改名單）。並行會在合併時衝突，不是邏輯相依。排序即可，不影響各自的完成狀態。

## 4. Architecture

資料流不變：`CONTEXT.md` → build 時 `blockHelpPlugin` 讀成 `virtual:block-help`（與 `GET /api/block-help`）→ `parseBlockHelp` → `HelpDialog`。

`#### <名稱>` 底下沒有 `#####` 小標題的條目是純文字。換成純文字的 15 條就是把小標題拿掉、內文換成兩句以內的字，不再有「想了解更多」那一行。

## 5. File Structure Plan

第一塊：

| 檔案 | 改什麼 |
|---|---|
| `CONTEXT.md` | 「區塊說明」那一節：15 條（決定模式、產線圖、目前、現在誰在動、合併佇列的經過、經過、各站紀錄、PR、container、風險說明、這一輪派了、關卡的 container 警示、核准列、時間線、手機答覆）內文換成 requirements 表的「新說明」，拿掉小標題與「想了解更多」。節首那一句「名詞是什麼、數字怎麼算；需要廠主動手的區塊才有『你該怎麼做』」改成對得上的話 |
| `src/shared/blockHelpParse.test.ts` | 產線圖兩條斷言（筆數規則的字）換成新內容的斷言；加一條「15 區是純文字、最多兩句、不含實作細節用語」的測試 |
| `src/web/help/coverage.test.ts` | 「想了解更多的課名不在學習順序就失敗」那一條：現在靠 `CONTEXT.md` 裡的「想了解更多：產品產線」字串，換字之後找不到。改成自己造一份有「想了解更多：不存在的課」的文字去解析 |
| `src/server/glossary/statusHelp.test.ts` | 「這個產品」那一節沒有指畫面框的「格」那條：過濾用的字樣要對得上新的風險說明那一行（見第 11 節） |

第二塊：

| 檔案 | 改什麼 |
|---|---|
| `CONTEXT.md` | 刪 8 條：摘要、標籤紀錄、描述、相關、專有名詞、決定頁頭、手機首頁、手機規格。「學習順序」一個字不動 |
| `src/web/heading/Heading.tsx` | `help` 改選填；沒給就不畫 `HelpButton`。檔頭註解「help 必填」改掉 |
| `src/web/detail/TaskSummary.tsx` | 拿掉 `help="摘要"` |
| `src/web/detail/Timeline.tsx` | 拿掉 `help="標籤紀錄"` |
| `src/web/detail/TaskBody.tsx` | 拿掉 `help="描述"` |
| `src/web/task/Relations.tsx` | 拿掉 `help="相關"` |
| `src/web/detail/FactoryPanel.tsx` | 拿掉 `help="專有名詞"` |
| `src/web/decide/Header.tsx` | 拿掉 `help="決定頁頭"` |
| `src/web/mobile/MobileHome.tsx` | 拿掉「手機首頁」的問號，連同只裝它的那一個空的 `heading-row` |
| `src/web/mobile/MobileSpec.tsx` | 拿掉「手機規格」的問號。`heading-row` 留著，裡面還有標題 |
| `src/shared/blockHelpParse.test.ts` | 區塊名單拿掉那 8 個名字 |
| `src/web/help/coverage.test.ts` | 加一條：8 個名字前端都不再用，`CONTEXT.md` 也不再有 |
| `src/web/heading/*.test.tsx` 或 `Heading` 現有測試 | 加一條：沒給 `help` 就沒有問號按鈕 |
| `src/web/detail/*.test.tsx`、`src/web/mobile/*.test.tsx`、`src/web/decide/*.test.tsx`、`src/web/task/*.test.tsx` | 有斷言這 8 區問號存在的，跟著改成不存在（實作站用 `grep` 找，找不到就不用改） |

`HelpButton` 由別區繼續使用，不動。`src/web/task/HelpPop.tsx`、`InfoRail.tsx` 的 `helpKey` 是右欄自己的另一套，不讀 `CONTEXT.md`，不動。

## 6. Components & Interfaces

### 6.1 15 區的新說明（Summary Only）

字就是 requirements「畫面」那張表的「新說明」欄，逐字照貼，不在這裡重抄一份。每一條放在 `#### <名稱>` 底下，一段文字，沒有小標題。

名稱不變，所以前端 15 處問號一個都不用動。

驗證寫成測試（第 9 節），不靠人讀。

### 6.2 `Heading` 的 `help`（Full Block）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `title`、`sub` | 照舊，必填 | |
| `help` | `string \| undefined`，改成選填 | 有給：畫 `HelpButton block={help}`，跟現在一樣。沒給：標題旁什麼都不畫 |
| `order` | 照舊 | |

邊界條件：

- 沒給 `help` 時，`heading-row` 裡只剩標題，版面不變（標題本來就在左邊）。
- `help` 仍然只准字面字串：`coverage.test.ts` 的 `usedBlocks` 用 `help="…"` 找。選填之後，沒給的呼叫端沒有這個字面值，掃不到，也不該掃到。

### 6.3 8 個畫面檔（Summary Only）

各自拿掉問號那一行。每個畫面這一側的欄位來源不變：這一筆不新增任何欄位、介面或資料來源（第 4.4 節沒有要補的）。

### 6.4 畫面上有哪些欄位（4.4）

沒有新欄位。改的是說明視窗裡的字與 8 個問號的有無。

## 7. Data Models

不變。`BlockHelp` 沒有新欄位。15 條都走現有的 `plain`。

## 8. System Flows

廠主點問號 → `HelpDialog` 開啟 → 讀 `CONTEXT.md` 解析出的條目 → 有 `plain` 就畫那一段字。

多久被叫一次：廠主每點開一次問號，一次。沒有輪詢，沒有計時器。一次做多少事：讀已解析的條目。這一筆不新增任何呼叫，所以不排請求預算測試。

## 9. Testing Strategy

| 測什麼 | 在哪 |
|---|---|
| 15 區的條目都是純文字（有 `plain`，`what`、`terms` 是空字串，沒有 `learn`） | `blockHelpParse.test.ts` |
| 15 區的說明各最多兩句（以「。」數，去掉空白） | 同上 |
| 15 區的說明不含「配對算出」「不分頁」「一次一輪」「每次開頁重算」，也不含「這一區是什麼」「名詞與筆數」「你該怎麼做」「想了解更多」 | 同上 |
| 15 區的說明與 requirements 表逐字相同 | 同上。字寫在測試裡 |
| 六條定稿的說明一個字沒變 | 現有的「六條說明與定稿逐字相同」那一條，不改 |
| 區塊名單是 `CONTEXT.md` 裡剩下的 21 條（第二塊） | 同上 |
| 8 個名字前端都不再用，條目也不在 | `coverage.test.ts` |
| 前端有問號而沒條目、有條目而前端沒用，都失敗並指出名稱 | `coverage.test.ts` 現有的兩條，不改 |
| `Heading` 沒給 `help` 就沒有問號按鈕；給了仍然有 | `Heading` 的測試 |
| 共用名稱的問號（經過、各站紀錄、風險說明）在別的畫面仍然指向同一條 | `coverage.test.ts` 現有的覆蓋測試；`經過` 在上線站標題（`Ship.tsx`）與各站標題（`Spec.tsx`、`Triage.tsx` 等）照舊 |

「兩句」的數法寫死在測試裡：一條說明裡「。」的個數不超過 2。新說明裡的小數點與縮寫不使用「。」，所以這樣數不會誤判。

## 10. Integration & Migration Notes

先第一塊，再第二塊。

- 兩塊都只改文字與問號，沒有資料遷移，沒有 API 改動。
- 第一塊合併後，8 區仍然是三段格式的說明，問號還在；第二塊合併後它們才消失。中間那段時間畫面沒有壞，只是 8 區還沒瘦身。
- 「這一站跑過的輪」在 #2471 已經合併進預設分支。它的條目與問號怎麼變不歸這一筆管；實作站動 `CONTEXT.md` 之前先以預設分支上那一節為準，不要把它的條目蓋回去。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `statusHelp.test.ts` 的「格」檢查 | 它掃「這個產品」那一節有沒有指畫面框的「格」字，用一串正規式略過四格表相關的行，其中有「想了解更多：格」。風險說明的新說明寫「落在難撤銷的格」，要靠現有的「落在難撤銷的格」那個略過規則放行。實作站改完跑這個測試，不過就調整新說明的字或略過規則，兩者擇一，不要同時改 |
| 新說明超過兩句 | 測試用「。」數。寫成一句但用頓號堆很長的，數不出來。這是 requirements 要人判斷的部分，不是測試擋得住的 |
| 「想了解更多」覆蓋測試失去真實樣本 | 第一塊之後 `CONTEXT.md` 裡沒有條目帶「想了解更多」，原本那條測試拿真實檔案改字。改成用自己造的條目，驗的是同一條規則，不是少了一條 |

沒有要廠主回答的事。

## 跟別的規格重疊

`push-spec.sh` 還沒比對過；它若印出重疊的規格，在推完之後補在這一節。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、1.2 | 6.1；第 9 節「各最多兩句」「與 requirements 表逐字相同」 |
| R1.3 | 6.1；第 9 節「不含實作細節用語」 |
| R1.4 | 第 4 節；第 9 節「都是純文字」「不含小標題與想了解更多」 |
| R1.5 | 第 1 節（說明文字只活在 `CONTEXT.md`）；6.2、6.3 沒有放字 |
| R2.1 | 6.2、6.3 |
| R2.2 | 第 5 節第二塊的 `CONTEXT.md` 那一列；第 9 節名單測試 |
| R2.3、2.4 | 第 9 節；`coverage.test.ts` 現有的兩條 |
| R3.1 | 第 2 節 Non-Goals；第 10 節 |
| R3.2 | 第 2 節 Non-Goals；第 9 節「六條定稿」現有測試 |
| R3.3 | 第 5 節（學習順序一個字不動） |
| R3.4 | 6.2（名稱沒變，呼叫端沒動）；第 9 節最後一條 |
