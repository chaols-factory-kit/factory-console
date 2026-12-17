# 設計文件 — mobile-swipe-tabs

## 1. Overview

手機外殼的內容區改成「窗格排成一條橫帶」：五個底部分頁各一個窗格，整條帶子跟著手指平移。目前所在那一格的窗格是主角；左右隔壁的窗格在目前這一頁讀完之後才掛上，內容先讀好，拖的時候就看得到。

手勢判斷（方向鎖定、三分之一寬、速度、邊緣阻力、能捲的區塊優先）寫成不碰畫面的純函式，單獨測。

**不新增 server 路由，不新增任何會送 GitHub 事件的動作，電腦版不動。** 隔壁窗格用的是各分頁現在就在讀的資料。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 五個分頁之間左右拖換頁，畫面跟著手指 | 點進去的畫面（任務頁、規格、審查、驗證、新任務、跑派工、規格內頁、前情知識）滑動換頁 |
| 拖的時候隔壁窗格已經有內容 | 淡出、翻頁等別種換頁效果 |
| 到盡頭停住、露出細線 | 預先讀隔壁的隔壁 |
| 能左右捲的區塊與輸入框優先 | 改分頁的數量、順序、名稱 |
| 讀完目前這一頁才讀隔壁，不拖慢第一次打開 | 電腦版任何改動 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 手勢核心 | 純函式 `decideSwipe`（方向鎖定、門檻、速度、盡頭阻力）、`findScroller`（往上找還捲得動的區塊與輸入框）、`useSwipePager` hook（收指標事件、回傳拖動量）。還沒接進外殼，不改任何畫面 | R1.4、R1.5、R1.6、R2.1、R2.2、R2.4、R3.1、R3.2 |
| B. 窗格外殼 | `MobileShell` 在五個分頁根路由上畫橫帶與窗格，目前窗格掛上、換頁時網址與分頁列跟著換。隔壁窗格先放空殼（還不掛內容）。點進去的畫面照舊單頁 | R1.1、R1.7、R1.8、R2.3、R3.1、R3.2、R5.1、R5.3 |
| C. 背景預讀隔壁 | App 在目前這一頁 ready 之後，把隔壁分頁的頁面掛進隔壁窗格；隔壁窗格的 ready 登記與讀取畫面跟目前這一頁隔離 | R1.2、R1.3、R4.1–R4.5、R5.2 |

依賴順序：A → B → C，各自 `--blocked-by` 前一塊。

每一塊合併後 CI 綠：A 只加模組與測試，沒人呼叫；B 的隔壁窗格是空殼，目前窗格行為與現在一樣；C 才掛內容。

## 4. Architecture

```mermaid
flowchart LR
  App[App.tsx 手機分支] --> Shell[MobileShell]
  Shell --> Pager[Pager 橫帶]
  Pager --> Cur[目前窗格]
  Pager --> Nb[隔壁窗格]
  Hook[useSwipePager] --> Pager
  Pure[decideSwipe findScroller] --> Hook
  App --> Pages[各分頁頁面元件]
  Pages --> Cur
  Pages --> Nb
  Iso[隔離的 ReadyRegistry] --> Nb
```

| 元素 | 說明 |
|---|---|
| Pager | 橫帶容器。每個窗格 `flex: 0 0 100%`，自己垂直捲動。帶子用 `transform: translateX` 平移，拖的時候不經過 React 狀態每格更新，直接寫 style |
| 窗格 | 目前窗格正常；隔壁窗格 `inert`、`aria-hidden`，不進 Tab 順序，也不被讀屏 |
| 手勢 | 指標事件（touch 與 pointer）。`touch-action: pan-y` 讓直捲歸瀏覽器、橫拖歸我們 |
| 憑證 | 沒有新增任何憑證，沒有新請求路徑 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/mobile/swipe.ts`（新） | `decideSwipe`、`findScroller`、門檻常數 | A |
| `src/web/mobile/swipe.test.ts`（新） | 純函式測試 | A |
| `src/web/mobile/useSwipePager.ts`（新） | 指標事件與拖動量 | A |
| `src/web/mobile/Pager.tsx`（新） | 橫帶與窗格 | B |
| `src/web/mobile/Pager.test.tsx`（新） | 窗格與換頁測試 | B |
| `src/web/mobile/MobileShell.tsx` | 分頁根路由用 Pager；匯出五個分頁的順序與鄰居 | B |
| `src/web/mobile/mobile.css` | 橫帶、窗格、盡頭細線、`touch-action` | B |
| `src/web/App.tsx` | 把各分頁頁面抽成 `pageForTab`；ready 後把隔壁頁交給外殼 | C |
| `src/web/ready/ReadyRegistry.tsx` | 隔壁窗格用的隔離登記（獨立 context，不影響目前頁的 ready） | C |
| `src/web/mobile/MobileShell.test.tsx` | 加窗格案例 | B |
| `src/web/mobile/PagerPreload.test.tsx`（新） | 預讀與請求預算測試 | C |

`.factory/contract.json` 不改：沒有新的預覽情境。驗證站把視窗設成手機寬度，用觸控模擬拖動。

## 6. Components & Interfaces

### A. 手勢核心 — Full Block（有多個邊界條件，而且 B、C 都靠它）

`decideSwipe(input)` 純函式：

| 輸入 | 說明 |
|---|---|
| `dx`、`dy` | 手指從按下到現在的位移 |
| `elapsedMs`、`velocityX` | 放手時算 |
| `pageWidth` | 一頁寬 |
| `index`、`count` | 目前第幾格、共幾格（5） |

| 階段 | 規則 |
|---|---|
| 方向鎖定 | 位移超過 8px 才判。`abs(dx) > abs(dy)` 鎖橫，否則鎖直；鎖了不再改（R2.1） |
| 鎖橫之後 | 拖動量 = `dx`；在盡頭（`index === 0` 且 `dx > 0`，或 `index === count-1` 且 `dx < 0`）改成 `dx * 0.25`，最多 24px，並回報 `edge: "start" \| "end"`（R3.1、R3.2） |
| 放手 | `abs(dx) > pageWidth / 3`，或 `abs(velocityX) >= 0.5 px/ms` 且方向同拖動方向，就換到隔壁（R1.4、R1.5）；否則 `stay`（R1.6）。盡頭一律 `stay` |

`findScroller(target, dir)`：從按下的元素往上走到窗格，遇到 `<input>`、`<textarea>`、`<select>`、`contenteditable` 回 `"blocked"`（R2.4）；遇到 `scrollWidth > clientWidth` 且該方向還捲得動的區塊（`scrollLeft` 還沒到頭）回 `"inner"`，手勢交給它（R2.2）。已經捲到頭的區塊不算，這時換頁。都沒有回 `"pager"`。

`useSwipePager({ enabled, index, count, onSettle })`：回傳 `{ bind, dragX, edge, dragging }`。`enabled` 為 false 時不收事件（R2.3）。`onSettle(delta)` 的 delta 是 -1、0、+1。

### B. 窗格外殼 — Full Block（碰路由與外殼）

| 項目 | 說明 |
|---|---|
| 啟用條件 | `route.page` 是 `m-line`、`m-home`、`m-done`、`m-specs`、`m-more` 之一（五個分頁根路由）。其他路由（含 `m-task`、`m-spec`、`m-answer`、`m-review`、`m-verify`、`m-learn`、`m-new-task`、`m-dispatch`、`m-spec-view`）不啟用，畫面與現在一樣單頁（R2.3） |
| 分頁順序 | 沿用 `MobileShell` 的 `TABS`：產線、待決定、已完成、更新日誌、更多。匯出 `neighborsOf(tab)` |
| 換頁 | 放手判定換頁，橫帶動畫滑到定位（約 200ms，`prefers-reduced-motion` 時不動畫），結束後 `window.location.hash = 該分頁 href`，分頁列的 `aria-current` 由路由算出，跟著換（R1.7）。按分頁列的格照舊直接換網址（R1.8） |
| 跟著手指 | 拖動量直接寫橫帶的 `transform`，不重畫 React 樹（R1.1） |
| 盡頭 | 邊緣畫一條 2px 的細線（`::after`，顏色用設計規範的警示色，不靠顏色以外也要看得到：細線寬度），放手後隨橫帶彈回（R3.2） |
| 橫向捲軸 | 外層 `overflow: hidden`，窗格寬度 100%，不撐出橫向捲軸（R5.3） |
| 垂直捲動 | 每個窗格自己捲，內容區高度 = 視窗高 − 頂端 − 分頁列。換頁後新頁從它自己的捲動位置開始，不跟舊頁共用 |

隔壁窗格在這一塊先是空殼（有尺寸、沒內容），所以 B 合併後行為與現在一樣，只多了橫帶。

### C. 背景預讀隔壁 — Full Block（碰讀取與登記）

| 項目 | 說明 |
|---|---|
| 何時掛 | 目前這一頁的 `ready` 到了之後，才把左右隔壁分頁的頁面掛進隔壁窗格。在那之前隔壁窗格是空的（R4.1、R4.2） |
| 掛什麼 | App 把現在 `switch (rawRoute.page)` 裡各分頁根路由的那一支抽成 `pageForTab(tab)`，目前窗格與隔壁窗格用同一個函式、同一份 `tasks`、`relations`，所以內容與目前那一頁一模一樣（R1.3、R5.1） |
| 隔離 | 隔壁窗格包一層獨立的 `ReadyRegistry`。裡面的 `ReadyWhen`、`useIsReady` 只認這一層，不會把目前那一頁的 `ready` 提早或延後，也不會把隔壁的讀取畫面、橫幅、通知畫到目前這一頁上（R5.2） |
| 已讀過的 | 掛上過的窗格換頁之後留著不卸載，不重讀。換到新的一頁時，只掛新的左右隔壁裡還沒掛過的（R4.3）。更遠的、從來沒掛過的不掛 |
| 失敗 | 隔壁頁讀失敗，它自己的失敗畫面就在隔壁窗格裡，拖過去看得到原因（R4.4）。不另外畫空白 |
| 只讀 | 隔壁窗格 `inert`：不能按、不能打字。預讀只掛讀取用的頁面，不觸發任何送出動作（R4.5） |
| 已完成頁的關係 | `closedToRead` 現在只看網址。目前頁的隔壁是已完成時，也讀已關任務的關係（等同它是目前頁），讀一次，key 不變就不重讀。只在 ready 之後 |

畫面欄位（4.4）：這一筆不新增畫面欄位。窗格裡畫的都是各分頁現有元件，欄位來源照那些元件不變。

## 7. Data Models

沒有新資料。`Tab`、`Route` 是現有型別。新增的只有 `neighborsOf`、手勢輸入輸出的型別（只在 `swipe.ts` 內）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant P as Pager
  participant S as swipe.ts
  participant A as App
  U->>P: 按下並橫拖
  P->>S: decideSwipe
  S-->>P: 拖動量與盡頭
  P-->>U: 橫帶跟著手指
  U->>P: 放手
  P->>S: decideSwipe 放手
  S-->>P: 換頁或彈回
  P->>A: 換網址
  A-->>P: 路由變，新的目前窗格
  A->>A: 掛新的隔壁窗格
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 拖動時寫 `transform` | 手指移動時每個影格一次，只在拖動中 | 寫一個元素的 style，不重畫 React 樹，不讀版面 |
| 方向鎖定與 `findScroller` | 每次按下一次 | 沿著祖先走一遍讀 `scrollWidth`、`clientWidth`，不在移動中重做 |
| 隔壁窗格掛上 | 換頁時最多兩個，已掛過的跳過 | 各分頁現在本來就會做的讀取：產線、待決定、已完成用 App 已有的 `tasks`，不多打請求；已完成頁讀已關任務關係一次；更新日誌、更多各自進頁時的讀取一次 |

不新增輪詢與計時器。隔壁窗格不啟動自己的輪詢：`polling` 仍只看目前的路由。

預讀的上限：一次換頁最多多掛兩個窗格，整個手機版最多同時掛五個，每個只讀一次。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 方向鎖定 | 單元測試：橫比直大鎖橫，反之鎖直；鎖了之後反方向位移不改鎖；小於 8px 不判（R2.1） |
| 換頁門檻 | 單元測試：剛好三分之一、超過、不到；速度夠快距離不夠換、速度夠快但方向相反不換；不夠回彈（R1.4–R1.6） |
| 盡頭 | 單元測試：第一頁往右、最後一頁往左，不換頁、拖動量被縮小且不超過 24px、回報 `edge`（R3.1、R3.2） |
| 能捲的區塊 | 元件測試：從還捲得動的橫向區塊開始拖，歸它；捲到頭的，歸換頁；從輸入框開始不換頁（R2.2、R2.4） |
| 啟用條件 | 元件測試：五個根路由啟用；`m-task`、`m-spec`、`m-answer`、`m-review`、`m-verify`、`m-learn`、`m-new-task`、`m-dispatch`、`m-spec-view` 不回應拖動（R2.3） |
| 換頁結果 | 元件測試：換頁後網址是新分頁的 href，`aria-current` 在新的一格；按分頁列照舊（R1.7、R1.8） |
| 隔壁已有內容 | 元件測試：目前頁 ready 之前隔壁窗格是空；ready 之後左右隔壁掛上，內容與直接打開那一頁相同（R1.2、R1.3、R4.1） |
| 不拖慢第一次打開 | 元件測試：目前頁 ready 之前沒有隔壁頁的讀取請求（R4.2） |
| 隔離 | 元件測試：隔壁窗格裡的 `ReadyWhen` 沒完成時，目前頁的 `ready` 不被延後；隔壁的讀取畫面不出現在目前窗格（R5.2） |
| 不重讀 | 元件測試：來回換頁，同一個分頁的讀取只發一次（R4.3） |
| 失敗畫面 | 元件測試：隔壁讀取失敗，拖過去看到該頁現有的失敗文字，不是空白（R4.4） |
| 只讀 | 元件測試：預讀期間沒有任何 POST、PUT、DELETE 與 GitHub 寫入呼叫（R4.5） |
| 內容照舊 | 現有各手機頁測試照舊通過；另加：沒有橫向捲軸的樣式斷言（`overflow-x: hidden` 在外層）（R5.1、R5.3） |
| 請求預算 | 測試：目前頁 ready 後，一次換頁在一段時間內 `fetch` 總數不超過寫死的上限（每個新掛窗格最多一次讀取），不隨時間增加；拖動 200 次移動事件，`fetch` 為 0。上限寫死在測試裡，超過就紅 |
| 看得到的手感 | 驗證站證據：視窗 390×844，用觸控模擬錄「慢拖看到隔壁、拖過三分之一換頁、拖不夠彈回、快甩換頁、第一頁往右出細線、待決定上排小分頁上滑只捲小分頁、點進任務頁拖不動」。驗證站證據：這一項要真瀏覽器，不用核取方塊 |

## 10. Integration & Migration Notes

1. A 先合併：只加模組與測試，沒有任何畫面變化。
2. B 合併：外殼多了橫帶，滑動可以換頁，但隔壁是空的，拖過去看到空白窗格。要等 C 才符合「隔壁已有內容」。B 合併到 C 合併之間，功能還不完整，所以 B 與 C 在同一個工作日內接著做；這是已知的中間狀態，不是上線給廠主用的版本。
3. C 合併：隔壁掛上內容，需求完整。

#1685 已關（`deps-1686.md`），不用再等。沒有資料遷移。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | 現在頁面由視窗捲動，改成窗格各自捲動，固定的橫幅、泡泡與「回到最上面」的行為可能受影響 | B 塊先量；固定在窗格外面的東西（頂端、分頁列、通知泡泡）維持在外殼層，不放進窗格 | 窗格內的 sticky 元素參照的捲動容器變了，要在 B 塊逐頁看 |
| 2 | 隔壁窗格掛上的是各分頁頁面元件，元件裡有 `useEffect` 讀取與 `ReadyWhen` 登記；隔離靠獨立的 `ReadyRegistry` | C 塊先確認元件沒有把 `window` 層級的事（例如 `document.title`、全域 listener）放在頁面元件裡；有的話那一件留給目前窗格 | 隔壁頁的副作用跑到目前頁上。第 9 節的隔離測試守它 |
| 3 | 掛過就留著的窗格，在背景一直收 `tasks` 的更新重畫 | 窗格是 `inert`、離開視窗的部分不另外凍結；最多五個，成本是五頁的重畫 | 低階手機上多頁重畫可能變慢。若量到才處理，另開任務 |
| 4 | 門檻 8px、三分之一寬、0.5 px/ms、阻力 0.25、24px 都是我定的起始值 | 寫成 `swipe.ts` 的具名常數，廠主說手感不對只改常數 | 手感要廠主實際在手機上摸過才知道 |
| 5 | `requirements.md` 範圍「不包含」第一條寫「點進去的畫面…可以滑」，與同一份其他處與廠主定案（不能滑）相反 | 設計照定案：不能滑。那一條應是少打「不」 | 只是筆誤；請廠主核准時順手確認 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 畫面隨手指同步移動 | B（橫帶 transform）、A（拖動量） |
| R1.2 拖動中顯示隔壁內容 | C |
| R1.3 隔壁已有內容 | C |
| R1.4 超過三分之一換頁 | A |
| R1.5 速度夠快換頁 | A |
| R1.6 不夠就彈回 | A |
| R1.7 分頁列與網址跟著換 | B |
| R1.8 按分頁列照舊 | B |
| R2.1 直的歸該頁上下捲 | A |
| R2.2 能捲的區塊優先 | A |
| R2.3 點進去的畫面不回應 | B（啟用條件）、A（`enabled`） |
| R2.4 輸入框不換頁 | A |
| R3.1 盡頭不換頁不繞回 | A、B |
| R3.2 盡頭阻力與細線 | A（阻力）、B（細線） |
| R4.1 目前頁讀完才讀隔壁 | C |
| R4.2 不拖慢第一次打開 | C |
| R4.3 換頁後改讀新隔壁、不重讀 | C |
| R4.4 隔壁失敗照現有失敗畫面 | C |
| R4.5 預讀不送改 GitHub 的動作 | C |
| R5.1 各分頁內容照舊 | B、C（同一個 `pageForTab`） |
| R5.2 目前頁的讀取畫面、橫幅、通知照舊 | C（隔離登記） |
| R5.3 無橫向捲軸 | B |

塊都對得到驗收條件，驗收條件也都對得到塊。
