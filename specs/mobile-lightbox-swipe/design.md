# 設計文件 — mobile-lightbox-swipe

## 1. Overview

手機版（視窗寬度 640px 以下）的證據光箱改成用手指操作：不畫上一張、下一張按鈕；證據撐滿寬度；100% 時單指左右滑換張；連點兩下放大到 300%，再連點兩下回 100%；換張時底下縮圖列捲到現在那一張。

手勢判斷寫成不碰畫面的純函式，單獨測。光箱元件只接線。

**不新增 server 路由、不送任何 GitHub 事件、不新增資料。電腦版光箱不動。** 兩指放大上限維持 `ZOOM_MAX = 8`。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 手機版沒有箭頭、證據全寬 | 電腦版任何改動 |
| 100% 時左右滑換張，盡頭不繞回 | 改兩指放大上限 |
| 連點兩下 100% ↔ 300% | 底部分頁的左右滑（#1686） |
| 縮圖列跟著現在選的那一張 | 頁面寬度與證據框線（#1690） |
| 光箱開著時滑動不傳到底部分頁 | 光箱其他按鈕與影片播放列 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 手勢核心 | 新模組 `lightbox-gesture.ts`：`decideSwipe`（單指放手時判換張）、`isDoubleTap`（兩次點擊的時間與距離）、`thumbScrollLeft`（縮圖列要捲到哪）、具名常數。還沒接進光箱，不改任何畫面 | R2.1、R2.2、R2.3、R3.1、R3.2、R4.1 |
| B. 手機版光箱 | `Lightbox.tsx` 與 `updatelog.css`：窄螢幕不畫箭頭、全寬、接上滑動與連點兩下、縮圖列跟著捲、擋下往上傳的手勢 | R1.1–R1.4、R2.1–R2.6、R3.1–R3.5、R4.1–R4.3、R5.1、R5.2 |

依賴順序：A → B，B `--blocked-by` A。

每一塊合併後 CI 綠：A 只加模組與測試，沒人呼叫；B 才改光箱。

## 4. Architecture

```mermaid
flowchart LR
  Pure[lightbox-gesture.ts 純函式] --> Lb[Lightbox.tsx]
  Mq[matchMedia 640px] --> Lb
  Lb --> View[證據顯示區]
  Lb --> Side[縮圖列]
  Lb --> Stop[擋下指標事件往上傳]
  Stop --> Pager[底部分頁滑動 #1686]
```

| 元素 | 說明 |
|---|---|
| 窄螢幕判斷 | `window.matchMedia("(max-width: 640px)")`，跟 CSS 的斷點同一個數字。沒有 `matchMedia`（測試環境）當成電腦版 |
| 手勢 | 現有指標事件（`onPointerDown`／`Move`／`Up`）。顯示區已是 `touch-action: none`，瀏覽器不搶手勢 |
| 擋下往上傳 | 光箱最外層 `.ul-lb` 對指標與觸控事件呼叫 `stopPropagation`。光箱掛在頁面裡面（不是 portal），事件會沿 DOM 往上冒到底部分頁的橫帶；擋在 `.ul-lb` 就到不了 |
| 憑證 | 沒有新增任何憑證，沒有新請求路徑 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/updatelog/lightbox-gesture.ts`（新） | `decideSwipe`、`isDoubleTap`、`thumbScrollLeft`、常數 | A |
| `src/web/updatelog/lightbox-gesture.test.ts`（新） | 純函式測試 | A |
| `src/web/updatelog/Lightbox.tsx` | 窄螢幕分支：不畫箭頭、滑動、連點兩下、縮圖列捲動、擋事件 | B |
| `src/web/updatelog/updatelog.css` | 640px 以下：單欄、證據全寬、縮圖列 | B |
| `src/web/updatelog/Lightbox.test.tsx`（新） | 光箱手機版元件測試 | B |

`.factory/contract.json` 不改：沒有新的預覽情境。驗證站把視窗設成手機寬度，用觸控模擬操作。

## 6. Components & Interfaces

### A. 手勢核心 — Full Block（有邊界條件，而且 B 靠它）

常數（具名，手感不對只改它們）：

| 常數 | 起始值 | 用途 |
|---|---|---|
| `SWIPE_MIN_PX` | 48 | 左右位移超過它才算換張 |
| `DOUBLE_TAP_MS` | 300 | 兩次點擊的間隔上限 |
| `DOUBLE_TAP_PX` | 30 | 兩次點擊的距離上限 |
| `TAP_MAX_PX` | 10 | 按下到放開位移在它以內才算點擊 |
| `DOUBLE_TAP_ZOOM` | 3 | 連點兩下放大到 300% |

`decideSwipe({ dx, dy, zoom, index, count })` 回傳 `-1 | 0 | 1`（上一張、不換、下一張）：

| 條件 | 結果 |
|---|---|
| `zoom > 1` | 0（R2.4：放大時單指是移動圖片） |
| `abs(dx) < SWIPE_MIN_PX`，或 `abs(dx) <= abs(dy)` | 0（直的不算換張） |
| `dx < 0`（向左滑） | `index < count - 1` 回 +1，否則 0（R2.1、R2.3） |
| `dx > 0`（向右滑） | `index > 0` 回 -1，否則 0（R2.2、R2.3） |

`isDoubleTap(prev, next)`：`prev` 與 `next` 是 `{ x, y, t }`；`prev` 為空回 false；`next.t - prev.t <= DOUBLE_TAP_MS` 且兩點距離 `<= DOUBLE_TAP_PX` 才回 true。

`thumbScrollLeft({ itemLeft, itemWidth, viewWidth, current })`：回傳縮圖列的 `scrollLeft`。選的那一張已經完整在可見範圍內就回 `current` 不動；否則讓它置中，並夾在 0 以上（R4.1）。

### B. 手機版光箱 — Full Block（碰手勢與外層事件）

畫面上的每個欄位與來源（4.4）：沒有新欄位。標題、`index + 1 / items.length`、檔名、縮放百分比、縮圖都是現有 `Lightbox` 的 `items`、`index`、`zoom` 與 `EvidenceRef`，不變。

| 項目 | 說明 |
|---|---|
| 箭頭 | 窄螢幕不渲染「上一張」「下一張」兩顆按鈕；電腦版照舊（R1.1、R1.4） |
| 全寬 | 640px 以下 `.ul-st` 改單欄，`.ul-view` 寬度等於視窗；`.ul-xf` 寬 100%，圖片與影片 `width: 100%`、`height: auto`、`max-height: 100%`（R1.2、R1.3） |
| 滑動 | 單指按下記起點，放手時呼叫 `decideSwipe`，結果非 0 就 `go(index + 結果)`。`go` 已會把縮放與位移重設為 100%（R2.5）。兩指（有第二根指頭按下）整段不算換張 |
| 放大後 | `zoom > 1` 時照現有邏輯拖動圖片；`decideSwipe` 回 0，不換張（R2.4、R3.3） |
| 連點兩下 | 放手時若位移在 `TAP_MAX_PX` 內算一次點擊；與上一次點擊 `isDoubleTap` 成立：`zoom === 1` 就 `setZ(DOUBLE_TAP_ZOOM)`，否則 `setZ(1)`（R3.1、R3.2）。放大用現有 `setZ`，上限仍是 `ZOOM_MAX`（R3.4） |
| 影片 | 影片沒有原生控制列、播放列在縮放容器外，點影片本來就不會播放或暫停。連點兩下的處理對影片一樣只縮放，並對該事件呼叫 `preventDefault`（R3.5） |
| 點空白處關閉 | 現在點顯示區空白處（`target === currentTarget`）立刻關閉。窄螢幕改成等 `DOUBLE_TAP_MS` 再關，第二次點擊到了就取消，這樣連點兩下不會關掉光箱。電腦版立刻關，不變 |
| 縮圖列 | `index` 改變時，窄螢幕用 `thumbScrollLeft` 算出值，寫給 `.ul-side` 的 `scrollLeft`；現有 `aria-current` 已標出現在那一張（R4.1、R4.2）。只有一張時照常畫，`thumbScrollLeft` 回 `current`（R4.3） |
| 擋下往上傳 | `.ul-lb` 加 `onPointerDown`／`Move`／`Up`／`Cancel` 與 `onTouchStart`／`Move`／`End` 的 `stopPropagation`。光箱關閉就卸載，分頁滑動自然恢復（R5.1、R5.2）。注意：不呼叫 `preventDefault`，不影響按鈕點擊 |

邊界：`items.length === 0` 時元件現在就回 `null`，不變；`index` 在頭尾時 `decideSwipe` 回 0，維持原張。

## 7. Data Models

沒有新資料。`EvidenceRef` 是現有型別。新增的只有手勢函式的輸入輸出型別（只在 `lightbox-gesture.ts` 內）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant V as 顯示區
  participant G as lightbox-gesture
  participant L as Lightbox
  participant S as 縮圖列
  U->>V: 單指按下、橫滑、放開
  V->>G: decideSwipe
  G-->>L: 下一張
  L->>L: go 並重設縮放
  L->>S: thumbScrollLeft 後捲動
  U->>V: 連點兩下
  V->>G: isDoubleTap
  G-->>L: 是
  L->>L: 100% 放大到 300%，或回 100%
```

被反覆叫的東西（4.6）：

| 塊 | 多久一次 | 一次多少 |
|---|---|---|
| 指標事件處理 | 手指動的時候每個事件一次，只在碰到光箱時 | 讀寫幾個 `ref`，不讀版面 |
| 縮圖列捲動 | 換張時一次 | 讀一個元素的 `offsetLeft`、`offsetWidth`、`clientWidth`，寫一次 `scrollLeft` |
| 點空白處關閉的計時器 | 點空白處時一次，最多一個 | 一個 `setTimeout`，卸載時清掉 |

不新增輪詢，不新增請求。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 滑動判斷 | 單元測試：剛好 48px 與超過、不到；向左 +1、向右 -1；橫位移不大於直位移回 0；`zoom > 1` 回 0；第一張向右、最後一張向左回 0（R2.1–R2.4） |
| 連點兩下判斷 | 單元測試：300ms 內且 30px 內成立；時間或距離超過不成立；沒有上一次不成立 |
| 縮圖捲動位置 | 單元測試：已在範圍內不動；在右邊外、左邊外、第一張（夾在 0）、只有一張（R4.1、R4.3） |
| 窄螢幕沒有箭頭 | 元件測試：模擬 `matchMedia` 命中，找不到「上一張」「下一張」；沒命中時找得到（R1.1、R1.4） |
| 換張與重設 | 元件測試：窄螢幕滑一次，標題的「N / M」變了，縮放顯示回 100%；盡頭滑不動（R2.1–R2.3、R2.5） |
| 放大後不換張 | 元件測試：連點兩下到 300% 後單指橫滑，不換張，圖片位移改變（R2.4、R3.3） |
| 連點兩下 | 元件測試：連點兩下顯示 300%，再連點兩下顯示 100%；兩指放大不超過 800%；窄螢幕連點空白處兩下光箱不關、單點一下等計時後關（R3.1、R3.2、R3.4） |
| 影片 | 元件測試：影片證據連點兩下縮放，影片的 `play` 沒被呼叫（R3.5） |
| 縮圖列跟著動 | 元件測試：換張後 `.ul-side` 的 `scrollLeft` 照 `thumbScrollLeft` 的值，現在那一張 `aria-current` 為 true（R4.1、R4.2） |
| 擋下往上傳 | 元件測試：把光箱放進一個掛了指標事件監聽的外層，光箱裡滑動時外層收不到；關閉光箱後收得到（R5.1、R5.2） |
| 請求預算 | 測試：一次滑動加一次連點兩下，期間 `fetch` 為 0、`setTimeout` 同時最多一個。上限寫死在測試裡，超過就紅 |
| 全寬的樣式 | 樣式斷言：640px 以下 `.ul-st` 單欄、`.ul-xf` 寬 100%（R1.2、R1.3） |
| 看得到的手感 | 驗證站證據：視窗 390×844，錄「左右滑換張且縮圖列跟著捲、盡頭滑不動、連點兩下放大再回來、放大後單指移動、影片連點兩下、電腦寬度仍有箭頭」。驗證站證據：這一項要真瀏覽器，不用核取方塊 |

## 10. Integration & Migration Notes

1. A 先合併：只加模組與測試，畫面沒有變化。
2. B 合併：手機版光箱改變。#1690 已合併，同一個樣式檔不衝突。

#1686 的底部分頁滑動靠指標事件，B 擋在 `.ul-lb`；兩邊誰先上線都能獨立運作（#1686 還沒上線時，擋事件沒有副作用）。沒有資料遷移。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | 48px、300ms、30px、10px 都是我定的起始值 | 寫成具名常數，廠主說手感不對只改常數 | 手感要廠主在手機上摸過才知道 |
| 2 | 窄螢幕點空白處關閉改成延後 300ms | 保留關閉行為，只多一個計時器；卸載時清掉 | 空白處點一下關閉會慢 0.3 秒 |
| 3 | 換張沒有跟手動畫，放手才換 | 廠主只說「左右滑切換」，沒有要跟手 | 若要跟手滑動，是另一筆任務 |
| 4 | 擋事件擋的是 React 合成事件 | #1686 的 `useSwipePager` 以 `bind` 接 React 事件（見該份設計）；若它改成原生監聽，B 要改擋原生事件 | 兩份規格互相假設，驗證站證據錄「光箱開著滑只換證據」 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 手機版不畫箭頭 | B（箭頭） |
| R1.2 顯示區寬度等於視窗 | B（全寬） |
| R1.3 圖片影片撐滿寬 | B（全寬） |
| R1.4 電腦版照舊畫箭頭 | B（箭頭） |
| R2.1 向左滑下一張 | A（`decideSwipe`）、B（滑動） |
| R2.2 向右滑上一張 | A、B |
| R2.3 盡頭維持原張 | A、B |
| R2.4 放大時不換張 | A、B（放大後） |
| R2.5 換張重設縮放 | B（滑動，沿用 `go`） |
| R2.6 光箱開著只換證據 | B（擋下往上傳） |
| R3.1 連點兩下放大到 300% | A（`isDoubleTap`、`DOUBLE_TAP_ZOOM`）、B（連點兩下） |
| R3.2 再連點兩下回 100% | A、B |
| R3.3 放大時單指移動圖片 | B（放大後） |
| R3.4 兩指上限 800% | B（連點兩下，沿用 `ZOOM_MAX`） |
| R3.5 影片只縮放 | B（影片） |
| R4.1 縮圖列捲到現在那一張 | A（`thumbScrollLeft`）、B（縮圖列） |
| R4.2 標出現在那一張 | B（縮圖列，沿用 `aria-current`） |
| R4.3 只有一張不出錯 | A、B |
| R5.1 光箱開著擋下滑動 | B（擋下往上傳） |
| R5.2 關閉後分頁恢復 | B（擋下往上傳） |

塊都對得到驗收條件，驗收條件也都對得到塊。
