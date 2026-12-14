# 需求文件 — plan-annotate

## 專案描述

規格關卡的 requirements 那一道，有畫面的功能會附畫面方案（`specs/<feature>/ui/*.html`）。現在廠主只能用眼睛看，要改就得用文字描述，規格站不一定懂他指哪裡。

這一筆讓廠主在控制台打開渲染後的方案，直接在上面標註：點一個元素，或框一塊區域。每個標註寫意見，可以附參考圖。送出之後，控制台把圖片放進規格分支、把標註整理成一則留言、再退回 requirements，規格站照留言重畫。

只標一打開就看得到的畫面。只做畫面方案。

## 範圍界定

**本次範圍包含：**
- 在控制台的規格頁打開一個功能的每一個方案，渲染出來
- 兩種標註：點元素、框區域
- 每個標註一段意見，可附參考圖（貼上剪貼簿為主，也可從本機選檔）
- 多個方案各自能標註，各有「選這個」
- 送出：圖片 commit 進 `specs/<feature>/feedback/`、整理成一則留言、退回 requirements
- 方案的 HTML 由另一個 port 提供、sandbox 隔離，標註 script 由 server 注入
- 帶框線的截圖由 server 端產

**本次範圍不包含（相鄰但不擁有）：**
- 記錄點過的步驟、標註點了才出現的畫面：廠主說「先只標一打開的畫面」。要標互動後的畫面是之後的事
- 在證據截圖上標註：廠主說「先只做畫面方案」。證據是驗證站產的，另一種標註對象
- 決定頁的重製：另一筆任務。它只放進入口，標註工具在這一筆。這份規格不改決定頁的版面
- 標註設計與 design 那一道、tasks 那一道：只退回 requirements，因為方案在那一道定
- 工人自己看圖：圖只是附在留言與 `feedback/` 裡，規格站怎麼讀不在這一筆
- 把隔離寫成架構規則：`.factory/security.md` 是共用零件，工人改不了，廠主定要做在腳手架，已開 chaols-factory-kit/factory-scaffold#253。這一筆只照那一條規則實作，不改 `security.md`，也不在 `docs/tech-spec.md` 另寫一份
- 標註之後自動重畫：退回之後是派工叫規格站，控制台不直接叫工人（`SPEC.md`「不做的事」）

**沒有人答，照建議走：**

| # | 題目 | 建議 | 猜錯了要改哪裡 |
|---|---|---|---|
| 1 | 截圖失敗（Playwright 起不來）時怎麼辦 | 整個送出失敗，什麼都不 commit，畫面寫出失敗原因 | Requirement 5 第 4 條，改成「照送，標註不帶截圖」 |
| 2 | 方案裡沒有一個地方可標（空白頁） | 框區域仍可用，點元素拿到 `body` | Requirement 2 |
| 3 | 一次送出能附幾張參考圖 | 每個標註最多 5 張，每張最多 5 MB | Requirement 3 第 3 條的數字 |

**廠主已答（任務留言，2026-12-15）：**

| # | 題目 | 廠主的答案 |
|---|---|---|
| A | 一次送出寫多個圖片檔再退回一道，算不算違反不變量第 5 條 | 廠主：「圖片附件不算違反」。圖片是退回那則留言的附件，不改不變量 |
| B | 新的架構規則寫在哪 | 廠主：「B 應該要做在腳手架吧」。寫進腳手架的 `security.md`，已開 factory-scaffold#253。Requirement 6 第 8 條改成照那一條規則 |
| C | 截圖要在筆電上起 Chromium（Playwright） | 廠主：「Chromium 接受」。裝不起來就送出失敗並寫明怎麼裝 |

## 畫面

**方案：** `ui/annotate-plan.html` —— 左邊渲染方案，上面有「點元素／框區域」兩個工具與「選這個方案」，右邊一欄列出全部標註與整體意見。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 方案放在主區，標註清單放右欄 | 廠主要邊看邊寫；清單長度會變，放側欄才不擠到方案 |
| 方案分頁，每個方案各有「選這個」 | 廠主：「多個方案：每個方案都能標註，每個方案有一顆『選這個』」 |
| 一則送出鍵：「送出並退回 requirements」 | 廠主：「送出後退回 requirements」。退回本來就是一個動作 |
| 標註釘在方案上用編號，清單用同一個編號 | 要對得上哪個意見指哪裡 |
| 清單的選擇器與文字截斷並可展開 | `docs/design-system.md`：長文字截斷加 Tooltip |
| 沒有標註時寫「還沒有標註」 | 設計規範：空狀態寫出沒有什麼 |

**故意不照參考做的地方：** 無。廠主沒給設計稿；草圖用純 HTML，樣式不照 Mantine，實作站照 `docs/design-system.md`。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 標註兩種：點元素、框區域 | 廠主：「兩種都要」 | 標註畫面 | Requirement 2 |
| 2 | 只標一打開就看得到的畫面 | 廠主：「先只標一打開的畫面」 | 標註畫面 | Requirement 1 第 3 條 |
| 3 | 每個方案各有「選這個」，沒選也能送 | 廠主對話，見任務內文 | 標註畫面 | Requirement 4 |
| 4 | 方案在另一個 port、sandbox、postMessage 隔離 | 廠主：「好 都照建議補進去」 | 標註畫面 | Requirement 6 |
| 5 | 參考圖貼上為主，也可選檔 | 廠主：「好 都照建議補進去」 | 標註畫面 | Requirement 3 |

**要廠主回答：** 無。A、B、C 廠主都答了，這一版照答案重寫。

## Requirement 1: 打開並渲染方案

**User Story:** 身為廠主，我希望在控制台打開一個規格的畫面方案並看到渲染後的樣子，以便直接指著它說哪裡要改。

#### Acceptance Criteria

1. When 廠主打開一個 `specs/<feature>/ui/` 底下有 `.html` 方案的規格的 requirements，the 控制台 shall 列出每一個方案並渲染廠主選的那一個。
2. If 這個規格的 `ui/` 底下沒有 `.html` 方案，then the 控制台 shall 不顯示標註畫面。
3. The 控制台 shall 只讓廠主標方案一打開就看得到的畫面。
4. If 方案讀不到，then the 控制台 shall 顯示讀取失敗與原因，不顯示成空白方案。
5. The 控制台 shall 只列 `ui/` 底下的 `.html`，不列 `ui/ref/`。

## Requirement 2: 兩種標註

**User Story:** 身為廠主，我希望能點一個元素或框一塊區域來標註，以便工人懂我說的是哪裡。

#### Acceptance Criteria

1. When 廠主在標註模式點方案上的一個元素，the 控制台 shall 建立一個標註，帶那個元素的 CSS selector 與文字。
2. When 廠主框出一塊大於 8 × 8 像素的區域，the 控制台 shall 建立一個標註，帶那一塊的位置與大小。
3. The 控制台 shall 讓每個標註有一段廠主寫的意見，並照實保存，不改寫。
4. When 廠主刪掉一個標註，the 控制台 shall 把它從清單與方案上移除，編號重排。
5. The 控制台 shall 在方案上用編號標出每個標註，並在清單用同一個編號。
6. If 一個元素的文字或 selector 很長，then the 控制台 shall 在清單截斷並可看全文。

## Requirement 3: 參考圖

**User Story:** 身為廠主，我希望每個標註能附參考圖，以便讓工人參照設計。

#### Acceptance Criteria

1. When 廠主在標註的意見欄貼上剪貼簿裡的圖片，the 控制台 shall 把它附在那個標註。
2. When 廠主從本機選圖片檔，the 控制台 shall 把它附在那個標註。
3. If 一個標註已附 5 張，或圖片超過 5 MB，or 檔案不是圖片，then the 控制台 shall 拒絕那一張並寫出原因。
4. The 控制台 shall 讓廠主在送出前移除已附的圖。

## Requirement 4: 多個方案與「選這個」

**User Story:** 身為廠主，我希望每個方案都能標註並選一個，以便一次回覆整輪。

#### Acceptance Criteria

1. The 控制台 shall 讓每一個方案各有自己的標註清單與一顆「選這個」。
2. When 廠主按「選這個」，the 控制台 shall 記下選的是哪一個方案，且同時只有一個方案是被選的。
3. If 廠主沒有選任何方案，then the 控制台 shall 仍允許送出，並在留言裡寫「都不對，照標註重畫」。
4. If 沒有任何標註、也沒有選方案，then the 控制台 shall 不允許送出。

## Requirement 5: 送出，落成 GitHub 事件

**User Story:** 身為廠主，我希望送出就退回 requirements 並留下標註，以便規格站照標註重畫。

#### Acceptance Criteria

1. When 廠主送出，the 控制台 shall 把參考圖與帶框線的截圖 commit 進規格分支的 `specs/<feature>/feedback/`，不放 `ui/`。
2. When 廠主送出，the 控制台 shall 在來源任務留一則留言：先寫選哪一個方案（或「都不對」），再依方案列各標註。
3. The 留言 shall 對每個標註寫出：哪個方案檔、元素位置與文字、截圖的位置、廠主的意見（照實）、參考圖的位置。
4. If 截圖產不出來，then the 控制台 shall 不 commit 任何東西、不留言、不退回，並顯示失敗原因。
5. When 圖片與留言都成功，the 控制台 shall 退回 requirements，照現有退回的方式改 `spec.json`。
6. If 圖片、留言、退回任何一步失敗，then the 控制台 shall 顯示失敗與 GitHub 的原文，不顯示成功。
7. The 控制台 shall 把一次送出當成對一道規格的一個動作，不作用在別的規格或別的道。

## Requirement 6: 方案的隔離

**User Story:** 身為廠主，我希望渲染方案時它碰不到控制台，以便方案裡的 script 偷不到任何東西。

#### Acceptance Criteria

1. The 控制台 shall 在另一個 port 提供方案的 HTML，那個 port 與控制台不同 origin。
2. The 控制台 shall 用 `sandbox="allow-scripts"` 的 iframe 渲染方案，不加 `allow-same-origin`。
3. The 標註 script shall 由 server 注入方案，不由方案自帶。
4. The 方案頁面與控制台 shall 只用 `postMessage` 傳點了哪個元素與位置，不傳其他東西。
5. The 另一個 port shall 只綁 `127.0.0.1`，只接受 Host 是本機的請求，並且不帶控制台的 cookie。
6. The 帶框線的截圖 shall 在 server 端產生，不在瀏覽器裡。
7. The 另一個 port shall 只送 `specs/*/ui/` 底下的檔案，不送別的路徑。
8. The 方案的隔離 shall 照腳手架 `security.md` 的那一條規則（factory-scaffold#253）；這一筆不改 `security.md`。
9. If 方案的 HTML 連外部網址，then the 另一個 port shall 不放行。
