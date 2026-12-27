# 設計文件 — lightbox-phone-landscape

## 1. Overview

改的是同一個光箱 `src/web/updatelog/Lightbox.tsx`。驗證站、更新日誌、文章三處都用它，改一次三處一起變。

做四件事：手機轉橫轉直時光箱不被拆掉、手機改用手勢並拿掉按鈕、橫向版面、轉橫按鈕與播放時自動轉橫。

只改前端。不改 server、不改標註的資料格式、不改送出的內容、不加套件、不改初始資料。版面與手勢照 `docs/design/lightbox-rework/` 第六節與 `mock.html`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機版光箱的手勢、橫向版面、轉橫 | 電腦版光箱的版面與操作 |
| 光箱開著時，控制台不在手機版與電腦版之間切換 | 控制台其他頁的橫向版面 |
| 光箱自己轉 90 度 | 叫手機轉方向。iPhone 不准 |
| 沿用 #2957 做好的紅框、改字、繼續標註、紅線 | 改標註的操作本身 |

## 3. Boundary Commitments

依序做，前一個合併了才做下一個。四個都改 `Lightbox.tsx`，並行會衝突。

| 順序 | Boundary | 一句話 | 深度 | 等誰 |
|---|---|---|---|---|
| 1 | 轉向不拆光箱 | 判定直向、橫向、電腦三種版面；光箱開著時不換外殼 | Full Block | 無 |
| 2 | 手機手勢 | 點一下、點兩下，拿掉按鈕與縮圖列 | Full Block | 1，用它的版面判定 |
| 3 | 橫向版面 | 撐滿高度、淡出、列表、輸入框在右上角 | Summary Only | 2，按鈕先拿掉才排得下 |
| 4 | 轉橫按鈕與自動轉橫 | 光箱自己轉 90 度 | Full Block | 3，轉過去用的就是橫向版面 |

每一個合併之後產品都能用。1 之後，真的轉橫時是手機的光箱，但版面還是上下排。

## 4. Architecture

```mermaid
flowchart TB
  W[視窗大小與手指] --> V[版面判定]
  V --> L[Lightbox]
  L --> H[版面鎖]
  H --> S[控制台外殼]
  L --> T[點擊判定]
  L --> F[淡出]
  L --> U[轉向換算]
  U --> ML[紅框層]
  U --> SB[播放列]
```

| 節點 | 是什麼 |
|---|---|
| 版面判定 | 新的 `useLightboxView`，回 `desk`、`upright`、`landscape` |
| 版面鎖 | `useIsMobile.ts` 的新函式 `holdLayout` |
| 控制台外殼 | `App.tsx` 照 `useIsMobile` 選手機版或電腦版。程式不改 |
| 點擊判定 | 新的 `taps.ts` |
| 淡出 | 新的 `useIdleFade` |
| 轉向換算 | 新的 `turn.ts` |

兩條全部 Boundary 都要守的：

1. **換版面只換樣式，不搬元素。** `video`、紅框層、標註列表、輸入框在 `upright` 與 `landscape` 之間、自己轉橫前後，都是同一個 DOM 元素。搬了的話影片從頭來、游標掉出輸入框、鍵盤收起。
2. **手機版光箱的樣式看屬性，不看 `@media`。** 光箱根元素帶 `data-view`（`desk`、`upright`、`wide`）。自己轉橫時實體寬度還是 640 以下，`@media` 的規則照樣成立，`wide` 的規則要蓋得過它。

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/updatelog/Lightbox.tsx` | 改 | 1 到 4 |
| `src/web/updatelog/Lightbox.module.css` | 改 | 1 到 4 |
| `src/web/useIsMobile.ts` | 改：加版面鎖 | 1 |
| `src/web/updatelog/useLightboxView.ts` | 新增 | 1 |
| `src/web/updatelog/LbButton.tsx` | 改：手機版光箱不掛提示 | 1 |
| `src/web/updatelog/updatelog.css` | 改 | 2、3 |
| `src/web/updatelog/lightbox-gesture.ts` | 改：兩次點擊的間隔 | 2 |
| `src/web/updatelog/taps.ts` | 新增 | 2 |
| `src/web/updatelog/TapFlash.tsx` | 新增：畫面中間與左右的短暫圖示與秒數 | 2 |
| `src/web/updatelog/TapFlash.module.css` | 新增 | 2 |
| `src/web/updatelog/useIdleFade.ts` | 新增 | 3 |
| `src/web/updatelog/LightboxHint.module.css` | 改：橫向時往下讓開標題 | 3 |
| `src/web/updatelog/SeekBar.module.css` | 改 | 3、4 |
| `src/web/media-annotate/MarkCard.tsx` | 改：加「右上角」這個位置 | 3、4 |
| `src/web/media-annotate/MarkCard.module.css` | 改 | 3 |
| `src/web/media-annotate/MarkList.tsx` | 改：把位置傳給打開的那一則 | 3 |
| `src/web/media-annotate/MarkLayer.tsx` | 改：回報拖框中、照轉向換算 | 3、4 |
| `src/web/icons/index.ts` | 改：加標註列表與轉橫兩個圖示名稱 | 3、4 |
| `src/web/updatelog/turn.ts` | 新增 | 4 |
| `src/web/updatelog/SeekBar.tsx` | 改：自己轉橫時的拖曳 | 4 |

測試跟著改。

| 會動到的測試 | 為什麼 |
|---|---|
| `src/web/updatelog/Lightbox*.test.tsx`、`Filmstrip.test.tsx`、`lightbox-gesture.test.ts` | 窄螢幕沒有按鈕與縮圖列了，點空白不關，點擊間隔變了 |
| `src/web/useIsMobile.test.tsx` | 加版面鎖 |
| `src/web/media-annotate/` 底下的測試、`src/web/task/stations/VerifyThumbs.test.tsx` | 手機的操作換了 |

`.factory/contract.json` 不改。需要的情境都已經登記，直向與橫向是換瀏覽器的視窗大小。

## 6. Components & Interfaces

### 6.1 轉向不拆光箱（Full Block）

**版面判定。**

```ts
type LightboxView = "desk" | "upright" | "landscape";
useLightboxView(): LightboxView
```

依序判，第一個成立的算數。

| 值 | 條件 | 需求的詞 |
|---|---|---|
| `landscape` | `(pointer: coarse)`，`innerWidth` 大於 `innerHeight`，`innerHeight` 500 以下 | 真的轉橫 |
| `upright` | `(max-width: 640px)` | 手機直拿 |
| `desk` | 其他 | 電腦版光箱 |

| 情況 | 行為 |
|---|---|
| 游標在輸入框裡，視窗只有高度變 | 不重判。那是鍵盤 |
| `innerWidth` 小於 2 | 不重判。整頁截圖造成的 |
| 寬度有變 | 重判 |

`Lightbox` 裡現在的兩個旗標 `mobile`（`useIsMobile`）與 `narrow` 都換成一個 `phone`，值是 `view !== "desk"`。換張手勢、箭頭、縮圖列、紅框最小尺寸、長按寫字、提示字、回上一頁關光箱全部看它。原因：手機橫拿時控制台是電腦版，`useIsMobile` 是假，光箱照樣要是手機版。

`LbButton` 在手機版光箱裡不掛提示。光箱用一個 React context 傳下去。

光箱根元素加 `data-view`。手機版光箱的圖與操作只有一欄，照屬性寫，不靠 640 的 `@media`。真的轉橫時寬度超過 640，不寫的話圖會掉進電腦版給箭頭的那一欄。

**版面鎖。**

```ts
holdLayout(): () => void   // 回傳放開的函式
```

`Lightbox` 掛上時叫，卸下時放開。只在 `(pointer: coarse)` 時有作用，電腦視窗縮放照舊。

| 時候 | `useIsMobile` 回什麼 |
|---|---|
| 有光箱開著 | 打開那一刻的值 |
| 全部關掉，現在算出來的值跟鎖住的一樣 | 解鎖，照常 |
| 全部關掉，不一樣（手機還沒轉回來） | 照舊回鎖住的值。轉回來那一次解鎖 |
| 廠主按「電腦版」（`preferDesktop`） | 解鎖 |

第三列是為了 Requirement 10 第 6 條：手機橫著關掉光箱，馬上換成電腦版的話，手機的網址在電腦版外殼上是首頁。

所有 `useIsMobile` 的呼叫端讀同一個鎖，包括鎖住之後才掛上的。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 版面 | `useLightboxView` |

### 6.2 手機手勢（Full Block）

以下只在 `phone` 時成立。

**拿掉的。** 播放按鈕、縮小、百分比、放大、還原大小、分隔線、縮圖列與它的開關、換張箭頭、加標註。圖片與流程圖整個底部那一列不畫。錄影那一列只剩 `SeekBar` 與時間。`Filmstrip` 不畫，讀錄影長度的請求在手機上跟著沒有。

**點擊判定。** `taps.ts` 是純邏輯，寫法同 `createLongPress`。

```ts
TAP_WAIT_MS = 260; CHAIN_MS = 600; SKIP_SECONDS = 3;
createVideoTaps(opts: {
  onSingle(): void;
  onSkip(side: -1 | 1, total: number): void;   // total 是這一串累積幾秒
}): { tap(side: -1 | 1): void; cancel(): void }
```

| 事件 | 結果 |
|---|---|
| 第一次點 | 等 260ms，沒有第二次就 `onSingle` |
| 260ms 內同一邊又點 | 取消 `onSingle`，`onSkip` 3 秒 |
| 上一次跳之後 600ms 內同一邊再點 | 再 `onSkip`，累積加 3 |
| 換邊點 | 丟掉前面那一串，當第一次點 |
| 換張、關掉、開始拖、第二指落下 | `cancel()` |

左右看落點在圖那一格的左半或右半。跳的時間夾在 0 與 `duration` 之間。

圖片與流程圖沿用現在的 `isDoubleTap`，`DOUBLE_TAP_MS` 改 260。這個常數只有手機的手勢在用。

**哪一下算點影片。**

| 這一下 | 算嗎 |
|---|---|
| 一指、位移 10px 以下、落在影片或旁邊的黑色區域 | 算 |
| 落在紅框上 | 不算，照舊打開那一則 |
| 有第二指、長按到了、拖過 | 不算 |
| 虛線框或輸入框開著 | 不算，點一下與點兩下都不做事 |

**`onSingle` 做什麼。** 正在繼續標註就叫 `finish()`。否則叫現有的 `togglePlay`。

**點空白。** `phone` 時 `onViewClick` 不叫 `onClose`。圖片點一下收起打開的那一則。錄影點一下只管播放，打開的那一則留著。

**畫面上的東西。**

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 中間的大播放圖示 | 這一張是錄影、這次打開還沒觸發過 `play` 事件、沒有虛線框。新的：`Lightbox` 記一個「播過的第幾張」 |
| 切換後的短暫圖示 | `video.paused` |
| 「+6 秒」「−3 秒」與在哪一邊 | `onSkip` 的 `side` 與 `total` |
| 提示「標註中，點影片就停在這裡」 | 現有 `rec.live`，字換掉 #2957 暫寫的那一句 |
| 播放列、時間、紅線 | 現有 `VideoBar` 與 `SeekBar` |
| 播放列下面的標註列表 | 現有 `MarkList` |

放大不改：`ZOOM_MAX` 8、點兩下 300%、換張回 100%、放大時單指拖畫面、雙指縮放。

### 6.3 橫向版面（Summary Only）

`data-view="wide"` 時（這一步只有真的轉橫）：圖與錄影等比放到最大，元素的外框等於看到的圖，紅框層才對得齊。標題與底部那一列疊在圖上，只有按鈕與播放列吃手指。標註列表收著，底部右下角一顆圖示按鈕打開，列表在右邊 270px，圖往左讓開。收著時列表只是不顯示，元素還在。

打開光箱時列表收著，換張與轉向都不重置。

`useIdleFade(active, blocked)`：2.5 秒沒有 `pointerdown`、`pointermove`、`keydown` 回真，聽在 `document` 的 capture 階段。`blocked` 是虛線框或輸入框開著。淡出時標題與底部那一列看不到也按不到。拖紅框、畫框時立刻藏起，不等 2.5 秒；`MarkLayer` 多一個回報拖曳開始與結束的 prop。

`MarkCard` 多一個位置 `corner`（右上角）。真的轉橫時：新增的輸入框與打開的圖片標註用它。列表裡那一則點進文字之後也換成它，直到那一則收起。位置只換樣式，輸入框是同一個元素。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 列表按鈕出不出現 | 開了標註、這一張是錄影、`vmarks.length` 大於 0 |
| 列表開著嗎 | **新的** `Lightbox` 狀態 `listOpen` |
| 淡出了嗎 | `useIdleFade` |
| 列表、輸入框的內容 | 現有 `MarkList`、`MarkCard` |

按鈕圖示 `List`，字是「標註列表」「收起標註列表」。

### 6.4 轉橫按鈕與自動轉橫（Full Block）

**狀態。** 都在 `Lightbox` 裡，關掉就丟。

| 名稱 | 意思 |
|---|---|
| `turnWant` | 廠主要橫向 |
| `noAuto` | 這次打開已經自己按過轉回直向 |
| `editing` | 打開的那一則，廠主點進了文字，還沒收起 |

推出來的：

```ts
typing = card?.mode === "new" || editing
turned = view === "upright" && turnWant && !typing   // 自己轉橫
wide   = view === "landscape" || turned              // 橫向版面
```

| 事件 | 改什麼 |
|---|---|
| 按轉橫按鈕（直向） | `turnWant` 真 |
| 按轉回直向 | `turnWant` 假，`noAuto` 真 |
| `view` 變成 `landscape` | `turnWant` 假。轉回直拿就是直向版面 |
| 打字框得到焦點 | `editing` 真 |
| 打開的那一則收起或換一則 | `editing` 假 |
| 換張 | `turnWant`、`noAuto` 都不動 |

**自動轉橫。** 只在點一下讓暫停的錄影開始播時判。下面全部成立才設 `turnWant`：

| 條件 |
|---|
| `view` 是 `upright` |
| `noAuto` 是假 |
| `videoWidth` 不小於 `videoHeight`。還讀不到寬高就不轉 |

「繼續標註」走 `resume()`，不走這一條。暫停不改 `turnWant`。

**怎麼轉。** 只用 CSS：

```
position: fixed; left: 100dvw; top: 0;
width: 100dvh; height: 100dvw;
transform-origin: 0 0; transform: rotate(90deg);
```

標題那一邊在手機右側。`dvh`、`dvw` 不支援時退回 `vh`、`vw`。

**座標換算。** `turn.ts` 兩個純函式，`vw` 是 `innerWidth`：

```ts
localPoint(p, turned, vw)  // turned ? { x: p.y, y: vw - p.x } : p
localBox(b, turned, vw)    // turned ? { left: b.top, top: vw - b.left - b.width, width: b.height, height: b.width } : b
```

手指座標在進來的地方換一次，之後裡面全部是光箱自己的座標。

| 哪裡 | 換什麼 |
|---|---|
| `Lightbox` 的 `onDown`、`onMove`、`onUp` | `clientX`、`clientY`：滑動換張、拖畫面、左右半邊、長按、畫框 |
| `natPt`、`minBox` | `getBoundingClientRect` |
| `MarkLayer` 的 `bounds`、`nat`、拖框與拖角 | 兩者。`within` 兩邊都是螢幕座標，不換 |
| `SeekBar` 的拖曳 | 見下 |

兩指距離、位移長度、長按門檻不受轉向影響，不換。

**播放列。** Mantine 的 `Slider` 只認螢幕的左右。`turned` 時它只畫、不吃手指，上面蓋一層自己的拖曳面，位置用 `(clientY - rect.top) / rect.height` 算。紅線照舊在最上層點得到。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 轉橫按鈕出不出現 | `view === "upright"`。放在標題列、關閉的左邊 |
| 按鈕的字 | `turned`：「轉回直向」，否則「轉成橫向」 |
| 圖示 | `DeviceMobileRotated` |
| 錄影的高寬 | `video.videoWidth`、`video.videoHeight` |

打字中按轉橫按鈕不做事。

## 7. Data Models

不改。`MediaAnnotation`、草稿的鍵與外層都一樣。

新的狀態全部只在記憶體：版面鎖、播過的第幾張、`listOpen`、`turnWant`、`noAuto`、`editing`。

## 8. System Flows

直向點影片：

```mermaid
sequenceDiagram
  participant O as 廠主
  participant L as 光箱
  participant T as 點擊判定
  participant V as video
  O->>L: 點一下
  L->>T: tap
  T-->>L: 260ms 後 onSingle
  L->>V: play
  L->>L: turnWant 真
```

| 順序 | 說明 |
|---|---|
| 1 | 手指事件換算座標，判出左右半邊 |
| 2 | 等 260ms 確認不是點兩下 |
| 3 | 播放。`video` 元素不動，只換光箱的樣式 |

會被反覆叫的東西：

| 什麼 | 多久一次 | 一次做多少事 |
|---|---|---|
| 淡出計時器重設 | 手指移動時每秒約 60 次 | 清一個計時器、設一個。淡出與否變了才重畫 |
| 版面判定 | 視窗大小每變一次 | 讀兩個數字、兩個 media query |
| 版面鎖 | 光箱開關各一次 | 改兩個變數 |

沒有新的請求，沒有新的輪詢。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 版面判定三種值與鍵盤那一列 | 改 `innerWidth`、`innerHeight`、假的 `matchMedia` |
| 版面鎖表的四列 | `useIsMobile.test.tsx`。非觸控時沒有作用 |
| 轉向前後 `video` 是同一個元素，張數、時間、倍率、寫到一半的字都在 | 元件測試 |
| 點擊判定表的每一列 | 假的計時器 |
| 虛線框開著時點影片不播 | 元件測試 |
| 手機版沒有表上那幾顆按鈕與縮圖列；電腦版一樣不少 | 元件測試 |
| 淡出、碰一下回來、虛線框開著不淡出 | 假的計時器 |
| **預算：淡出計時器** | 送 100 次 `pointermove`，待觸發的計時器最多一個 |
| 轉向換算 | `turn.ts` 單元測試，四個角 |
| 自己轉橫時的滑動、左右半邊、拖框方向 | 元件測試送螢幕座標 |
| 自動轉橫的三種例外 | 元件測試。直的錄影用假的 `videoWidth`、`videoHeight` |
| 守門 | `icons/guard`、`noDefaultControls`、`colorGuard` |

驗證站用既有的三條預覽情境錄，瀏覽器開觸控（`hasTouch`）：直向 390 × 844、按鈕轉橫、真的轉橫 844 × 390。轉橫轉直不丟是同一個分頁改視窗大小。證據要寫明沒有在真的手機上試。

初始資料裡沒有直的錄影，那一條例外只由測試驗。

## 10. Integration & Migration Notes

照第 3 節的順序一個一個合併，每一個合併就上線。沒有資料要搬，沒有 server 要改。退回任何一個，已經存的草稿照樣讀得到。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 關掉光箱時手機還沒轉回來，版面停在打開時那一種 | 直拿打開、橫拿關掉：橫著看到手機版。橫拿打開、直拿關掉：直拿看到電腦版。兩者都是轉回去就恢復。這是為了停在原來那一頁 |
| 260ms 之後才叫 `play()`，iPhone 可能不准 | 預覽驗不到。上線後廠主在手機點一次。不准的話要改成先播、判出點兩下再停回去 |
| 轉過的光箱裡，列表的手指捲動方向 | 瀏覽器照轉過的方向捲是預期行為，預覽只有模擬的觸控 |
| 自己轉橫時點進文字，版面在鍵盤出來的同時轉回直向 | iPhone 可能把畫面捲偏。預覽驗不到 |
| 6.4 說 `Slider` 只認螢幕的左右，是推測，沒讀過套件原始碼 | 實作時先確認。它本來就照轉向算的話，拖曳面不用做 |
| 寬 640 以下的電腦視窗也是手機版光箱，按鈕跟著沒有 | 照需求的詞「手機直拿」。滑鼠點兩下、點一下照樣能用 |

沒有要廠主回答的事。

## 12. Requirements Traceability

| 需求 | 驗收條件 | Boundary |
|---|---|---|
| 1 | 1 到 10 | 2 |
| 2 | 1 到 6 | 2 |
| 3 | 1 到 8 | 2 |
| 4 | 1 到 6 | 2 |
| 5 | 1 到 6 | 3 |
| 5 | 7 | 1（判定）、3（版面） |
| 6 | 1 | 3、4（轉過的座標） |
| 6 | 2 到 8 | 3 |
| 7 | 1 到 8 | 4 |
| 8 | 1 到 5 | 4 |
| 9 | 1 到 3 | 4 |
| 9 | 4、5 | 1 |
| 10 | 1 到 5 | 1（手機轉）、4（按鈕轉） |
| 10 | 6 | 1 |
| 11 | 1 | 1 到 4（三處是同一個元件） |
| 11 | 2、3 | 1 |
| 11 | 4 | 1 到 4 |
