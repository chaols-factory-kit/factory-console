# 設計文件 — help-plain-text

## 1. Overview

首頁電腦版六個問號的說明，改成廠主定稿的純文字。做兩件事：

1. 解析與說明視窗學會「純文字」這一種格式，三段格式照舊。
2. 把六條說明換成定稿，名稱改成畫面上看得到的名字，「待決定」拆成「待決定」與「待決定任務」。

說明文字只活在 `CONTEXT.md`，前端不放字。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 純文字與三段兩種格式並存 | 異常的說明（廠主 2026-12-14 答不要，異常卡已拿掉） |
| 六個問號改名、六條說明換成定稿 | 其他頁、手機版、各站的框、產線圖的說明 |
| 覆蓋測試跟著新名字 | 說明視窗的外觀與開關行為 |
| | 「想了解更多」連結：這六條不帶 |

## 3. Boundary Commitments

| Boundary | 內容 | 順序 |
|---|---|---|
| 說明格式：純文字與三段並存 | 型別、解析、說明視窗。沒有任何條目用純文字之前，行為與現在完全相同 | 先做 |
| 首頁六個問號換成定稿 | `CONTEXT.md` 六條、問號名稱、右欄改名、測試跟著改 | 等第一塊合併 |

兩塊各自合併後 CI 都是綠的：第一塊沒有條目用新格式；第二塊把用到新格式的條目與測試一起換。第二塊先合併的話，純文字條目會被舊解析丟掉，說明整個消失，所以第二塊一定等第一塊。

## 4. Architecture

資料流不變：`CONTEXT.md` →（`GET /api/block-help`，每次讀檔）→ `parseBlockHelp` → `HelpDialog`。

`#### <名稱>` 底下沒有任何 `#####` 小標題的條目，是純文字條目。有小標題的，照現在解析。

## 5. File Structure Plan

第一塊：

| 檔案 | 改什麼 |
|---|---|
| `src/shared/model.ts` | `BlockHelp` 加 `plain?: string` |
| `src/server/glossary/blockHelp.ts` | `parseBlocks` 認純文字條目 |
| `src/server/glossary/blockHelp.test.ts` | 純文字、三段並存、空條目略過的測試 |
| `src/web/help/HelpDialog.tsx` | 有 `plain` 就只顯示那段文字 |
| `src/web/help/HelpDialog.test.tsx` | 純文字顯示、三段不變的測試 |

第二塊：

| 檔案 | 改什麼 |
|---|---|
| `CONTEXT.md` | 「區塊說明」那一節：`#### 待決定卡` 改成 `#### 待決定`，`#### 重大卡` 改成 `#### 重大與重要`，`#### 進行中卡` 改成 `#### 進行中`，`#### 待派工卡` 改成 `#### 待派工與等待中`，原本的 `#### 待決定` 改成 `#### 待決定任務`；`#### 重讀` 照舊名。六條內文換成定稿，不帶小標題與「想了解更多」 |
| `src/web/standing/StatusCard.tsx` | `help()` 的四個 `block` 字面值 |
| `src/web/standing/WaitingList.tsx` | 標題與 `help` 改成「待決定任務」 |
| `src/web/help/coverage.test.ts` | 拿掉條目的測試改用新名字 |
| `src/server/glossary/blockHelp.test.ts` | 名稱清單與四張卡的斷言跟著新名字與新內容 |
| `src/server/glossary/statusHelp.test.ts` | 四條卡說明的切法與斷言跟著新名字與新內容 |
| `src/web/standing/standing.test.tsx` | 問號的名字與順序 |

「重讀」在 `src/web/poll/StaleBanner.tsx`，名字沒變，不改 code，只換 `CONTEXT.md` 內文。

## 6. Components & Interfaces

### 6.1 解析（Full Block）

`parseBlockHelp(text)` 的回傳型別不變，`BlockHelp` 多一個選填欄位：

| 欄位 | 意思 |
|---|---|
| `name` | 條目名，也就是問號讀的名字 |
| `plain?` | 純文字條目才有。條目底下去頭尾空行的全文，保留項目符號與分段 |
| `what`、`terms`、`todo?`、`learn?` | 三段條目照舊。純文字條目 `what` 與 `terms` 是空字串 |

判斷規則，每個條目依序：

1. 條目底下有任何 `#####` 行，走現在的三段解析，一個字不改。
2. 沒有，就把底下全文去頭尾空行。空的略過，不進 `blocks`；不空的設成 `plain`。
3. 純文字條目裡的「想了解更多：…」那一行不當說明內文，照現有規則讀成 `learn`。這六條沒有它。

邊界條件：同名條目取第一條（現有行為）；`#####` 以外的小標題（例如寫錯成 `####` 之外的層級）不是三段的標記，當內文。

### 6.2 說明視窗（Full Block）

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 視窗標題 | `HelpDialog` 的 `block` prop，已經有 |
| 純文字內文 | `BlockHelp.plain`，來自 `/api/block-help`，第一塊新增 |
| 三段內文與連結 | `BlockHelp.what`、`terms`、`todo`、`learn`，已經有 |

`plain` 有值就只畫一個 `Body`（空行分段、`- ` 項目、`1. ` 有序項目，現有的函式），不畫任何小標題。`plain` 沒有值就是現在的畫面。

找不到條目、讀不到檔，行為不變。

### 6.3 六條說明與名稱（Summary Only）

六個問號各有一個名稱，名稱就是 `CONTEXT.md` 條目名，也是視窗標題。對照：

| 畫面上 | 問號讀的名稱 | 問號在哪 |
|---|---|---|
| 上排第一張 | 待決定 | `StatusCard.tsx` |
| 上排第二張 | 重大與重要 | `StatusCard.tsx` |
| 上排第三張 | 進行中 | `StatusCard.tsx` |
| 上排第四張 | 待派工與等待中 | `StatusCard.tsx` |
| 右欄 | 待決定任務 | `WaitingList.tsx` |
| 重讀 | 重讀 | `StaleBanner.tsx` |

「待派工與等待中」與 #1257 做完後的卡片標籤同字，已經核對過 `CONTEXT.md`。內文一字不改，照任務 #1256 內文「定稿」那一節貼，但不含「異常」。

## 7. Data Models

只多 `BlockHelp.plain?: string`。`/api/block-help` 的回應形狀其他不變。

## 8. System Flows

廠主點問號 → `HelpDialog` 開啟 → 請求一次 `/api/block-help` → 伺服器讀 `CONTEXT.md` 並解析 → 視窗依 `plain` 有沒有決定畫法。

多久被叫一次：廠主每點開一次問號，一次。沒有輪詢，沒有計時器。一次做多少事：讀一個檔並解析。第一塊不加任何新的呼叫，所以不排請求預算測試。

## 9. Testing Strategy

| 測什麼 | 在哪 |
|---|---|
| 純文字條目解析成 `plain`，保留項目符號與分段 | `blockHelp.test.ts` |
| 三段條目解析結果與改之前相同 | `blockHelp.test.ts` |
| 沒有小標題也沒有字的條目略過 | `blockHelp.test.ts` |
| 純文字只畫那段字，不出現「這一區是什麼」「名詞與筆數」 | `HelpDialog.test.tsx` |
| 三段維持現在的畫面 | `HelpDialog.test.tsx` |
| 六個名稱各自在 `CONTEXT.md` 有條目，前端用到的名字都對得上 | `coverage.test.ts` |
| 六條內文與定稿逐字相同，不含「卡」與位置字樣，不含小標題 | `blockHelp.test.ts` |
| 右欄標題與問號都是「待決定任務」，上排第一張仍是「待決定」 | `standing.test.tsx` |

## 10. Integration & Migration Notes

先第一塊，再第二塊。第二塊合併之後，舊名稱（待決定卡、重大卡、進行中卡、待派工卡）不再出現在問號與 `CONTEXT.md` 的區塊說明；`cells.ts` 與測試裡把它們當程式用語的註解與測試描述不在這一筆範圍，不改。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 純文字判斷靠「沒有 `#####`」 | 之後有人在純文字條目底下加了小標題，會變成三段，並且缺「這一區是什麼」就整條消失。覆蓋測試會抓到：條目沒了，前端的問號找不到 |

沒有要廠主回答的事。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1292 parent-waiting-children | 不是，只是改同一個檔案 `src/shared/model.ts`。它改 `Place`，這一筆改 `BlockHelp`，加 `plain` | 不用等 |
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `src/shared/model.ts`。它改 `PullRequest`，這一筆改 `BlockHelp`，加 `plain` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–1.4、1.5、1.6 | 6.3（內文與名稱，第二塊） |
| R1.7 | 6.3（逐字相同的測試，第二塊） |
| R1.8 | 6.2 視窗標題 |
| R2.1、2.2 | 6.3 |
| R2.3 | 6.3（`CONTEXT.md` 兩條） |
| R2.4、2.5 | 第二塊的 `coverage.test.ts` |
| R3.1、3.5 | 6.1 |
| R3.2 | 6.1 第 1 點 |
| R3.3 | 6.2 |
| R3.4 | 6.2（沒有 `plain` 就是現在的畫面） |
| R4.1、4.2 | 第 4 節（資料流不變）、6.2 |
