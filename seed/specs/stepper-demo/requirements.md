## Overview

合成資料：第 2 版需求。退回之後只留看得到的那一塊。

### Requirement 1: 看得到進度

**User Story:** 身為廠主，我希望一打開就看到每一筆任務在哪一站，以便不用一筆一筆點進去找。

#### Acceptance Criteria

1. The 畫面 shall 顯示每一筆任務現在在哪一站。
2. When 廠主打開首頁, the 畫面 shall 把停在關卡的任務排在最前面。
3. When 一筆任務換了站，the 畫面 shall 在下一次重讀時把它移到新的那一框。（原稿：`light.png`）
4. If 任務停在關卡, then the 畫面 shall 在卡片上寫停在哪一道。
5. If 任務沒有狀態標籤，the 畫面 shall 把它放在分辨那一框。
6. While 工人正在跑, the 畫面 shall 顯示這一站已經跑了多久。
7. Where 任務有子任務，the 畫面 shall 在主任務的卡片上寫做完幾筆。
8. In 手機版, the 畫面 shall 一次只列一站的任務。
9. When 廠主打開一筆任務, the 畫面 shall 列出它走過的站。
    - 每一站寫開始時間。
    - 每一站寫花了多久。

### Requirement 2: 看得出哪裡卡住

**User Story:** 廠主想一眼看出哪一筆卡住了。

#### Acceptance Criteria

1. When 派工停手 while 任務還開著, the 畫面 shall 寫出停手的理由。
2. If 讀不到 GitHub，then the 畫面 shall 不清掉上一次讀到的內容。
3. When 一站跑得比平常久, the 畫面 shall 在卡片上加一個提醒。（原稿：`stepper-demo-progress-overview-desktop-light-1440x900.png`、`stepper-demo-progress-overview-mobile-dark-360x780.png`）
4. 卡住的任務要在重新整理之後停在同一個位置。
5. The 畫面 shall not 顯示任何憑證。
6. When 分支名稱是 stepper_demo_progress_indicator_with_an_extremely_long_branch_name_that_never_wraps_anywhere, the 畫面 shall 把名稱完整寫出來。
