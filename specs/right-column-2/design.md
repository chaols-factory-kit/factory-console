# 設計文件 — right-column-2

## 1. Overview

**要你判斷的：** 能不能照這份設計拆任務。跟需求或原稿不完全一樣的有三件，列在第 11 節最上面。

做法分五個 Boundary：改「哪些算決定」、改歷史清單的內容、改完整歷史頁、改右欄與手機任務頁、改選單排法。資料仍然是每次從 GitHub 讀來算，不存東西，不新增會改 GitHub 狀態的按鈕。

## 2. Goals / Non-Goals

**做：**

- 照 `docs/design/right-column-2/` 重排右欄、選單、完整歷史、手機。
- 「決定」只列決定過的事，分得出你、代你、自動。
- 一件事在歷史裡只列一次，平常不列的勾了看得到。

**不做：**

- 中欄版面（完整歷史除外）。需求沒有要。
- 改選單的字（`tagHelp.ts` 的內容一個字不動）。
- 右欄「決定模式」那一列（#3289）。「上線狀態檔格式不對」（#3309）。
- 新的輪詢、新的 GitHub 讀取。
- 改派工或 `approve-spec.sh` 寫留言的格式。控制台只讀。

## 3. Boundary Commitments

| 代號 | Boundary | 一句話 | 深度 |
|---|---|---|---|
| B1 | 決定判法 | 哪些留言算決定、誰決定的、結論是什麼；中欄與右欄的字跟著改 | Full Block |
| B2 | 歷史清單的資料 | 併列、省略、白話句子、留言全文、預覽造得出的狀態 | Full Block |
| B3 | 完整歷史頁 | 舊到新、整行展開、文字連結、左欄不選站 | Summary Only |
| B4 | 右欄與手機任務頁 | 上半部、「決定」的排法、最近的歷史 | Summary Only |
| B5 | 選單排法 | 一個值一格 | Summary Only |

## 4. Architecture

```mermaid
flowchart LR
  gh[GitHub] --> read[任務組裝]
  read --> decide[B1 決定判法]
  decide --> task[任務資料]
  decide --> hist[B2 歷史合成]
  gh --> hist
  task --> rail[B4 右欄與手機]
  hist --> rail
  hist --> page[B3 完整歷史頁]
```

| 圖上的字 | 在哪 |
|---|---|
| 任務組裝 | `src/server/routes/read.ts` 的 `toTask` |
| B1 決定判法 | `src/server/line/decider.ts` |
| 任務資料 | `Task.decisions` |
| B2 歷史合成 | `GET /api/tasks/:number/history` |

決定判法只有一份。右欄、中欄、歷史都用它的結果。

## 5. File Structure Plan

測試檔放在被測檔旁邊，下面不逐一列。

**B1**

| 檔案 | 改什麼 |
|---|---|
| `src/server/line/decider.ts` | 新判法、併列、結論 |
| `src/server/line/derive.ts` | 傳派工表給判法 |
| `src/server/routes/read.ts` | 同上 |
| `src/shared/model.ts` | `Decision` 加欄位 |
| `src/shared/decision-text.ts` | 「代你」、動作、一句話 |
| `src/web/task/decisionLine.ts` | 轉出 `actionOf` |
| `src/web/task/DecisionRow.tsx` | 用 `actionOf`，結論空的不畫 |
| `src/web/mobile/MobileDecisions.tsx` | 同上 |
| `src/web/task/Who.tsx` | 加「代你」 |
| `src/web/task/stations/ReviewDecide.tsx` | 用 `actionOf`，結論空的不畫 |
| `src/web/task/stations/VerifyDecide.tsx` | 同上 |
| `src/web/task/stations/Spec.tsx` | 代決定的那一道也認得 |
| `src/web/task/stations/SpecSteps.tsx` | 「代你核准了」「代你退回了」 |
| `src/web/task/stations/specSteps.ts` | 自動核准改比哪一道 |
| `src/web/task/stations/Triage.tsx` | 結論空的時候退回用留言 |
| `seed/issues/9980.json` | 新增：三道代決定 |
| `seed/issues/9981.json` | 新增：審查與驗證代決定 |
| `seed/issues/9982.json` | 新增：你自己核准、留給你、退回 |
| `.factory/scenarios/3310-decisions.json` | 登記情境 |

**B2**

| 檔案 | 改什麼 |
|---|---|
| `src/shared/history.ts` | 清單加欄位 |
| `src/server/history/build.ts` | 併列、省略、白話句子 |
| `src/server/history/ci.ts` | 略過與取消併列、白話句子 |
| `src/server/history/specs.ts` | 拿掉規格那一組，留上線 |
| `src/server/history/raw.ts` | 原始紀錄加欄位 |
| `src/server/history/comment.ts` | 新增：留言轉成一般文字 |
| `src/server/routes/history.ts` | 預覽的連結與讀取開關 |
| `src/server/app.ts` | 把 repo 名稱交給歷史路由 |
| `src/web/api.ts` | 把預覽開關帶給歷史路由 |
| `src/web/task/decide/Passage.tsx` | 「經過」從你上一次回答算起，不列省略的 |
| `src/web/task/history/HistoryPage.tsx` | 「規格」篩得到併起來的列 |
| `src/web/task/history/HistoryLink.tsx` | 最近一筆不取省略的 |
| `src/web/mobile/MobileHistoryEntry.tsx` | 同上 |
| `seed/issues/9983.json` | 新增：各種歷史紀錄 |
| `seed/issues/9984.json` | 新增：沒有任何紀錄 |
| `seed/ci.json` | 加略過、取消、失敗的 CI 與 commit |
| `seed/merge-queue.json` | 加因合併完成而移出 |
| `seed/run-logs/index.json` | 加 #9983 的輪 |
| `.factory/scenarios/3310-history.json` | 登記情境 |
| `.factory/scenarios/3310-history-states.json` | 登記情境 |

`seed/pulls/` 另加 #9983 用的 PR 檔，編號挑沒用過的。

**B3**

| 檔案 | 改什麼 |
|---|---|
| `src/web/task/history/HistoryPage.tsx` | 排序、標題、開關、定位到一件 |
| `src/web/task/history/HistoryRow.tsx` | 整行可點、展開內容 |
| `src/web/task/history/Source.tsx` | 出處改文字連結 |
| `src/web/task/history/history.module.css` | 照原稿排版 |
| `src/web/task/history/entryKey.ts` | 新增：一件事的識別字串 |
| `src/web/task/StepRail.tsx` | 可以沒有選中的站 |
| `src/web/task/TaskPage.tsx` | 看歷史時左欄不選站；記住要展開哪一件 |
| `src/web/taskDrawer/DrawerTask.tsx` | 抽屜裡也打得開完整歷史 |
| `src/web/mobile/MobileHistory.tsx` | 傳要展開哪一件 |
| `src/web/mobile/MobileTask.tsx` | 記住要展開哪一件 |
| `.factory/contract.json` | 既有的手機歷史情境改掉「原始資料」四個字 |

**B4**

| 檔案 | 改什麼 |
|---|---|
| `src/web/task/InfoRail.tsx` | 拿掉標題、commit 連結、分區、最近的歷史 |
| `src/web/task/infoRail.module.css` | 新增：右欄的新樣式 |
| `src/web/task/DecisionRow.tsx` | 一個決定一列 |
| `src/web/task/history/HistoryLink.tsx` | 改成「最近的歷史」，電腦與手機共用 |
| `src/web/task/history/historyLink.module.css` | 照原稿排版 |
| `src/web/task/TaskPage.tsx` | 告訴右欄現在是不是歷史頁 |
| `src/web/mobile/MobileHistoryEntry.tsx` | 改用共用的「最近的歷史」 |
| `src/web/mobile/MobileHistoryEntry.module.css` | 照原稿排版 |
| `src/web/mobile/MobileDecisions.tsx` | 舊的在上面、照原稿排版 |
| `src/web/mobile/MobileTaskHead.tsx` | commit 連結 |
| `src/web/mobile/MobileTask.tsx` | 接上最近的歷史 |
| `src/web/mobile/mobile.css` | 手機「決定」的樣式 |
| `src/web/styles.css` | 搬走右欄「決定」的舊樣式 |

**B5**

| 檔案 | 改什麼 |
|---|---|
| `src/web/task/TagHelp.tsx` | 新的排法 |
| `src/web/task/tagHelp.module.css` | 新增：選單樣式 |
| `src/web/styles.css` | 搬走選單的舊樣式 |
| `.factory/contract.json` | 既有的選單情境拿掉「說明不折行」 |

## 6. Components & Interfaces

### B1 決定判法（Full Block）

#### 型別

```ts
export type DecisionWho = "auto" | "owner" | "proxy" | "unknown";   // proxy = 代你

export interface Decision {
  station: DecisionStation;
  at: string;
  what: string;                        // 照舊：留言第一行
  result: string;                      // 改：結論。沒有結論是空字串
  who: DecisionWho;
  gate?: "requirements" | "design" | "tasks";
  quote?: string;
  action?: "核准" | "合併" | "決定";   // 沒有就照站的預設字
  headline?: true;                     // 結論取自「決定：」後面那句
}
```

新欄位都是選填，舊快取讀得回來。

#### 介面

```ts
// 判出決定，並記下每一筆併了哪幾則留言。歷史合成用它。
groupDecisions(comments: RawComment[], states: StateEntry[], table: DispatchTable):
  { decision: Decision; comments: RawComment[] }[]

// 只要決定。任務組裝用它。
deriveDecisions(...同上): Decision[]
```

`comments` 排在最前面的是「決定」留言，後面是代設核准留言。

#### 哪些留言算

比的是內容第一行（跳過站名註記）。只認下面三種，其他都不算。

| 第一行開頭 | 哪一種 |
|---|---|
| `## 決定：`、`## 廠主決定：` | 決定留言 |
| `**代設核准：`、`**預先核准**`、`**核准（依關卡設定）：` | 核准留言 |
| `派工：autopilot ` | 派工過的 |

現在的判法是「第一行有『核准』兩個字就算」，這次拿掉。「寫好了，請看過再核准」「這一道留給廠主」因此不再列。「## 回答：」也不算。

#### 哪一站、哪一道

決定留言依序比對，第一個中的算數。標題指 `決定：` 後面那一句。

| 標題裡有 | 站 | 道 |
|---|---|---|
| 「核准」或「退回」，加需求、requirements | 規格 | requirements |
| 「核准」或「退回」，加設計、design | 規格 | design |
| 「核准」或「退回」，加拆任務、拆單、tasks | 規格 | tasks |
| 合併、證據 | 驗證 | 無 |
| 風險說明、程式檢查結果 | 審查 | 無 |
| 都沒有 | 留言那一刻之前，最後一個屬於某一站的狀態標籤所在的站；找不到算分辨 | 無 |

核准留言照現在：站是規格，道看反引號裡的字。派工那一種照現在：站是驗證。

#### 誰決定的

| 依序比對 | `who` |
|---|---|
| 派工那一種；依關卡設定的核准；核准留言「出處」是 `factory.json` 的 `dispatch.autopilot` 或 `dispatch.gates` | `auto` |
| 核准留言的「出處」那一列有「依授權代為決定」 | `proxy` |
| 決定留言在引用以外的字有「依授權選的」或「依授權代為決定」 | `proxy` |
| 核准留言帶「廠主原話：」與引文 | `owner` |
| `## 廠主決定：` | `owner` |
| `## 決定：`，而且帶署名 `> —— 廠主` 的引用 | `owner` |
| 其他 | `unknown`（畫面不寫是誰） |

第二列是核准需求時的留言要求補的：沒有搭配的決定留言，出處寫明依授權，一樣寫「代你核准」。

#### 併列

同一道的「決定留言」與「核准留言」併成一筆，條件全部成立：

- 兩則相差 10 分鐘以內。實際案例都在 10 秒內。
- 決定留言不是退回。
- 核准留言不是 `auto`。
- 一則只併一次，挑時間最近的。

併完：時間取早的那一則。結論取決定留言。原話取核准留言。`who` 有一邊是 `proxy` 就是 `proxy`，否則有一邊是 `owner` 就是 `owner`。

#### 動作與結論

| 情況 | `action` |
|---|---|
| 標題有「退回」 | 決定 |
| 規格，標題有「核准」，或是核准留言 | 核准 |
| 驗證，標題以「合併」開頭，或是派工那一種 | 合併 |
| 其他 | 決定 |

上表由上往下比，第一個中的算數。規格的決定因此分得出兩種：`action` 是「核准」的是核准，是「決定」的是退回。標題有「退回」的不併列。

| 依序比對 | 結論 |
|---|---|
| 標題不只是重複動作 | 標題，`headline: true` |
| 內文第一個非空行以粗體開頭 | 那一段粗體，去掉句尾句號 |
| 派工那一種 | 「派工：autopilot 」後面的字 |
| 其他 | 空字串 |

「只是重複動作」指拿掉「」與空白後，整句是「核准」「合併」「退回」，後面最多接一個道的名字。

#### 用到結論與 `who` 的地方

| 畫面 | 改什麼 |
|---|---|
| 右欄、手機「決定」 | 「代你」＋`actionOf`。看不出是誰就只寫動作，手機也拿掉「（不知道誰）」 |
| 審查、驗證中欄 | 同上。結論空的不畫那一行 |
| 規格中欄「決定」 | 找原話時 `owner` 與 `proxy` 都認。核准那一步找 `action` 是「核准」的，退回那一步找「決定」的。`proxy` 寫「代你核准了」「代你退回了」 |
| 規格中欄判自動核准 | 改成比 `gate`；沒有 `gate` 的算全部 |
| 分辨「答完的問題」 | 結論空的照舊找留言 |

`DecisionStation` 與 `decisionKey` 不變，點一列決定照舊跳過去。

### B2 歷史清單的資料（Full Block）

#### 型別

```ts
export interface HistoryPart {
  at: string; text: string; ref: HistoryRef;
  body?: string;               // 留言全文，已轉成一般文字
}
export interface HistoryEntry {
  at: string; source: HistorySource; text: string; parts: HistoryPart[]; run?: number;
  extra?: true;                // 平常不列
  also?: HistorySource[];      // 篩這些來源也列得到
  answered?: true;             // 是你的回答（who 是 owner）
}
```

路由回的順序照舊是新到舊。畫面自己倒過來。

#### 併列與省略

| 紀錄 | 怎麼做 |
|---|---|
| 決定併進來的那幾則留言 | 只出現在那一列決定裡，不另成留言列 |
| 規格的核准 | 併進決定列，`also: ["spec"]`。原本的「規格」兩行拿掉 |
| 撕狀態標籤、貼狀態標籤相差 10 秒內 | 只列貼的那一列 |
| 只有撕、附近沒有貼 | 照舊列 |
| 派工「工人做完了，過程中被擋了 N 次」（派工帳號） | `extra`。跟換站同一秒併在一起的，那一列照常列 |
| CI 略過、取消，而且沒有失敗或逾時的 job | `extra`。同一個 PR 同一分鐘併成「略過 1 次、取消 1 次」 |
| 移出合併佇列，原因是 `merged`，而且這個 PR 有合併列 | 不另列 |
| 移出合併佇列，其他原因 | 照舊列 |

一列裡有一筆不是 `extra`，整列就不是。

#### 白話句子

| 紀錄 | 句子 |
|---|---|
| 貼上屬於某一站的狀態標籤 | `進到<站>站` |
| 貼上 `fac-ready` | `排進實作站` |
| 貼上 `fac-evidence` | `證據產出了，等看證據` |
| 貼上待補充、待裁決、審查標出風險的標籤 | `停在待補充`、`停在待裁決`、`停在審查關卡` |
| 貼上 `fac-wont-do` | `判斷不做` |
| 留言 | 內容第一行，超過 80 字截掉 |
| 決定 | `<站>：<誰><動作><道>`，`headline` 時接 `，<結論>` |
| commit | `推上 <七碼>：<訊息第一行>` |
| 程式檢查結果（舊名風險說明）、證據 | `程式檢查結果寫好了（<七碼>）`、`證據貼上了（<七碼>）` |
| 合併佇列 | `排進合併佇列`、`移出合併佇列：<原因>` |
| 合併 | `合併進預設分支` |
| 任務 | `任務關掉`、`任務重開` |
| 連到 PR | `連到 PR #N`。來源改成 PR，出處指到那個 PR |
| 一輪工人 | `<站>站第 N 輪，<結果>` |
| CI | `檢查通過`、`檢查失敗`、`檢查逾時`、`檢查還在跑`。job 的那幾行照舊 |

一列有多個出處時，取留言那一個。

#### 留言轉成一般文字

`plainComment(body)`：

- 拿掉第一行的站名註記。
- 拿掉行首的 `#` 記號與成對的 `**`。程式碼區塊裡面不動。
- 其他照原字，包含表格、引用、HTML。

它只回字串。畫面當文字節點畫，不解析 Markdown 或 HTML。

#### 預覽的連結與讀取開關

下面四件只有 `seed` 模式讀，`github` 模式看都不看。

| 開關 | 做什麼 |
|---|---|
| 沒有參數 | 歷史路由用設定檔的 repo 名稱組任務、留言、PR 的連結。現在 `seed` 模式沒有連結，證據拍不到 |
| `?seed-fail=queue` | 已經有，但前端沒帶給歷史路由，補上 |
| `?seed-fail=history` | 歷史路由回 500，畫面寫讀不到 |
| `?seed-history-slow=<毫秒>` | 歷史路由晚一點回，最多 10000，畫面停在讀取中 |

前端只放行這幾個值，寫法照 `api.ts` 現有的 `seed-fail`。

#### 「經過」

停下來頁與分辨站的「經過」先拿掉 `extra`，再找第一筆 `answered`。代決定與自動不算你的回答。最多 12 行照舊。

### B3 完整歷史頁（Summary Only）

電腦與手機同一份元件。

- 標題旁只寫「N 件事，舊的在上面」，N 不含 `extra`。依日期分組照舊。
- 「原始資料」換成「連省略的也列出來（K）」。勾了才列，淡色。
- 一列：時間、來源、一句話、出處、箭頭。來源前的色點照原稿拿掉。
- 整行可點。裡面是一顆包住時間、來源、一句話的按鈕，鍵盤 Enter 與空白鍵用它；出處連結在按鈕外面。點到連結不展開。
- 有 `body`、兩筆以上不同的紀錄、或失敗的 CI job，才有箭頭與按鈕。
- 展開：有 `body` 畫全文（保留換行），沒有的畫併掉的那幾筆。失敗的 log 照舊展開才讀。
- 出處字依網址：`任務`、`留言`、`commit`、`CI`、`PR`；加 `看這一輪`（手機沒有）。沒有出處就不畫，「無出處」與「這台機器上沒有這一輪的紀錄」拿掉。
- 左欄沒有選中的站，點任何一站都回到那一站。沒有選中時，第一個能選的站仍可用鍵盤聚焦。
- 要展開哪一件記在任務頁的狀態，不進網址。重新整理只回到歷史頁。
- 抽屜裡現在點「完整歷史」沒有反應，一起補上。

畫面欄位：

| 畫的東西 | 從哪裡來 |
|---|---|
| 時間、來源、一句話、出處 | `HistoryEntry.at`、`source`、`text`、`parts[].ref` |
| 展開內容 | `parts[].body`、`parts[].text` |
| 看這一輪 | `HistoryEntry.run` |
| 件數、省略的件數 | `entries` 數 `extra` |
| 讀不到 | `failed[]`、`HistoryState.reason` |

### B4 右欄與手機任務頁（Summary Only）

- 右欄三區：上半部、「決定」、「最近的歷史」，之間一條細線。上半部不畫標題，區塊的 `aria-label` 留著。停下來、卡住、被擋住照舊。
- 「決定」一列：哪一關（站名帶圖示；規格寫需求、設計、拆單）、誰、時間。有結論才有第二行，最多兩行。舊的在上。
- 最近的歷史：取不是 `extra` 的前 5 件，新到舊，一件一行。下面「看完整歷史（N）」。歷史頁開著時不畫。
- 讀取中、讀不到、部分讀不到、還沒有紀錄各寫各的。
- 手機用同一個元件取代「完整歷史」入口。「決定」照舊收起，改成舊的在上。能點的地方高 44 px。

畫面欄位：

| 畫的東西 | 從哪裡來 |
|---|---|
| 等級、類型、誰處理 | `task.severity`、`task.kind_labels`、`taskHandling`（照舊） |
| PR、CI | `shownPull(task)` 的 `number`、`state`、`ci`（照舊） |
| commit 七碼與連結 | `pull.head_sha`，加 `repo`（右欄與手機頁已經有） |
| 決定的關、道、誰、動作、時間、結論 | `Decision` 的 `station`、`gate`、`who`、`action`、`at`、`result` |
| 最近的歷史 | `HistoryResponse.entries` 的 `at`、`text`、`extra`；`failed[]` |

repo 名稱讀不到時，PR 編號與 commit 只寫字。

### B5 選單排法（Summary Only）

開頭的句子併成一段。下面一個兩欄的格線，一個值一格，格間細線：左邊標籤（欄寬一致），右邊意思，等級在意思下面多一行淡色條件。現在的值用底色加左邊藍線，不用粗體。說明的字可以折行，照原稿。往上翻、點外面關掉、Esc 照舊。

| 畫的東西 | 從哪裡來 |
|---|---|
| 開頭、值、條件、意思 | `TAG_HELP`（不改） |
| 現在的值 | `TagHelp` 的 `current`（照舊） |

## 7. Data Models

沒有資料庫，沒有新的檔案格式。只有兩個型別加欄位，見 B1 與 B2。欄位都是選填。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 任務頁
  participant S as 歷史路由
  P->>S: 開頁，讀一次
  S-->>P: 清單
  P->>P: 右欄畫最近 5 件
  P->>P: 點其中一件，記下它
  P->>P: 打開歷史頁，展開並捲到
```

| 多久被叫一次 | 一次做多少事 |
|---|---|
| 歷史路由：開任務頁一次；標籤數、PR 數、留言數任一個變了再一次。不輪詢 | GitHub 讀取跟現在一樣。回應多了留言全文 |
| 決定判法：任務組裝時每筆一次，畫面開著每 10 秒一次 | 掃這一筆的留言。併列只比決定與核准那幾則，通常十則以內 |

點最近的歷史、展開、勾省略的，都不發請求。只有展開失敗的 CI 會讀 log。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 判法 | 照 #3076、#3280、#3289、#3082、#3272 的留言形狀寫合成樣本，各驗列數、誰、動作、結論 |
| 併列的邊界 | 超過 10 分鐘、退回、自動核准都不併 |
| 歷史合成 | 併列、`extra`、句子、CI 失敗一定列、部分來源讀不到 |
| 留言轉文字 | 站名註記、`##`、`**` 拿掉；程式碼區塊不動；`<script>` 原樣是字 |
| 歷史頁 | 排序、整行展開、鍵盤、點連結不展開、左欄沒有選中 |
| 右欄與手機 | 最近 5 件、四種狀態、讀不到 repo 時沒有連結 |
| 預覽開關 | `github` 模式帶參數沒有作用 |
| 請求預算 | 開任務頁、點最近一件、展開、勾省略的，歷史路由總共只被叫 1 次 |
| 規格核准 | `proxy` 的那一道在中欄引得到原話 |

初始資料全部是合成的，只照留言的形狀，不抄真任務的內容。

## 10. Integration & Migration Notes

```mermaid
flowchart LR
  B1 --> B2 --> B3 --> B4
  B1 --> B4
  B5
```

| 順序 | 理由 |
|---|---|
| B1 最先 | 歷史與右欄都用它的結果 |
| B2 接 B1 | 併列要知道哪幾則留言是同一個決定。合併後舊畫面照常能用 |
| B2 也等 #3321 | 它把歷史那一列改名「程式檢查結果」，B2 沿用 |
| B3 接 B2 | 畫面要新欄位 |
| B4 接 B1、B3 | 點最近一件要能展開 |
| B5 不用等 | 只碰選單 |

#3289 也改右欄。誰先合併都可以，後做的照前一筆的樣子接。

## 11. Open Questions / Risks

**跟需求或原稿不完全一樣的三件（核准設計等於接受）：**

1. 代設核准的出處寫「依授權代為決定」時，沒有決定留言也寫「代你核准」。需求「待確認」第 5 件寫的是「照舊寫你核准」，核准需求時的留言要求補這個例外。
2. 在 GitHub 上隨手打一則含「核准」的留言，以後不列進「決定」。只認第 6 節那三種開頭。歷史裡仍看得到。
3. 原稿沒畫讀取開關。為了拍到「讀取中」「讀不到」，預覽多兩個參數，正式環境讀不到它們。

**風險：**

| 風險 | 怎麼處理 |
|---|---|
| 決定留言的標題沒有關鍵字，站靠狀態標籤推，可能推錯 | 只影響畫在哪一站，不影響關卡 |
| 有人在留言打出同樣的開頭 | 跟現在一樣只看內容。只影響畫面 |
| 歷史回應變大 | 只在開頁與有新事時讀，任務資料本來就帶留言全文 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1–1.8 | B4 |
| 2.1–2.8 | B5 |
| 3.1–3.12 | B1 |
| 4.1、4.2、4.3、4.4、4.5 | B4（結論與道由 B1 給） |
| 4.6、4.7 | B4 |
| 5.1–5.7、5.10–5.12 | B4 |
| 5.8、5.9 | B3（定位與展開）、B4（點下去） |
| 6.1–6.11 | B3 |
| 7.1、7.4、7.9、7.10、7.12 | B3（資料由 B2 給） |
| 7.2、7.3、7.5、7.6、7.7、7.8、7.11、7.13、7.14、7.15 | B2 |
| 8.1–8.3 | B2（文字）、B3（畫） |
| 9.1–9.3 | B3 |
| 9.4 | B4 |
| 10.1–10.3 | B3（畫面）、B2（預覽造得出） |
| 11.1、11.5、11.6、11.8 | B4 |
| 11.2、11.7 | B3 |
| 11.3、11.4 | B3、B4 |
| 11.9、11.10 | B3、B4、B5 的證據 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是。同一個 `contract.json`，它改預覽的啟動指令與新增情境，這裡改兩條既有情境的字 | 不用等 |
| #3081 | 不是。它加外迴圈的位置、路由與抽屜內容，這裡加決定的欄位、預覽開關與抽屜裡的完整歷史 | 不用等 |
| #3082 | 不是。只是同一個 `app.ts` | 不用等 |
| #3272 | 不是。只是同一個 `app.ts`、`styles.css` | 不用等 |
| #3300 | 不是。只是同一個 `app.ts`、`TaskPage.tsx`、`MobileTask.tsx` | 不用等 |
| #3311 | 歷史裡「風險說明」那一列的字是同一個，它先。型別與審查站說明字不是 | 沿用「程式檢查結果」。開子任務時 B2 掛 #3321。初始資料的編號這裡改用 9980 到 9984，避開它的 |
