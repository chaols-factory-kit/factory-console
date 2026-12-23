# 需求文件 — review-clean-at-gate

## 專案描述

「看風險說明」那一格會停的任務，審查站判 `fac-review-clean` 之後，派工其實會停下來等廠主。廠主還沒貼 `fac-gate-reviewed` 的時候，它是待決定。

控制台現在不是這樣顯示。它把這筆任務放在驗證框、寫待派工，好像派工馬上會接手。決定頁已經照停的算（它把這筆放進清單），產線圖與其他幾處沒有，同一筆任務在不同地方說不同的話。

#2565 就是這樣：主任務 #2468 帶 `fac-gate-engineer`，子任務沿用，審查站判 clean，控制台卻寫待派工。

這一筆要讓同一筆任務在每個地方說同一件事。派工怎麼派不動，錯的只有控制台的顯示。

## 範圍界定

**本次範圍包含：**
- 審查那一格會停、帶 `fac-review-clean`、還沒帶 `fac-gate-reviewed` 的任務，放在審查關卡，狀態是待決定
- 這筆任務在產線圖、任務頁、首頁狀態卡、手機版清單與決定頁的位置與狀態一致
- 貼了 `fac-gate-reviewed`、審查那一格是自動、帶 `fac-review-flagged`、讀不出關卡設定這四種情況，維持現在的樣子

**本次範圍不包含（相鄰但不擁有）：**
- 派工怎麼派：派工本來就會停，錯的只有控制台的顯示。這一筆不改派工
- #2565、#2566 本身怎麼處理：那是那兩筆任務自己的事，不在這一筆

## Requirement 1: 會停的 clean 放在審查關卡

**User Story:** 身為廠主，我希望審查那一格會停的任務，在審查站判 clean 之後，控制台把它放在審查關卡、寫待決定，以便我知道它在等我看風險說明，不是在等派工。

#### Acceptance Criteria

1. When 一筆任務帶 `fac-review-clean`、沒有 `fac-gate-reviewed`，而且它實際生效的審查那一格是停，the 控制台 shall 把它放在審查關卡，狀態是待決定。
2. The 控制台 shall 照任務自己的模式標籤、主任務的模式標籤、整座工廠的預設，依這個順序判斷它實際生效的審查那一格。
3. When 主任務帶 `fac-gate-engineer`、子任務沒有自己的模式標籤，the 控制台 shall 以 `fac-gate-engineer` 判斷子任務的審查那一格。
4. When 這是 #2565 的情況（主任務 #2468 帶 `fac-gate-engineer`，子任務帶 `fac-review-clean`、沒有 `fac-gate-reviewed`），the 產線圖 shall 把它放在審查關卡，狀態是待決定。

## Requirement 2: 看過了就回到驗證框

**User Story:** 身為廠主，我希望我貼了 `fac-gate-reviewed` 之後，這筆任務回到等派工的樣子，以便我知道它已經交給派工。

#### Acceptance Criteria

1. When 第 1 組的那一筆貼了 `fac-gate-reviewed`，the 控制台 shall 把它放在驗證框，狀態是待派工。

## Requirement 3: 自動與 flagged 照現在

**User Story:** 身為廠主，我希望這次修正不改變不相關的任務，以便我不用重新對照整張產線圖。

#### Acceptance Criteria

1. When 一筆帶 `fac-review-clean` 的任務，它實際生效的審查那一格是自動（例如照整座工廠預設、沒貼模式標籤），the 控制台 shall 把它放在驗證框，狀態是待派工。
2. When 一筆任務帶 `fac-review-flagged`，the 控制台 shall 把它留在審查關卡，跟現在一樣。
3. If 讀不出關卡設定，then the 控制台 shall 照現在的判法放置審查標籤的任務。

## Requirement 4: 每個地方說一樣的話

**User Story:** 身為廠主，我希望同一筆任務在每個畫面看起來是同一個狀態，以便我不用猜哪一個畫面才對。

#### Acceptance Criteria

1. When 一筆任務符合第 1 組的條件，the 產線圖 shall 把它放在審查關卡，狀態是待決定。
2. When 一筆任務符合第 1 組的條件，the 任務頁 shall 寫它在審查關卡、狀態是待決定。
3. When 一筆任務符合第 1 組的條件，the 首頁的狀態卡 shall 把它算在待決定，不算在待派工。
4. When 一筆任務符合第 1 組的條件，the 手機版清單 shall 把它列在待決定，不列在待派工。
5. When 一筆任務符合第 1 組的條件，the 決定頁 shall 把它放在清單裡，跟其他四處一致。

## 驗收對照

任務內文的六條驗收，每一條對到下面哪一條驗收條件。

| 任務的驗收 | 來源 | 對到 |
|---|---|---|
| 1. #2565 的情況，審查關卡、待決定 | 廠主 | Requirement 1 第 1 到 4 條，Requirement 4 第 1 條 |
| 2. 貼了 `fac-gate-reviewed`，驗證框、待派工 | Claude 建議，廠主同意 | Requirement 2 第 1 條 |
| 3. 模式在這一格是自動，驗證框、待派工 | Claude 建議，廠主同意 | Requirement 3 第 1 條 |
| 4. `fac-review-flagged` 照現在 | Claude 建議，廠主同意 | Requirement 3 第 2 條 |
| 5. 第 1 條那筆在每個地方都一樣 | Claude 建議，廠主同意 | Requirement 4 第 1 到 5 條 |
| 6. 讀不出關卡設定，照現在 | Claude 建議，廠主同意 | Requirement 3 第 3 條 |

## 驗證要拍的

任務內文的預期產出：預覽要有第 1 到 4 條的四種任務，各拍一張產線圖；第 1 條再拍首頁與任務頁。這一條是給驗證站與設計那一道的，設計會寫明預覽初始資料要補哪幾筆。

## 待釐清事項

沒有。任務內文的待釐清事項寫「沒有」。
