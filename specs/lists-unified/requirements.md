# 需求文件 — lists-unified

## 待確認

核准這一道，等於同意已完成頁與更新日誌的上半部換成同一套：搜尋、多選篩選、時段、按週換頁。已完成頁打開時是最近 24 小時，更新日誌打開時是全部、先看到最近一週。兩頁都不放標題，電腦與手機都改。

這幾件是工人定的，原話沒說過：

- 更新日誌開著時，不會自己讀新上線的。只有時段跟著時間走。
- 「全部」從那一頁最早一筆那天的 0:00 起算。
- 從規格頁回到更新日誌，時段與週會還原，跟篩選一樣。時段不寫進網址。已完成頁照舊回到預設。
- 圖上拖的一段碰到「現在」那一端，結束跟著時間走。
- 已完成頁自己更新時，停在正在看的那一週。
- 展示版的「現在」是快照的時間。
- 手機清單每一行的排法不在這一筆改，留給 #3463。
- 手機篩選鈕上寫不下的名稱會截斷。

任務內文標明是 Claude 補的，也寫進來了：拖了之後可以按「回到自訂的時段」。

## 專案描述

改 `specs/done-page/` 的已完成頁，與 `specs/update-log-redesign/` 的更新日誌。

兩頁的搜尋、篩選、時段、換頁各做各的。廠主要它們統一。時段也要改：「今天」過了午夜幾乎是空的，所以改成從現在往回推，今天與昨天收進自訂。

## 範圍界定

**本次範圍包含：**
- 兩頁的搜尋、篩選、時段、換頁照 `docs/design/lists-unified/` 的「篩選與換頁」那一節
- 時段的規則照 `docs/design/done-time-range/`
- 兩份稿的效力都是必須遵循
- 電腦版與手機版
- 拿掉兩頁看得到的標題與問號，`CONTEXT.md` 的「已完成」區塊說明一起拿掉
- 拿掉「再列 100 筆」與更新日誌選週的下拉
- 「開著時時段跟著走」在已完成頁要等 #3442 做完

**本次範圍不包含（相鄰但不擁有）：**
- 點標題與連結開抽屜：那是 #3463
- 手機清單每一行的排法、可點的高度，與沒有規格的那幾則補「看任務」：稿裡屬於開抽屜那一節，那是 #3463
- PR 的連結：照舊開 GitHub 的新分頁
- 更新日誌的內頁與規格頁：稿只改清單那一頁
- 更新日誌畫圖：稿寫明更新日誌沒有圖
- 更新日誌定時重讀：任務內文沒有要，#3442 只管已完成頁

#3463 先做完的話，這一筆要一起檢查清單的每一列與手機的排法。

### 採用建議之事項

| 問題 | 建議 | 修改範圍 |
|---|---|---|
| 更新日誌開著時，要不要自己讀新上線的？ | 不要。照現在的做法，重新整理才讀。時段照樣跟著時間走 | Requirement 6 |
| 驗收第 15 條的手機圖裡，清單每一行的排法算哪一筆？ | 算 #3463。這一筆只照搜尋、篩選、時段、換頁 | Requirement 9 與「不包含」 |

## 畫面

**方案：** `docs/design/lists-unified/mock.html` 與 `docs/design/done-time-range/mock.html` —— 廠主定案的原稿，不另畫。條件列的排法照前一份，時段的規則照後一份。`ui/README.md` 指向它們。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 兩頁由上到下同一套 | 廠主要兩頁的篩選統一 |
| 搜尋自己一列，樣子照已完成頁 | 廠主指定 |
| 篩選是可多選的下拉，樣子照更新日誌 | 廠主指定 |
| 時段是一排按鈕加起訖，樣子照已完成頁 | 廠主指定 |
| 按鈕裡沒有今天、昨天 | 過了午夜「今天」幾乎是空的 |
| 按週換頁，沒有選週的下拉 | 廠主指定 |
| 清單上下各一組換頁 | 一週可能有三百多筆 |
| 兩頁不放標題 | 廠主指定 |
| 手機時段鈕 4 顆一列 | 八顆一列放不下 |

**故意不照參考做的地方：** 沒有違反 `SPEC.md` 的地方。稿裡點標題、「屬於」、抽屜那些屬於 #3463，這一筆不做。

**跟設計規範不一樣的地方：** 手機篩選鈕上的名稱截斷時不加提示框，打開下拉看得到全部。其他照設計規範：換頁的數字用等寬數字，顏色用主題色階。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 兩頁搜尋、篩選、時段外觀一樣 | 廠主：「另外已完成跟更新日誌的篩選我想要統一」 | 兩頁，電腦、手機 | R1-1 到 R1-4 |
| 2 | 篩選可以多選 | 廠主：「再來是類型等等的篩選 可多選>用更新日誌的UI版本」 | 兩頁，電腦、手機 | R2-8 到 R2-10 |
| 3 | 不同下拉之間要都符合 | 廠主看過設計稿定案 | 兩頁，電腦、手機 | R2-11 |
| 4 | 已完成打開是 24 小時，更新日誌打開是全部 | 廠主看過設計稿定案 | 兩頁，電腦、手機 | R3-3、R3-4 |
| 5 | 八個時段都從現在往回推 | 廠主：「感覺24小時 48小時才是比較常用到的?」；廠主看過設計稿定案 | 兩頁，電腦、手機 | R3-5 到 R3-8 |
| 6 | 可以自訂起訖 | 廠主：「也可以自訂想要的日期時間?」 | 兩頁，電腦、手機 | R4-1 到 R4-17 |
| 7 | 圖上拖的一段就是起訖 | 廠主看過設計稿定案 | 已完成頁，電腦、手機 | R5-1 到 R5-3 |
| 8 | 拖了之後可以回到自訂的時段 | Claude 補的，寫在時段稿的 README | 已完成頁，電腦、手機 | R5-4 到 R5-6 |
| 9 | 結束是現在的跟著走，固定的不動 | 廠主看過設計稿定案 | 兩頁，電腦、手機 | R6-1 到 R6-4、R6-7 |
| 10 | 按週換頁，一週全部列出 | 廠主：「更多資料>用一週一週換頁」；「好」 | 兩頁，電腦、手機 | R7-1 到 R7-6、R7-17 |
| 11 | 整週沒有的跳過，沒有選週的下拉 | 廠主：「整週沒任務要排除 但不需要讓我選哪週的下拉選單」 | 兩頁，電腦、手機 | R7-7、R7-8 |
| 12 | 換頁時圖與數字不變 | 廠主看過設計稿定案 | 已完成頁，電腦、手機 | R7-13 |
| 13 | 不放標題與問號 | 廠主：「已完成頁的標題"已完成 ?">包含問號都拿掉」；更新日誌是廠主看過設計稿定案 | 兩頁，電腦、手機 | R1-7 到 R1-9 |
| 14 | 手機照手機稿，不左右捲 | 工廠規則（手機預設一起改） | 兩頁，手機 | R9-1 到 R9-9 |

**要廠主回答：** 無

## Requirement 1: 兩頁同一套版面

**User Story:** 身為廠主，我希望兩頁的條件長得一樣，以便換頁不用重新找。

#### Acceptance Criteria

1. The 已完成頁 shall 由上到下依序放搜尋、篩選、時段、圖、清單。（原稿：lists-unified/done.png）
2. The 更新日誌 shall 由上到下依序放搜尋、篩選、時段、清單。（原稿：lists-unified/log.png）
3. The 兩頁的搜尋、篩選、時段與換頁 shall 用同一份元件。（原稿：lists-unified/README.md）
4. The 搜尋框 shall 自己占一整列。（原稿：lists-unified/done.png、log.png）
5. The 已完成頁的搜尋框 shall 寫「搜尋標題、編號（含子任務）」。（原稿：lists-unified/mock.html）
6. The 更新日誌的搜尋框 shall 寫「搜尋標題、說明、編號」。（原稿：lists-unified/mock.html）
7. The 已完成頁 shall 沒有看得到的「已完成」標題與問號說明。（原稿：lists-unified/done.png）
8. The 更新日誌 shall 沒有看得到的頁面標題。（原稿：lists-unified/log.png）
9. The 兩頁 shall 各留一個只給報讀軟體的標題，寫「已完成」與「更新日誌」。（原稿：lists-unified/README.md）
10. The 兩頁的搜尋、篩選、時段與換頁 shall 在深色模式下看得清楚。（原稿：lists-unified/log-filter.png）

## Requirement 2: 搜尋與多選篩選

**User Story:** 身為廠主，我希望一次勾好幾個條件，以便兩種一起看。

#### Acceptance Criteria

1. The 已完成頁 shall 依序放「類型」「等級」「結果」三個下拉。（原稿：lists-unified/done.png）
2. The 更新日誌 shall 依序放「類型」「證據」兩個下拉。（原稿：lists-unified/log.png）
3. The 已完成頁的「類型」 shall 提供功能、修錯、文案、雜務。（原稿：lists-unified/mock.html）
4. The 「等級」 shall 提供重大、重要、留意、一般。（原稿：lists-unified/mock.html）
5. The 「結果」 shall 提供退回過、不做。（原稿：lists-unified/README.md）
6. The 更新日誌的「類型」 shall 提供新增、改進、修正。（原稿：lists-unified/README.md）
7. The 「證據」 shall 提供有截圖、有錄影、沒有證據。（原稿：lists-unified/README.md）
8. The 每一個下拉 shall 可以勾一個以上的選項。（原稿：lists-unified/done-filter.png）
9. When 廠主勾了選項, the 那一個下拉的按鈕 shall 寫出勾的名稱，用「、」分開。（原稿：lists-unified/done-filter.png）
10. If 同一個下拉勾了兩個以上, then the 兩頁 shall 列出符合其中任一個的。（原稿：lists-unified/README.md）
11. If 兩個以上的下拉有勾, then the 兩頁 shall 只列每一個下拉都符合的。（原稿：lists-unified/README.md）
12. The 下拉的每一個選項 shall 在右邊寫那一頁全部資料裡有幾筆，不隨時段與條件變。（原稿：lists-unified/mock.html）
13. The 已完成頁的選項數量 shall 照目前看的主任務或子任務算。（原稿：lists-unified/mock.html）
14. The 每一個下拉 shall 在最下面放「清除」，只清那一個下拉。（原稿：lists-unified/done-filter.png）
15. When 廠主按下拉以外的地方, the 下拉 shall 關掉。（原稿：lists-unified/mock.html）
16. If 有搜尋字或任何勾選, then the 篩選列 shall 出現「清除全部」。（原稿：lists-unified/README.md）
17. When 廠主按「清除全部」, the 兩頁 shall 清掉全部勾選與搜尋字。（原稿：lists-unified/README.md）
18. When 廠主按「清除全部」, the 兩頁 shall 保留目前的時段。（原稿：lists-unified/mock.html）
19. When 廠主改搜尋或勾選, the 已完成頁 shall 把兩個數字、圖、清單一起換。
20. When 廠主改搜尋或勾選, the 更新日誌 shall 把清單換成符合的則。
21. If 更新日誌是展示版, then the 篩選列 shall 不放「證據」。

## Requirement 3: 時段

**User Story:** 身為廠主，我希望時段從現在往回推，以便剛過午夜也看得到剛做完的。

#### Acceptance Criteria

1. The 時段列 shall 依序是 1 小時、3 小時、8 小時、24 小時、48 小時、7 天、30 天、全部八顆按鈕。（原稿：done-time-range/desktop.png）
2. The 時段列 shall 在八顆按鈕旁放一顆寫實際起訖的起訖鈕。（原稿：done-time-range/desktop.png）
3. When 廠主打開已完成頁, the 時段 shall 是「24 小時」。（原稿：done-time-range/README.md）
4. When 廠主打開更新日誌, the 時段 shall 是「全部」。（原稿：lists-unified/README.md）
5. The 小時與天的按鈕 shall 從現在往回推滿那麼久，「7 天」是 168 小時，「30 天」是 720 小時。（原稿：done-time-range/README.md）
6. The 「全部」 shall 從那一頁最早一筆那天的 0:00 算到現在。
7. When 廠主按一顆時段按鈕, the 兩頁 shall 把起訖與清單一起換。（原稿：done-time-range/README.md）
8. When 廠主按一顆時段按鈕, the 已完成頁 shall 把兩個數字與圖一起換。（原稿：done-time-range/mock.html）
9. The 更新日誌 shall 只列上線時間落在目前時段的則。（原稿：lists-unified/mock.html）
10. The 起訖鈕 shall 照「12/29 21:47 → 現在」的樣子寫。（原稿：done-time-range/desktop.png）
11. If 固定的一段起訖在同一天, then the 起訖鈕 shall 只寫一次日期，例如「12/30 8:00 → 15:00」。（原稿：done-time-range/desktop-drag.png）
12. The 已完成頁 shall 在圖的上方寫時段加「完成」，例如「最近 24 小時完成」。（原稿：done-time-range/desktop.png）
13. If 時段是自訂或拖出來的, then the 圖的上方 shall 寫起訖加「完成」。（原稿：done-time-range/desktop-drag.png）
14. If 那一頁一筆資料都沒有, then the 「全部」 shall 從今天 0:00 起算。

## Requirement 4: 自訂起訖

**User Story:** 身為廠主，我希望自己填日期時間，以便看任意一段。

#### Acceptance Criteria

1. When 廠主按起訖鈕, the 兩頁 shall 打開自訂，裡面有開始、結束、「到現在」、「今天」、「昨天」、取消、套用。（原稿：done-time-range/desktop-custom.png）
2. When 自訂打開, the 開始與結束 shall 填目前正在看的那一段，包含圖上拖出來的。（原稿：done-time-range/README.md）
3. If 目前這一段的結束是現在, then the 「到現在」 shall 是打勾的。（原稿：done-time-range/desktop-custom.png）
4. If 「到現在」打勾, then the 結束欄 shall 不能改。（原稿：done-time-range/mock.html）
5. When 廠主按快速填入的「今天」, the 自訂 shall 填今天 0:00 到現在。（原稿：done-time-range/README.md）
6. When 廠主按快速填入的「昨天」, the 自訂 shall 填昨天 0:00 到今天 0:00。（原稿：done-time-range/desktop-yesterday.png）
7. When 廠主改欄位或按快速填入, the 清單 shall 維持原本的時段。（原稿：done-time-range/README.md）
8. When 廠主按「套用」, the 兩頁 shall 換成填的那一段。（原稿：done-time-range/README.md）
9. When 廠主按「取消」, the 兩頁 shall 關掉自訂並維持原本的時段。（原稿：done-time-range/README.md）
10. When 廠主在自訂裡按 Esc, the 兩頁 shall 照「取消」處理。（原稿：done-time-range/README.md）
11. If 日期時間沒填完, then the 「套用」 shall 不能按，左邊寫「日期時間沒填完」。（原稿：done-time-range/mock.html）
12. If 開始不早於結束, then the 「套用」 shall 不能按，左邊寫「開始要早於結束」。（原稿：done-time-range/mock.html）
13. If 結束晚於現在, then the 「套用」 shall 不能按，左邊寫「結束不能晚於現在」。（原稿：done-time-range/mock.html）
14. If 目前是自訂或拖出來的一段, then the 八顆按鈕 shall 全部不亮。（原稿：done-time-range/README.md）
15. If 目前是自訂或拖出來的一段, then the 起訖鈕 shall 是亮的。（原稿：done-time-range/desktop-drag.png）
16. When 廠主按任何一顆時段按鈕, the 兩頁 shall 清掉自訂與拖出來的一段。（原稿：done-time-range/README.md）
17. The 開始與結束欄 shall 用瀏覽器內建的日期時間輸入。（原稿：done-time-range/README.md）

## Requirement 5: 圖上拖的一段

**User Story:** 身為廠主，我希望拖出來的一段跟起訖是同一件事，以便接著微調。

#### Acceptance Criteria

1. When 廠主在圖上拖一段或點一根長條, the 起訖鈕 shall 寫那一段。（原稿：done-time-range/desktop-drag.png）
2. When 廠主拖了一段再打開自訂, the 自訂 shall 填那一段。（原稿：done-time-range/README.md）
3. When 廠主拖了一段, the 圖的右上角 shall 出現「回到…」鈕。（原稿：done-time-range/desktop-drag.png）
4. If 拖之前是一顆時段按鈕, then the 「回到…」鈕 shall 寫那一顆，例如「回到最近 24 小時」。（原稿：done-time-range/README.md）
5. If 拖之前是自訂的一段, then the 「回到…」鈕 shall 寫「回到自訂的時段」。（原稿：done-time-range/README.md）
6. When 廠主按「回到…」鈕, the 已完成頁 shall 回到拖之前的那一種。（原稿：done-time-range/README.md）

## Requirement 6: 現在跟著時間走

**User Story:** 身為廠主，我希望開著的頁不停在打開那一刻，以便「最近 1 小時」真的是最近 1 小時。

「開著時」在已完成頁靠 #3442。更新日誌只移動時段，不重讀資料。

#### Acceptance Criteria

1. If 時段是小時或天的按鈕, then the 兩頁 shall 在開著時讓起訖兩端一起跟著時間走。（原稿：done-time-range/README.md）
2. If 自訂的一段勾了「到現在」, then the 兩頁 shall 在開著時只讓結束跟著時間走。（原稿：done-time-range/README.md）
3. If 拖出來的一段碰到「現在」那一端, then the 已完成頁 shall 在開著時只讓結束跟著時間走。（原稿：done-time-range/mock.html）
4. If 一段的結束不是現在, then the 兩頁 shall 維持起訖不動。（原稿：done-time-range/README.md）
5. When 已完成頁自己更新, the 清單 shall 停在正在看的那一週。
6. If 更新日誌是展示版, then the 時段的「現在」 shall 是快照的時間。
7. If 時段是「全部」, then the 兩頁 shall 在開著時只讓結束跟著時間走。

## Requirement 7: 按週換頁

**User Story:** 身為廠主，我希望長的時段一週一頁，以便不用一直往下載入。

#### Acceptance Criteria

1. If 目前時段超過 7 天, then the 兩頁 shall 把清單按週分頁，一週一頁，週一開始。（原稿：lists-unified/README.md）
2. If 目前時段在 7 天以內, then the 兩頁 shall 不放換頁。（原稿：lists-unified/README.md）
3. The 換頁 shall 依序寫「‹ 較新一週」、這一週的起訖與筆數、「較舊一週 ›」。（原稿：lists-unified/log.png、done-weeks.png）
4. The 換頁的筆數 shall 在主任務清單寫「筆」，子任務清單寫「筆子任務」，更新日誌寫「則」。（原稿：lists-unified/mock.html）
5. The 清單 shall 把這一週符合的全部列出，沒有「再列 100 筆」。（原稿：lists-unified/README.md）
6. The 兩頁 shall 在清單上面與下面各放一組內容一樣的換頁。（原稿：lists-unified/README.md）
7. The 換頁中間的起訖與筆數 shall 是按不了的文字。（原稿：lists-unified/README.md）
8. The 換頁 shall 跳過套用搜尋、篩選、時段之後整週沒有的週。（原稿：lists-unified/README.md）
9. If 只剩一週, then the 兩頁 shall 不放換頁。（原稿：lists-unified/README.md）
10. The 換頁寫的起訖 shall 不超出目前時段。（原稿：lists-unified/README.md）
11. When 廠主改搜尋、篩選或時段, the 兩頁 shall 回到最新的一週。（原稿：lists-unified/README.md）
12. When 廠主切換主任務與子任務, the 已完成頁 shall 回到最新的一週。（原稿：lists-unified/mock.html）
13. When 廠主換頁, the 已完成頁的圖與兩個數字 shall 照整個時段算，維持不變。（原稿：lists-unified/README.md）
14. If 目前是最新的一週, then the 「‹ 較新一週」 shall 不能按。（原稿：lists-unified/log.png）
15. If 目前是最舊的一週, then the 「較舊一週 ›」 shall 不能按。（原稿：lists-unified/mock.html）
16. When 廠主按下面那一組換頁, the 兩頁 shall 捲回清單的開頭。（原稿：lists-unified/README.md）
17. If 目前時段在 7 天以內, then the 清單 shall 把符合的全部列出。（原稿：lists-unified/README.md）
18. If 廠主不是從規格頁回到更新日誌, then the 更新日誌 shall 打開在最新的一週。（原稿：lists-unified/log.png）

## Requirement 8: 更新日誌其他的行為

**User Story:** 身為廠主，我希望換了條件列之後原本會的還在，以便照舊讀更新日誌。

#### Acceptance Criteria

1. If 目前時段沒有符合的則, then the 更新日誌 shall 寫「這段時間沒有符合的更新」。（原稿：lists-unified/mock.html）
2. If 目前時段沒有符合的則而全部時間有, then the 更新日誌 shall 多放一顆「全部時間有 N 則，看全部」。（原稿：lists-unified/mock.html）
3. When 廠主按「看全部」, the 更新日誌 shall 把時段換成「全部」。（原稿：lists-unified/mock.html）
4. If 更新日誌一則都沒有, then the 更新日誌 shall 照舊寫「還沒有更新」。
5. The 更新日誌 shall 照舊依天分組，把小事收在「還有 N 則」。（原稿：lists-unified/README.md）
6. If 有搜尋字或任何勾選, then the 更新日誌 shall 把「還有 N 則」全部攤開。（原稿：lists-unified/README.md）
7. When 廠主從規格頁回到更新日誌, the 更新日誌 shall 還原離開時的時段與那一週。

## Requirement 9: 手機版

**User Story:** 身為廠主，我希望手機上一樣好按，以便離開電腦也能篩。

#### Acceptance Criteria

1. If 視窗寬度在 700 以下, then the 篩選下拉 shall 排成占滿寬度的一列。（原稿：lists-unified/phone-done-top.png）
2. If 視窗寬度在 700 以下, then the 八顆時段按鈕 shall 4 顆一列共兩列。（原稿：lists-unified/phone-done-top.png）
3. If 視窗寬度在 700 以下, then the 起訖鈕 shall 自己占滿一列。（原稿：lists-unified/phone-done-top.png、phone-log.png）
4. If 視窗寬度在 700 以下, then the 自訂 shall 接在起訖鈕下面，不蓋住其他內容。（原稿：done-time-range/mobile-custom.png）
5. If 視窗寬度在 700 以下, then the 下拉選單 shall 占滿寬度，每一個選項至少 44px 高。（原稿：lists-unified/phone-filter.png）
6. If 視窗寬度在 700 以下, then the 搜尋框與這一套的按鈕 shall 至少 44px 高。（原稿：lists-unified/mock.html）
7. If 視窗寬度在 700 以下, then the 換頁 shall 把兩顆按鈕與中間的字放在同一列。（原稿：lists-unified/phone-weeks.png）
8. If 視窗寬度在 700 以下而按鈕寫不下勾的名稱, then the 篩選按鈕 shall 把名稱截斷加刪節號。（原稿：lists-unified/mock.html）
9. The 兩頁 shall 在手機寬 390 沒有左右捲動。（原稿：lists-unified/phone-done-top.png、phone-log.png）
