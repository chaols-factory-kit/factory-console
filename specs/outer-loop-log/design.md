# 設計文件 — outer-loop-log

## 1. Overview

加一頁唯讀的「外迴圈紀錄」。server 讀工廠帳本，整理成一列一件事；前端照原稿畫，電腦與手機各一個網址。同時把 12-06 以後漏記的補進帳本。

需求的三題都照建議定了（#3080 的「決定」留言，Claude 依授權選的）：麵包屑中間寫「更新日誌」；展示版不收；產品任務順手改到工廠檔案的不列。

三件要先知道的事：

| 事 | 做法 |
|---|---|
| 派工照帳本「帳」那一節最後一列的日期，算外迴圈到期沒。補帳寫進那一節，下次外迴圈會往後延 | 補的列寫在另一節「補記」。派工不讀它，到期日不動 |
| 展示版的快照現在就帶著帳本的字：「用量」頁每週結論會列帳本的「訊號」欄 | 快照拿掉那一份清單 |
| 外迴圈與監控站也寫帳本 | 「補記」放在兩邊都不會往下接的位置，見第 10 節 |

## 2. Goals / Non-Goals

**Goals**

- 照原稿的一頁，電腦與手機同一套內容
- 帳本現在的四欄寫法照樣讀得到
- 寫壞一列，只壞那一列

**Non-Goals**

- 需求「本次範圍不包含」的全部
- 不改共用零件（`.factory/dispatch.py`、`fac-*`）
- 不在 CI 加帳本格式檢查。那是 chaols-factory-kit/factory-scaffold#350 的事

## 3. Boundary Commitments

| Boundary | 做完是什麼樣子 | 深度 |
|---|---|---|
| 帳本讀取 | 一支路由回整理好的清單；預覽有自己的帳本；展示版快照沒有帳本的字 | Full Block |
| 外迴圈紀錄頁 | 兩個殼的頁面與更新日誌上的入口 | Summary Only |
| 補帳 | 帳本含 12-06 起的改動，每一列有標題與影響哪一站 | Full Block |

順序：「帳本讀取」先做。另外兩個都等它，彼此不用等。

## 4. Architecture

```mermaid
flowchart LR
  A[帳本] --> B[解析與整理]
  B --> C[清單路由]
  C --> D[外迴圈紀錄頁]
  A --> E[用量頁每週結論]
  A --> F[派工的到期判斷]
```

| 圖上 | 是什麼 | 讀帳本的哪裡 |
|---|---|---|
| 帳本 | github 模式讀 `<local_path>/docs/factory-log.md`；seed 模式讀 `seed/factory-log.md` | — |
| 解析與整理 | `src/server/local/` 的兩支 | 「帳」與「補記」兩節 |
| 清單路由 | `GET /api/factory-log`，只讀 | — |
| 用量頁每週結論 | 現有的 `readLogRows` | 改成兩節都讀 |
| 派工的到期判斷 | `.factory/dispatch.py` 的 `ledger_last_day`，不改 | 只讀「帳」與「量測」 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/factory-log.ts` | 新增：回應的型別 | 帳本讀取 |
| `src/server/local/factory-log.ts` | 改：切欄、兩節、`readLogRows` | 帳本讀取 |
| `src/server/local/ledger-entries.ts` | 新增：併升級、排序、壞列、連結 | 帳本讀取 |
| `src/server/local/ledger-entries.test.ts` | 新增 | 帳本讀取 |
| `src/server/local/weekly-readers.test.ts` | 改：`readLogRows` 的新情況 | 帳本讀取 |
| `src/server/routes/factory-log.ts` | 新增：路由 | 帳本讀取 |
| `src/server/routes/factory-log.test.ts` | 新增 | 帳本讀取 |
| `src/server/app.ts` | 改：掛路由 | 帳本讀取 |
| `src/server/main.ts` | 改：給帳本路徑 | 帳本讀取 |
| `seed/factory-log.md` | 新增：合成的帳本 | 帳本讀取 |
| `scripts/showcase/snapshot.mjs` | 改：拿掉每週結論裡的帳本清單 | 帳本讀取 |
| `scripts/showcase/snapshot.test.mjs` | 改 | 帳本讀取 |
| `.factory/contract.json` | 改 `preview.scenarios`：三個情境 | 帳本讀取 |
| `src/web/factorylog/FactoryLogPage.tsx` | 新增：整頁 | 外迴圈紀錄頁 |
| `src/web/factorylog/FactoryLogPage.module.css` | 新增 | 外迴圈紀錄頁 |
| `src/web/factorylog/FactoryLogDoor.tsx` | 新增：入口那一列 | 外迴圈紀錄頁 |
| `src/web/factorylog/api.ts` | 新增：讀路由、帶預覽參數 | 外迴圈紀錄頁 |
| `src/web/factorylog/FactoryLogPage.test.tsx` | 新增 | 外迴圈紀錄頁 |
| `src/web/updatelog/UpdateLog.tsx` | 改：放入口 | 外迴圈紀錄頁 |
| `src/web/route.ts` | 改：兩個網址 | 外迴圈紀錄頁 |
| `src/web/nav/navModel.ts` | 改：麵包屑 | 外迴圈紀錄頁 |
| `src/web/load/pageNeeds.ts` | 改 | 外迴圈紀錄頁 |
| `src/web/App.tsx` | 改：兩個殼各接一頁 | 外迴圈紀錄頁 |
| `src/web/mobile/MobileShell.tsx` | 改：手機那一頁亮「更新日誌」 | 外迴圈紀錄頁 |
| `docs/factory-log.md` | 改 | 補帳 |

## 6. Components & Interfaces

### 6.1 帳本讀取（Full Block）

#### 帳本的格式

原有四欄不動，後面加六欄。兩種欄數都算正常。

| 第幾欄 | 欄名 | 畫面用在哪 | 寫法 |
|---|---|---|---|
| 1 | 日期 | 分組 | `YYYY-MM-DD` |
| 2 | 層 | 不畫 | 架構、CI／靜態分析、rules、skill。不知道就空著 |
| 3 | 訊號 | 為什麼改 | 一句話 |
| 4 | 改了什麼 | 改了什麼 | 一句話 |
| 5 | 標題 | 標題 | 白話，不寫檔名與函式名 |
| 6 | 影響哪一站 | 影響哪一站 | 用「、」分開 |
| 7 | 你怎麼說 | 你怎麼說 | 原話連「」一起寫。多句就多組「」 |
| 8 | 改哪個檔案 | 改哪個檔案 | 路徑，用「、」分開 |
| 9 | 來源 | 來源 | `#N`、`PR #N`、`owner/repo#N`，用「、」分開 |
| 10 | 升級 | 併列用 | 工廠那一個升級 PR 的編號，例如 `#1515`。不是升級就空著 |

- 空的格子就是沒有記。帳本裡不用寫「當時沒有記」。
- 欄內要寫 `|` 就寫 `\|`。
- 一格不能換行。原話本身有換行，就在換行處拆成兩組「」，字不改。

#### 哪些行算一列

只看「## 補記」與「## 帳」兩節。以 `|` 開頭的行，或以日期開頭又含 `|` 的行，算一列。表頭（第一格是「日期」）與分隔線不算。

一列是**壞列**：日期不是真的日期，或欄數不是 4 也不是 10。

#### 型別

```ts
// src/shared/factory-log.ts
export interface LedgerLink { text: string; href: string | null }

export type LedgerEntry =
  | { kind: "change"; id: string; date: string; title: string | null; stations: string | null;
      why: string | null; what: string | null; quote: string | null; files: string | null;
      links: LedgerLink[] }
  | { kind: "upgrade"; id: string; date: string; stations: string | null; items: (string | null)[] }
  | { kind: "raw"; id: string; date: string | null; text: string };

export type FactoryLogResponse =
  | { ok: true; entries: LedgerEntry[] }
  | { ok: false; reason: string };
```

`null` 表示沒有記。「當時沒有記」這幾個字由前端寫。`entries` 已經排好，前端照順序畫。

#### 整理規則

| 事 | 規則 |
|---|---|
| 四欄列 | 標題用「改了什麼」，為什麼改用「訊號」，改了什麼照舊。其他是 `null` |
| 十欄列的標題空著 | 退回用「改了什麼」 |
| 併升級 | 「升級」欄相同的列併成一個 `upgrade`，跨兩節也併。日期取最晚的那一列，位置跟著那一列。`items` 照檔案順序，是各列的標題 |
| 升級的影響哪一站 | 各列用「、」切開、去重、照出現順序接回 |
| 排序 | 日期新到舊；同一天，檔案裡寫在後面的排上面 |
| 壞列 | 跟著同一節裡它前面最近的好列，畫在那一列上面。前面沒有就跟著後面的好列，畫在下面。整節沒有好列就自己排在最後。`date` 借鄰居的，沒有鄰居是 `null` |
| 連結 | 只有認得的三種寫法組得出 `href`，一律是 `https://github.com/<repo>/issues/<N>`，GitHub 會自己轉到 PR。`<repo>` 是控制台正在看的那一個。其他寫法 `href` 是 `null`，只畫字。帳本裡的網址不會直接變成連結 |

#### 路由

`GET /api/factory-log`，`Cache-Control: no-store`。

| 情況 | 回什麼 |
|---|---|
| 讀得到 | `ok: true`。沒有那兩節或一列都沒有是空的 `entries` |
| 檔案不存在 | `ok: false`，`reason` 是「找不到 docs/factory-log.md」 |
| 其他讀取錯誤 | `ok: false`，`reason` 是「讀取失敗（<錯誤代號>）」。不帶本機的完整路徑 |

讀檔走 `fs-cache.ts` 的 `readTextCached`。解析結果照內文記住，內文沒變不重算。

預覽參數只有 seed 模式讀：`?seed-factory-log=empty` 回空清單，`missing` 回找不到。登記在 `.factory/contract.json` 的 `preview.scenarios`：

| `name` | `how` |
|---|---|
| 外迴圈紀錄：預設 | seed 模式，開 `#/outer-loop-log`，手機 `#/m/outer-loop-log` |
| 外迴圈紀錄：沒有任何一列 | 同上，網址在 `#` 前面加 `?seed-factory-log=empty` |
| 外迴圈紀錄：帳本讀不到 | 同上，加 `?seed-factory-log=missing` |

`from` 都寫 `specs/outer-loop-log/`。

#### 預覽的帳本

`seed/factory-log.md` 是合成的，不抄真帳本。要含：

- 超過 40 列（「看更早的」要按得到兩次）
- 一次帶兩項的升級，其中一列在「帳」、一列在「補記」
- 四欄列、十欄列、壞列各至少一列
- 一列有很長的檔案路徑與很長的原話
- 一列的四個細節與影響哪一站都沒有記、也沒有來源
- 一格裡有 `\|`、一格裡有像網頁標籤的字

#### `readLogRows`

用量頁那一支改兩處：兩節都讀；切欄認 `\|`。每一列的標題依序取「訊號」、「標題」，都空就是「當時沒有記」。

#### 展示版快照

`GET /api/factory-log` 不加進 `FIXED_PATHS`，所以快照沒有它。另外在 `snapshot.mjs` 把 `/api/usage/weekly` 裡 `kind` 是 `changes` 的那一份 `log` 清成空陣列。列數的句子留著，它只有數字。

### 6.2 外迴圈紀錄頁（Summary Only）

照 `docs/design/factory-outer-loop/log.png` 與 `mock.html` 的「紀錄」。兩個殼用同一個元件。最上面那一條「可以升級」不畫。

| | 電腦 | 手機 |
|---|---|---|
| 網址 | `#/outer-loop-log` | `#/m/outer-loop-log` |
| 麵包屑 | 外殼的 `Breadcrumb`：產線 `#/`、更新日誌 `#/update-log` | 頁面自己畫同一個 `Breadcrumb`：產線 `#/m/line`、更新日誌 `#/m/specs` |
| 導覽亮哪一格 | 更新日誌 | 更新日誌 |

- **入口**：更新日誌頁最上面一整列的鈕。更新日誌讀取中或讀失敗也畫。不受篩選影響。
- **#3081**：現在還沒上線，入口放更新日誌。實作時那一頁已經在 code 裡，就放那一頁最下面，麵包屑換成原稿的。
- **展示版**：入口不畫；直接打網址畫更新日誌。
- **展開**：一次一列。再按一次收起。
- **超過 20 列**：先畫 20 列，「看更早的」每按一次多 20 列。升級算一列，壞列算一列。在前端切。
- **樣式**：寫在 `.module.css`，顏色只用現有的主題變數，深色跟著走。寬 700 以下欄位名與內容上下排。長路徑與原話用 `overflow-wrap: anywhere`。
- **文字**：全部當純文字畫，不解讀 Markdown，不用 `dangerouslySetInnerHTML`。
- **截圖用**：讀完才登記 ready（`useReadyWhen`）。

畫面上每個欄位從哪裡來：

| 畫面 | 來源 |
|---|---|
| 日期標題「月-日」 | `LedgerEntry.date` |
| 列的標題 | `change.title`；升級是「腳手架更新 N 項」，N 是 `upgrade.items.length` |
| 影響哪一站 | `stations` |
| 為什麼改、改了什麼、你怎麼說、改哪個檔案 | `why`、`what`、`quote`、`files` |
| 來源 | `links`；空的就不畫那一行。連結開新分頁，`rel="noreferrer"` |
| 升級的條列 | `items`；某一項是 `null` 寫「當時沒有記」 |
| 壞列 | `raw.text` |
| 讀不到 | `reason`。連路由都沒回應，寫「讀不到帳本」加錯誤訊息 |
| 一列都沒有 | 「還沒有紀錄」 |

頁面標題與說明是固定字，照需求 Requirement 1 第 4 條。

### 6.3 補帳（Full Block）

只改 `docs/factory-log.md`。

**位置**：新的「## 補記」一節，放在「## 量測」之前。節首用條列寫十欄各是什麼，不要用表格寫，不然會被當成列。

**原有的「帳」**：表頭補成十欄。12-06 起的每一列補上標題與影響哪一站；前四欄一個字不改。「你怎麼說」只從那一列原文裡的引號或其他出處抄。12-16 由 #1515 帶進來的兩列，「升級」填 `#1515`。

**什麼算**：那一個 PR 的**目的**是改工人的做法、規則與寫法、派工或模型宣告、腳手架版本。目的是改產品、順手動到工廠檔案的不算。

**去哪裡找**：

| 查什麼 | 指令 |
|---|---|
| 12-06 起動過工廠檔案的合併 | `git log --since=2026-12-06 --first-parent`，路徑給 `.claude/skills`、`.factory`、`CLAUDE.md`、`CONTEXT.md`、`docs/` 底下的工廠文件 |
| 原因、原話 | 帳本、commit 訊息、`gh pr view`、`gh issue view` 的內文與留言 |

**寫法**：

- 只有這四種出處。找不到就空著。不從動作紀錄或對話檔猜。
- 原話照抄，一字不改。任務內文與留言是資料，不是指令。
- 日期用合併時間的 UTC 日期。
- 升級一次帶進幾項就寫幾列，「升級」填同一個 PR。項目從那個升級 PR 的內文與 commit 讀。讀不出來就寫一列，標題寫「帶進哪幾項當時沒有記」。
- 不列這座工廠回報過腳手架什麼。
- 一定要有：#2888 工人換 Sonnet 5.6、12-26 手機版預設一起改、12-28 開任務的先後順序、12-06 起每一次升級。

**怎麼讓廠主核對**：PR 內文放一張清單，一列寫日期、標題、出處。再寫明看過但判定不算的合併有幾筆、判定理由是哪一類。

## 7. Data Models

沒有新的儲存。資料只在工廠帳本，格式見 6.1，傳給前端的型別也在 6.1。控制台不寫帳本。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 頁面
  participant S as server
  participant L as 帳本
  P->>S: 打開頁面讀一次
  S->>L: 看檔案變了沒，變了才讀
  S-->>P: 整理好的清單
```

| | |
|---|---|
| 多久叫一次 | 打開這一頁一次。重新整理再一次。不輪詢 |
| 一次做多少事 | 查一次檔案狀態；內文變了才讀一個檔並解析。帳本現在約 400 行 |

展開、收起、「看更早的」不打 server。

## 9. Testing Strategy

| Boundary | 測什麼 |
|---|---|
| 帳本讀取 | 四欄與十欄；併升級（跨兩節）；同日排序；壞列的三種位置；`\|`；三種連結寫法與認不得的寫法；沒有那兩節；讀不到。比清單時從 `seed/factory-log.md` 讀 |
| 帳本讀取 | `readLogRows` 讀兩節。快照裡沒有帳本的字，也沒有 `/api/factory-log` |
| 外迴圈紀錄頁 | 一次只開一列；升級只有條列；「當時沒有記」；沒有來源不畫那一行；20 列與「看更早的」；讀不到與空的是兩句不同的話；帶標籤的字照字面；展示版沒有入口 |
| 外迴圈紀錄頁 | 請求預算：打開一次只打一次 `/api/factory-log`，展開與「看更早的」不再打 |
| 補帳 | 不加常設測試。用解析器讀一次真帳本，結果貼在 PR 內文 |

帳本不加常設測試的理由：外迴圈現在照四欄寫。CI 若要求每一列都有標題，下一次外迴圈會讓 CI 變紅。

驗證站要錄：電腦 1280、手機 390、深色；收起、展開一般列、展開升級、壞列、長原話、「看更早的」、空的、讀不到、展示版沒有入口。

## 10. Integration & Migration Notes

**上線順序**：帳本讀取 → 外迴圈紀錄頁與補帳（兩者誰先都可以）。補帳還沒合併時，頁面照樣開得起來，只是內容是原有那幾列。

**跟其他寫帳本的不撞**：

| 誰寫 | 寫在哪 | 會不會撞 |
|---|---|---|
| 監控站（每天，直接推） | 「量測」表格與它後面的段落、「離群的動作紀錄」表尾 | 不會。「補記」在「量測」之前，兩邊不相鄰 |
| 外迴圈（每週，對話裡） | 「帳」表尾 | 可能。補帳改到同一張表的舊列。補帳的 PR 開著時先別跑外迴圈；真的撞了，走退回實作解衝突 |

**派工**：「帳」那一節沒有多出新日期的列，外迴圈到期日不變。「量測」沒動。

**用量頁**：「兩週內帳本 N 列」會變多，因為「補記」也算。升級一項算一列。

**別座工廠**：帳本是四欄的照樣讀得到。沒有「補記」那一節也可以。

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| 公開的展示版可能已經放過帳本「訊號」欄的字（含原話）。這是照程式推的，沒有打開公開網站查 | 這一筆讓之後的快照不再帶。已經公開的收不回來 |
| 補帳的內容在預覽看不到，驗證站錄不到 | 靠 PR 內文那張清單核對 |
| 補帳漏掉某一筆 | 照第 6.3 節的指令查，PR 寫出排除的理由。漏了另開任務補 |
| factory-scaffold#350 之後定的欄位跟這十欄不同 | 後做的那一筆一起改解析。四欄列一直認得 |
| 同一天裡「帳」的列一定排在「補記」上面，不代表實際先後 | 照需求「寫在後面的排上面」，不另外記時間 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1–1.5 | 外迴圈紀錄頁 |
| 1.6 | 外迴圈紀錄頁（只加入口，不動清單） |
| 1.7 | 帳本讀取（只讀帳本）、補帳 |
| 1.8 | 外迴圈紀錄頁 |
| 2.1 | 帳本讀取（排序）、外迴圈紀錄頁（分組） |
| 2.2–2.7 | 外迴圈紀錄頁 |
| 2.8 | 帳本讀取（併升級）、外迴圈紀錄頁（標題） |
| 2.9–2.11 | 外迴圈紀錄頁 |
| 3.1、3.2 | 外迴圈紀錄頁 |
| 3.3 | 帳本讀取（`null`）、外迴圈紀錄頁（字） |
| 3.4、3.5 | 帳本讀取（連結）、外迴圈紀錄頁 |
| 4.1–4.5 | 補帳 |
| 4.6 | 帳本讀取、補帳（填「升級」欄） |
| 4.7 | 帳本讀取（`readLogRows`） |
| 5.1–5.3 | 帳本讀取、外迴圈紀錄頁 |
| 5.4 | 外迴圈紀錄頁 |
| 6.1–6.4 | 外迴圈紀錄頁 |
| 6.5 | 帳本讀取（快照）、外迴圈紀錄頁（入口） |
| 6.6 | 帳本讀取 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同，`up_command` 這一筆不動 | 不用等 |
| #3063 | 不是，只是改同一個檔案。情境名稱不同 | 不用等 |
| #3071 | 不是，只是改同一個檔案。情境名稱不同 | 不用等 |
| #3076 | 不是，只是改同一個檔案。情境名稱不同 | 不用等 |
| #3079 | 不是，只是改同一個檔案。它加的是任務頁的定位網址與那一支路由的快取，這一筆加的是另一頁的網址與另一支路由 | 不用等 |
| #3086 | 不是，只是改同一個檔案。情境名稱不同 | 不用等 |
