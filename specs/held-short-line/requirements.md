# 需求文件 — held-short-line

## 專案描述

派工停下來的任務，第三行現在整句搬派工寫的理由，有的很長（廠主：「上次看到一個很長的」）。這一筆把它改成短句，依派工寫的細分代號 `cause` 對字，不比對派工寫的句子。完整的理由留在滑鼠提示。

待決定清單、決定頁、手機用的是同一句，一起變。

這一筆改的是 `specs/waiting-reason-line/` 做出來的第三行。那一份規格一個字不動。腳手架 #278（派工寫出 `cause`）已經做好，這座工廠已升級（f8620f7），#278 關了。

字都是廠主定的：「重大」「兩次新版畫面不同」「退回過但沒修好」三列是廠主原話，其他是對話裡提的、廠主點頭的（廠主：「好 用你建議的」「好 照你建議」「必須拿掉好了」「親自看差異的親自拿掉好了」）。

## 範圍界定

**本次範圍包含：**
- 標 `fac-evidence`、派工代號 `held` 的任務，第三行依 `cause` 寫短句
- 派工自動重跑驗證中（`fac-evidence`、代號 `verify-rerun`）寫「重跑驗證中」，算自動
- 規格有一道要廠主逐條答（`fac-needs-spec`、代號 `held`、`cause` 是 `spec-hold`）寫「規格有問題要你回答」，算親自決定
- 任務的 `waiting_note` 多帶 `cause`
- 完整的理由放在第三行的滑鼠提示
- 第三行出現的每個地方：產線圖卡片、待決定清單、決定頁、手機

**本次範圍不包含（相鄰但不擁有）：**
- 其他固定短句（工人失敗，看留言；PR 不見了；工人忙線；CI 進行中；GitHub 檢查衝突中；準備上線）：廠主說不動
- 派工寫 `cause` 的方式與值：那是共用零件的事，#278 已做完
- 控制台自己從理由的字推論是哪一種：照代號對字，推論會跟派工不一致
- 把「看差異」做成連結或按鈕：廠主只定了字，沒有要新的操作

## 畫面

沒有新畫面，也沒有版面改動。只換第三行的字，位置、單行截斷、字級照 `specs/waiting-reason-line/` 已定的。沒有畫面方案。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 字照下面兩張表，依 `cause` 對 | 廠主：「好 用你建議的」「好 照你建議」 | 產線圖卡片、待決定清單、決定頁、手機 | Requirement 1 第 1 至 3 條 |
| 2 | 完整理由在滑鼠提示 | 廠主：「完整的理由留在滑鼠提示」（任務內文） | 同上 | Requirement 2 第 1 條 |
| 3 | 四處同一句 | 任務內文：「待決定清單、決定頁、手機用的是同一句，一起變」 | 同上 | Requirement 1 第 6 條 |

**要廠主回答：** 無

## Requirement 1: 派工停下來的第三行是短句

**User Story:** 身為廠主，我希望派工停下來的任務第三行是一句短話，以便一眼知道要做什麼，不用讀派工寫的整句理由。

#### Acceptance Criteria

1. When 一筆任務標 `fac-evidence`、派工代號是 `held`，the 控制台 shall 依 `cause` 在第三行寫下表的字，並算成親自決定：

   | `cause` | 第三行 |
   |---|---|
   | `major` | 重大，親自決定 |
   | `mismatch`、`mismatch-no-diff` | 兩次新版畫面不同，看差異 |
   | `queue-kicked`、`merge-failed` | 合併沒成功，看留言 |
   | `ci-red`、`conflict` | 退回過但沒修好，看留言 |
   | `risk-stale`、`evidence-stale`、`risk-no-level` | 說明或證據不能用，要重跑 |
   | `ci-not-green`、`other` | 派工停下來了，看留言 |

2. If 代號是 `held` 而 `cause` 沒有，或不在上表，then the 控制台 shall 寫「派工停下來了，看留言」，並算成親自決定。
3. When 一筆任務標 `fac-needs-spec`、派工代號是 `held`、`cause` 是 `spec-hold`，the 控制台 shall 在第三行寫「規格有問題要你回答」，並算成親自決定。
4. When 一筆任務標 `fac-evidence`、派工代號是 `verify-rerun`，the 控制台 shall 在第三行寫「重跑驗證中」，並算成自動。
5. The 控制台 shall 依 `cause` 對字，不比對派工寫的理由句子。
6. The 控制台 shall 在產線圖卡片、待決定清單、決定頁、手機這四處，用同一句字寫第三行。
7. The 控制台 shall 讓親自決定的筆數、清單分段、分頁標題的數字、通知，使用同一個判斷。
8. If 任務現在的狀態標籤與檔案裡那一筆的標籤不同，then the 控制台 shall 把這一筆理由當作舊的，不用（沿用 `waiting-reason-line`）。

## Requirement 2: 完整的理由留在滑鼠提示

**User Story:** 身為廠主，我希望需要細節時還讀得到派工寫的完整理由，以便短句看不懂時有地方查。

#### Acceptance Criteria

1. When 第三行是上面任何一句短句，the 控制台 shall 在滑鼠提示寫派工寫的完整理由。
2. If 派工沒有寫理由，then the 控制台 shall 不加滑鼠提示。
3. The 控制台 shall 把理由當資料顯示，不執行其中的任何文字。
4. The 第三行 shall 單行顯示，過長時截斷（沿用 `waiting-reason-line`）。

## Requirement 3: 資料帶得到 `cause`

**User Story:** 身為廠主，我希望控制台對字用的是派工給的代號，以便派工改句子時第三行不會跟著壞。

#### Acceptance Criteria

1. When 任務的派工等待紀錄有 `cause` 且是字串，the 控制台 shall 把它放進任務的等待理由。
2. If 紀錄的 `cause` 不是字串或沒有，then the 控制台 shall 把等待理由的 `cause` 當作沒有。
3. If `.factory/dispatch-waiting.json` 不存在、讀不出來，或沒有這一筆，then the 控制台 shall 照舊，不寫第三行（沿用 `waiting-reason-line`）。
