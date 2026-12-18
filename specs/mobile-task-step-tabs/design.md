# 設計文件 — mobile-task-step-tabs

## 1. Overview

改 `specs/mobile-task-page-subtract/` 做的手機任務頁 `#/m/task/<編號>` 的步驟列。現在點一站，內容在那一站正下方展開。改成兩塊：stepper 一塊，被選著那一站的內容一塊，內容在 stepper 之下，點一站換內容。stepper 離開畫面時，右下出現一顆浮著的按鈕，點了從底部打開面板，面板裡是同一個 stepper，點一站就切換、收起、捲到內容開頭。

畫面照廠主的原稿 `docs/design/task-step-tabs/mock.html`（名分：照做，不重畫）。

**不新增 server 路由、不新增請求、不新增會改 GitHub 狀態的按鈕、不新增輪詢與計時器。** 頂端、子任務、擋住別人、決定、返回、讀取中、失敗、找不到都不動。電腦版不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| stepper 與內容分成兩塊，一定有一站被選著 | 電腦版任務頁、`StepRail` 的畫法 |
| stepper 離開畫面才出現浮著的按鈕 | 圓點圖示置中（#1943） |
| 面板裡切換站，收起並捲到內容開頭 | 選中的站寫進網址 |
| 各站內容、留言、關卡頁按鈕沿用，只換位置 | 收起規格底下四列（11 列都放） |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 分成兩塊的 tab | `MobileStepper` 只畫 stepper，內容抽成 `StepContent` 放在它之下；一定有一站被選著；按已選著的不收起；圓點標出被選著 | R1.1–R1.8、R4.2–R4.4、R5.3 |
| B. 浮著的按鈕與面板 | stepper 離開畫面時右下的按鈕、底部面板、面板內切換後收起並捲到內容開頭 | R2.1–R2.5、R3.1–R3.4、R4.1、R4.4、R5.1、R5.2 |

依賴順序：A 先，B `--blocked-by` A。兩塊都改 `MobileStepper.tsx` 與 `mobile.css`，所以不並行。

每一塊合併後 CI 仍綠、使用者看到的沒有退步：A 合併後手機任務頁已經是 tab，只是沒有浮著的按鈕（stepper 捲走要捲回頂端）；B 再加按鈕與面板。**誰加新的，誰拿掉它取代的舊的：** A 拿掉展開收合的行為與舊測試斷言。

## 4. Architecture

```mermaid
flowchart TB
  MT[MobileTask TaskBody] --> Head[MobileTaskHead]
  MT --> Stepper[MobileStepper 主 stepper]
  MT --> Content[StepContent 被選著那一站]
  MT --> Float[MobileStepFloat 按鈕與面板]
  Float --> Stepper2[MobileStepper 面板裡同一個元件]
  MT --> Lists[MobileTaskLists]
  Content --> Panel[各站元件 沿用]
```

| 元素 | 說明 |
|---|---|
| TaskBody | 持有 `selected`（`StepKey`，不是 `null`）與 `sheetOpen`。一進頁面 `selected` 用既有 `initialStep` |
| MobileStepper | 只畫步驟列，不畫內容。收 `selected`、`onSelect`、`idPrefix` |
| StepContent（新，同檔） | 原本 `content(key)` 搬出來：各站元件、各站留言、關卡頁按鈕。讀取結果的 ref 在這裡，換站不重讀 |
| MobileStepFloat（新） | 浮著的按鈕、暗處、面板。stepper 在不在畫面由它自己觀察 |
| 憑證 | 前端沒有新增任何憑證。沒有新路由 |

stepper 在不在畫面：主 stepper 外層放一個 ref，`MobileStepFloat` 用 `IntersectionObserver` 觀察它，`isIntersecting` 為假才顯示按鈕。**不聽 scroll 事件，不開計時器。** 環境沒有 `IntersectionObserver`（測試環境）就不顯示按鈕。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/mobile/MobileStepper.tsx` | 改。拿掉展開收合；加 `selected`、`onSelect`、`idPrefix`；內容抽成 `StepContent` | A |
| `src/web/mobile/MobileStepper.test.tsx` | 改。展開斷言換成 tab 斷言 | A |
| `src/web/mobile/MobileTask.tsx` | 改。`expanded: StepKey \| null` 換成 `selected: StepKey`；stepper 與 `StepContent` 分兩塊排；B 再掛 `MobileStepFloat` | A、B |
| `src/web/mobile/MobileTask.test.tsx` | 改。舊的展開斷言換成新的 | A、B |
| `src/web/mobile/MobileStepFloat.tsx` | 新 | B |
| `src/web/mobile/MobileStepFloat.test.tsx` | 新 | B |
| `src/web/mobile/mobile.css` | 改。stepper 與內容兩塊的樣式；浮著的按鈕、暗處、面板 | A、B |

`.factory/contract.json` 不改：沒有新的預覽情境。

## 6. Components & Interfaces

### A. 分成兩塊的 tab — Full Block（拿掉舊行為、狀態形狀改了）

`MobileStepper({ task, steps, selected, onSelect, idPrefix })`，`StepContent({ task, tasks, states, relation, relations, repo, specs, selected })`。

| 欄位 | 從哪來 |
|---|---|
| 11 列 | 既有 `steps`（`taskSteps`），**不再濾掉 `spec-` 開頭的四步**：內文、七站、規格底下需求、畫面、設計、任務 |
| 圓點與符號 | 既有 `MARK[s.status]`、`.step-dot`，不改畫法 |
| 站名、原因 | 既有 `stepLabel(s.key)`、`s.note`、`STATUS_NAME[s.status]` |
| 能不能選 | 既有 `s.selectable` |
| 被選著 | `selected === s.key`，標在按鈕上 `aria-current="true"`，字加粗，不動圓點的狀態標示 |
| 內容 | 沿用 `StepContent` 現有分支；`spec-` 開頭的四步內容用規格那一站的連結（`SpecLink`），這一筆不新畫規格文件 |

行為：

| 情況 | 行為 |
|---|---|
| 按可以選的站 | `onSelect(key)`，內容換成那一站；stepper 高度與位置不變，因為內容不在它裡面 |
| 按已選著的站 | 什麼都不做 |
| 按不能選的站 | `aria-disabled`，不動，格子裡寫原因，跟電腦版一樣 |
| 頂端狀態那一行 | 照舊 `onStatus`，改成選著現在的站 |
| 輪詢帶來新的「現在的站」 | 沿用 `moved` 提醒，不自己跳 |
| 只有「內文」一步（沒有 `line`） | 不畫連接線，內容是內文 |
| 已關任務、完整版還沒讀到 | 照舊整塊讀取畫面，不畫 stepper |

`aria-controls` 指向內容區塊的 `id`（`m-step-content`），內容區塊 `role="region"`，`aria-labelledby` 指向被選著那一步的按鈕。不用 `tablist`：11 列直的清單沒有方向鍵切換，掛了 `tablist` 就要實作它。

規格底下四步以前被濾掉。放進來之後，它們的 `selectable` 與電腦版一致；選了就顯示規格連結。沒有規格或四步不能選的，照 `selectable` 不能按。

可以按的東西 `min-height: 44px`，文字換行不撐出橫向捲軸（沿用 `.m-step-btn`）。

### B. 浮著的按鈕與面板 — Full Block（碰互動、焦點、遮蔽）

`MobileStepFloat({ targetRef, steps, selected, onSelect, open, onOpenChange, contentRef })`。

| 欄位 | 從哪來 |
|---|---|
| 要觀察誰 | `targetRef`：主 stepper 外層 |
| 按鈕上的站名與圓點 | `steps.find(s => s.key === selected)` 的 `stepLabel` 與 `MARK[status]` |
| 面板裡的 stepper | 同一個 `MobileStepper`，`idPrefix="sheet-"`（id 不與主 stepper 重複） |
| 內容開頭 | `contentRef`：內容區塊，切換後 `scrollIntoView({ block: "start" })`，沒有這個方法的環境略過 |

行為：

| 情況 | 行為 |
|---|---|
| stepper 在畫面裡 | 不畫按鈕 |
| stepper 離開畫面 | 右下畫按鈕，字「正在看 · 點這裡切換站」加站名；固定在分頁列之上，不遮分頁列，高度不低於 44px |
| 按按鈕 | 開面板（`role="dialog"`、`aria-modal`、標題「切換站」），焦點移到「關閉」 |
| 面板裡按可以選的站 | `onSelect`、關面板、捲到內容開頭、焦點還給按鈕（若按鈕還在，否則不管） |
| 面板裡按已選著的站 | 關面板、捲到內容開頭（廠主按了就是要看它） |
| 按暗處、「關閉」、Escape | 關面板，選著的站不變 |
| 面板開著時 stepper 進了畫面 | 按鈕消失；面板照開，直到廠主關 |
| 面板內容很高 | 面板 `max-height: 75%`，自己捲 |
| 面板裡不能選的站 | 跟主 stepper 一樣不能按 |

層級：按鈕、暗處、面板的 `z-index` 比分頁列高。分頁列現在的 z-index 與 `.spec-bar` 的 9 要實作時讀過再定，面板要蓋過分頁列（原稿如此）。

純文字、唯讀：面板裡只有 stepper、「關閉」、暗處；沒有送出任何東西的按鈕。

## 7. Data Models

沒有新資料與新型別。`MobileStepperProps` 的 `expanded`、`onToggle`、`states`、`relation` 等內容相關欄位移到 `StepContentProps`；多一個 `selected: StepKey`（不是 `null`）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant T as TaskBody
  participant F as MobileStepFloat
  U->>T: 打開 #/m/task/n
  T-->>U: stepper 與內容 選著等你決定的站
  U->>T: 往下捲
  F-->>U: stepper 離開畫面 出現按鈕
  U->>F: 按按鈕
  F-->>U: 底部面板
  U->>F: 按一站
  F->>T: onSelect 並關面板
  T-->>U: 內容換站 捲到開頭
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 觀察 stepper 在不在畫面 | 只在進出畫面那一刻，不是每次捲動。沒有 scroll 監聽、沒有計時器 | 設 state 一次 |
| 換站 | 廠主按一次 | 掛上那一站的元件。實作與上線站讀既有路由一次，結果存在 ref，換回來不重讀（同 #1932） |
| 進頁面 | 一次 | 0 個新請求；已關任務照舊一個 |

「畫面上的現在」`now` 沿用 App 的時鐘，這一塊不新開時鐘。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 兩塊分開 | 元件測試：內容區塊不在 stepper 的 DOM 裡，在它之後；11 列都在 |
| 預設選著 | 單元測試 `initialStep` 照舊綠；元件測試：一進頁面有一站 `aria-current`，內容是那一站 |
| 切換 | 元件測試：按一站，內容換、`aria-current` 換、stepper 的列數與順序不變；按已選著的不變；不能選的 `aria-disabled` 按了不動 |
| 狀態標示不受影響 | 元件測試：正在跑、等你決定的圓點在沒被選著時照樣有各自的標示 |
| 留言與內容 | 沿用 `StepContent` 現有測試，換成選著的寫法；每一則留言整頁只出現一次 |
| 按鈕出現與消失 | 元件測試：偽造 `IntersectionObserver`，`isIntersecting: false` 才有按鈕、`true` 就沒有；按鈕字含站名；沒有 `IntersectionObserver` 的環境沒有按鈕 |
| 面板 | 元件測試：按按鈕開面板（`role="dialog"`），裡面同一組 11 列，id 不與主 stepper 重複；按站後面板關、內容換、`scrollIntoView` 被叫一次；按暗處、「關閉」、Escape 都關且選著的站不變；不能選的站在面板裡不能按 |
| 唯讀與純文字 | 元件測試：頁內沒有 `form`、`textarea`；按鈕文字沒有核准或退回；內文、留言含 `<script>` 字樣是文字節點 |
| 電腦版不動 | 現有桌面測試全數照舊通過；寬度大於等於 640 時 `#/m/task/<n>` 不畫手機任務頁與按鈕 |
| 請求預算 | 測試：進頁面 `fetch` 為 0 次；偽造 `IntersectionObserver` 只被建立一次、對頁面沒有 `scroll` 的 `addEventListener`；切換各站與開關面板共 10 次，實作與上線各至多 1 次請求；偽造計時器推進 60 秒不增加。上限寫死，超過就紅。跑在 `checks.json` 的 `commands.test` |
| 看得到的畫面 | 驗證站證據：視窗 390×844，往下捲出現按鈕、按下開面板、切一站後面板收起並捲到開頭；11 列的第一屏；很長的站名與留言；量可按的東西高度與按鈕不遮分頁列 |

## 10. Integration & Migration Notes

1. A 先合併：手機任務頁變 tab，stepper 捲走要捲回頂端。使用者看到的沒有少東西。
2. B 合併：加上按鈕與面板。

沒有資料遷移。預覽初始資料已有等你決定、已關、長標題的任務，這一筆不新增初始資料。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | 11 列 stepper 第一屏被佔滿，內容在很下面 | 照原稿與廠主：不收。靠浮著按鈕與面板處理 | 廠主若覺得內容太遠，要另開一筆任務收規格四列 |
| 2 | 分頁列的高度與 `z-index` 這裡沒有查完 | 實作站讀 `mobile.css` 與殼的分頁列後定按鈕的 `bottom` 與層級；驗證站量不遮住 | 位置錯會遮住分頁列。證據量得到 |
| 3 | 11 列不是 `tablist`，沒有方向鍵 | 用 `aria-current` 與按鈕，不掛 tab 角色 | 鍵盤切換較慢；手機版為主 |
| 4 | 面板開著時背景還能捲 | 暗處蓋住整個畫面，不另鎖捲動 | 在某些手機瀏覽器會捲到背景。證據看得到再另開一筆 |
| 5 | 沒有輪詢，停在任務頁不會自己更新 | 沿用 | 久停看到舊的 |
| 6 | 內文、留言、標題是別人寫的字 | 一律純文字，測試守著 | 長文折行靠樣式，量測在驗證站 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| （尚無） | — | — |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 兩個分開的區塊 | A |
| R1.2 11 列 | A |
| R1.3 載入時選著的站 | A |
| R1.4 按站換內容、stepper 不動 | A |
| R1.5 按已選著的站不收起 | A |
| R1.6 不能選的不讓選 | A |
| R1.7 標出被選著、圓點標示不受影響 | A |
| R1.8 內容與留言同 #1932 | A |
| R2.1 stepper 不在畫面時右下按鈕、寫站名 | B |
| R2.2 按按鈕從底部開面板 | B |
| R2.3 stepper 在畫面時不顯示 | B |
| R2.4 不遮分頁列、44px | B |
| R2.5 按暗處或關閉收起 | B |
| R3.1 面板裡按站換內容 | B |
| R3.2 面板裡按站收起面板 | B |
| R3.3 面板裡按站捲到內容開頭 | B |
| R3.4 面板裡不能選的不能按 | B |
| R4.1 寬度大於等於 640 不顯示 | B（不新增進電腦版的任何東西） |
| R4.2 頂端等區沿用 | A |
| R4.3 不新增請求 | A、B（見 8） |
| R4.4 44px、不撐出橫向捲軸 | A、B |
| R5.1 不新增會改 GitHub 狀態的按鈕 | B |
| R5.2 前端不持有憑證 | B |
| R5.3 純文字 | A |

驗收條件都對得到塊，塊也都對得到驗收條件。
