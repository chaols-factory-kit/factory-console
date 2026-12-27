# 設計文件 — lightbox-rework

## 1. Overview

改的是同一個光箱 `src/web/updatelog/Lightbox.tsx` 與它底下的標註零件 `src/web/media-annotate/`。驗證站、更新日誌、文章三處都用它，改一次三處一起變。

做六件事：按鈕換成圖示並收在底部一列、縮圖列移到最下面、打開標註直接改字、用「繼續標註」標一段時間、先調紅框再寫字、紅線併進播放列。

只改前端。不改 server、不改標註的資料格式、不改送出的內容、不加套件。版面與手勢照 `docs/design/lightbox-rework/` 第一到第五節。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三處的光箱一起改，電腦與手機都改 | 手機點影片播放、點兩下快轉、轉橫、拿掉縮圖列與播放按鈕（#2958） |
| 打字就存、停止標註才存結尾 | 改 `MediaAnnotation` 的欄位 |
| 預覽情境登記進 `contract.json` | 改初始資料。現有的已經夠用 |
| 新樣式寫在 `*.module.css` | 把整份 `updatelog.css` 搬家。只搬改到的那幾塊 |

## 3. Boundary Commitments

依序做，前一個合併了才做下一個。六個都改 `Lightbox.tsx`，並行會衝突。

| 順序 | Boundary | 一句話 | 深度 | 等誰 |
|---|---|---|---|---|
| 1 | 按鈕與底部一列 | 圖示按鈕、底部那一列、空白鍵與鍵盤 | Summary Only | 無 |
| 2 | 縮圖列 | 移到最下面、不寫檔名、可收起 | Summary Only | 1，用它的圖示按鈕 |
| 3 | 打開直接改字 | 拿掉「修改」，打字就存 | Full Block | 2 |
| 4 | 連續標註 | 繼續標註、取消連續、拿掉拖紅點 | Full Block | 3，按鈕放在打開的那一則裡 |
| 5 | 先框再寫 | 虛線紅框、雙擊或長按才寫字、最小尺寸 | Full Block | 4，沿用提示那一條，加框時要停住正在標的那一則 |
| 6 | 紅線併進播放列 | 時間軸併進播放列 | Summary Only | 5。要等 4 拿掉拖紅點 |

每一個合併之後產品都能用。6 之前，電腦與手機的播放列下面還有原本那一條時間軸。

## 4. Architecture

```mermaid
flowchart TB
  A[三處入口] --> L[Lightbox]
  L --> C[圖示按鈕]
  L --> K[鍵盤]
  L --> F[縮圖列]
  L --> S[播放列與紅線]
  L --> M[標註狀態]
  M --> D[瀏覽器裡的草稿]
  L --> R[連續標註]
  R --> M
  R --> V[video 元素]
```

| 節點 | 是什麼 |
|---|---|
| 三處入口 | `VerifyThumbs`、`UpdateLog` 與 `UpdateLogDetail`、`ArticleMedia`。介面不變 |
| 標註狀態 | `useMediaMarks`。畫面上開著哪一張卡、寫草稿 |
| 瀏覽器裡的草稿 | `article-annotate/store.ts`。不改 |
| 連續標註 | 新的 `useRangeRecording` |

兩個既有的旗標照舊分工。版面照 `narrow`（跟 CSS 的 640 同一個斷點）。手勢、提示字、有沒有「加標註」按鈕照 `mobile`（`useIsMobile`）。

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/updatelog/Lightbox.tsx` | 改 | 1 到 6 |
| `src/web/updatelog/updatelog.css` | 改：拿掉搬走的規則 | 1、2、4、5、6 |
| `src/web/updatelog/LbButton.tsx` | 新增 | 1 |
| `src/web/updatelog/LbButton.module.css` | 新增 | 1 |
| `src/web/updatelog/Lightbox.module.css` | 新增：版面格線與底部一列 | 1、2 |
| `src/web/updatelog/useLightboxKeys.ts` | 新增 | 1、4、5 |
| `src/web/icons/index.ts` | 改：加圖示名稱 | 1、2、3、4 |
| `.factory/contract.json` | 改：`preview.scenarios` 加兩條 | 1 |
| `src/web/updatelog/Filmstrip.tsx` | 新增 | 2 |
| `src/web/updatelog/Filmstrip.module.css` | 新增 | 2 |
| `src/web/media-annotate/useMarkCounts.ts` | 新增 | 2 |
| `src/web/media-annotate/useMediaMarks.ts` | 改 | 3、4、5 |
| `src/web/media-annotate/MarkCard.tsx` | 改 | 3、4、5 |
| `src/web/media-annotate/MarkCard.module.css` | 改 | 3、5 |
| `src/web/media-annotate/MarkList.tsx` | 改 | 3、4 |
| `src/web/media-annotate/anchor.ts` | 新增：卡片放在框旁邊的位置 | 3、5 |
| `src/web/media-annotate/useRangeRecording.ts` | 新增 | 4 |
| `src/web/media-annotate/geometry.ts` | 改：畫面用的時間寫法、最小尺寸 | 4、5 |
| `src/web/media-annotate/Timeline.tsx` | 4 拿掉拖紅點，6 刪掉整個檔 | 4、6 |
| `src/web/updatelog/LightboxHint.tsx` | 新增：畫面上方的提示 | 4、5 |
| `src/web/updatelog/LightboxHint.module.css` | 新增 | 4 |
| `src/web/media-annotate/MarkLayer.tsx` | 改 | 5 |
| `src/web/updatelog/SeekBar.tsx` | 新增 | 6 |
| `src/web/updatelog/SeekBar.module.css` | 新增 | 6 |

測試跟著改。現有測試用 class 名稱找元素，也有用檔名認縮圖的，改到的那幾支換成 `role` 或 `data-*`。

| 會動到的測試 | 為什麼 |
|---|---|
| `src/web/updatelog/Lightbox*.test.tsx`、`UpdateLog.test.tsx` | 按鈕沒有字了、版面換了 |
| `src/web/article-lightbox/ArticleMedia.test.tsx`、`pullSource.test.tsx` | 用縮圖列的檔名認順序 |
| `src/web/mobile/MobileSpecs.test.tsx` | 讀 `updatelog.css` 裡縮圖列的規則 |
| `src/web/media-annotate/` 底下的測試、`src/web/task/stations/VerifyThumbs.test.tsx` | 標註的操作方式換了 |

## 6. Components & Interfaces

### 6.1 按鈕與底部一列（Summary Only）

`LbButton` 是光箱裡唯一的圖示按鈕。它收圖示、一句字、`onClick`、`disabled`、`pressed`。字同時當 `aria-label` 與 Mantine `Tooltip` 的內容。`mobile` 時不掛提示。提示要蓋得過光箱（光箱的 `z-index` 是 1000），停用的按鈕也要有提示。手機按鈕 44 × 44，電腦 38 × 38。

電腦的底部一列是自己一個格線列，不蓋住圖。錄影依序放播放、播放列、時間、縮小、百分比、放大、還原大小（放大了才有）、加標註。圖片與流程圖只放縮放與加標註，置中。縮圖列開關由 2 接在最後面。「縮小」在 100% 時停用，照原稿。

手機的底部一列可以換行。播放按鈕與縮放按鈕照舊在。圖片也照舊有這一列。

電腦版標註列表放右邊，手機版放在播放列下面、縮圖列上面。

`useLightboxKeys` 取代現在那一個 `keydown` 監聽，掛在 `document` 的 capture 階段。游標在輸入框裡時，空白與左右鍵一律不管。顯示錄影時，空白鍵只切換播放，`keydown` 與 `keyup` 都擋掉預設動作，焦點在按鈕上也不會按到它。`repeat` 的不算。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 標題、第幾張、總數 | `Lightbox` 的 `title`、`index`、`items.length` |
| 播放或暫停、目前時間、總長 | 現有 `VideoBar` 讀的 `video.paused`、`currentTime`、`duration` |
| 百分比 | `Lightbox` 的 `zoom` |
| 有沒有「加標註」 | 現有的 `an`、`mobile`、圖的原始尺寸 |

登記兩條預覽情境：

| `name` | `how` |
|---|---|
| 光箱：驗證站的截圖與錄影，可加標註 | seed 模式，開 `#/task/110/verify`（手機 `#/m/task/110` 再點驗證站），點縮圖。PR #203 有一張截圖與一支 17 秒、畫面寫著第幾秒的錄影。標註存在瀏覽器裡 |
| 光箱：很多張的縮圖列，沒有標註 | seed 模式，開 `#/update-log`，找 #9033 那一則（八張截圖加一支錄影）點縮圖 |

### 6.2 縮圖列（Summary Only）

`Filmstrip` 取代右側的縮圖欄。三處都在最下面，橫向自己捲，換張時捲到目前那一張。只畫圖，不寫檔名。圖下方那一行檔名（`.ul-cap`）一起拿掉。

收起與展開是 `Lightbox` 裡的一個狀態，預設展開。換張不重置，關掉光箱就丟掉。手機沒有開關，一律顯示。只有一張（`hideSingle`）時縮圖列與開關都不畫。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 縮圖 | `LightboxItem`：圖片用 `evidenceSrc`，流程圖用 `src`，錄影用 `EvidenceRef.poster`，沒有就灰底 |
| 是不是錄影 | `LightboxItem.kind` |
| 錄影長度 | **新的**。藏起來的 `video`（`preload="metadata"`）讀 `duration`，讀到或讀失敗就拿掉。結果記在 `Lightbox`，用第幾張當鍵。讀不到或不是有限的數字，只畫播放記號 |
| 幾則標註 | **新的** `useMarkCounts(task, items)`：照每一張的 `pull` 讀草稿，數 `file` 等於 `name` 的。沒開標註就不讀 |
| 第幾張（讀螢幕用） | 在 `items` 裡的位置 |

### 6.3 打開直接改字（Full Block）

**狀態。** `useMediaMarks` 的 `Card` 拿掉 `edit`，剩 `new` 與 `view`。`view` 就是可以改的。

```ts
startEdit, saveEdit            // 拿掉
editNote(id: string, note: string): void   // 新：直接寫草稿
```

`composing` 與「寫到一半」的判斷只剩 `new`。改已經加上的字是打了就存，沒有沒存的東西。

**改字那一塊。** `MarkCard` 的 `view` 畫一個輸入框加「刪掉」「完成」兩顆圖示按鈕。

| 情況 | 行為 |
|---|---|
| 剛打開 | 不自動對焦 |
| 打字，去掉前後空白後不是空的 | `editNote` 寫打的字，原樣 |
| 整段清空或只剩空白 | 輸入框照樣是空的。草稿寫回**打開這一則時**的字 |
| 中文組字中 | 照樣寫，組完會再寫一次 |
| 收起再打開 | 「打開時的字」換成現在存的 |
| 舊草稿的字本來就是空的 | 打開是空框。清空寫回空的 |
| 「刪掉」 | `remove(id)`，不問 |
| 「完成」 | `cancel()` |

「打開時的字」跟著那一塊元件，用標註 id 當 `key`。換一則就重新記。

**放哪裡。** 錄影在 `MarkList` 打開的那一項裡。圖片是一張浮出的卡片：電腦在框旁邊，手機在畫面底部。

`anchor.ts` 是一個純函式。收框在畫面上的矩形、光箱的矩形、卡片寬高，回左上角。先放框右邊，放不下放左邊，最後夾在光箱裡。縮放、拖曳、視窗改大小時重算。

**框照舊能拖、能改大小。** `MarkLayer` 這一步不動。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 標註的字、框 | `MediaAnnotation.note`、`rect`、`size` |
| 編號、時間 | 現有 `MarkList` 的順序與 `t` |

### 6.4 連續標註（Full Block）

**介面。**

```ts
useRangeRecording(video: HTMLVideoElement | null): {
  live: { id: string; end: number } | null;   // 正在標哪一則、標到哪
  start(id: string, from: number, write: (end: number) => void): void;
  finish(): void;                             // 停住影片、寫一次
}
// useMediaMarks：setEnd 拿掉，加
setSpan(id: string, end: number): void;       // 只改 t.end，寫草稿
```

`write` 在開始時就綁好那一支錄影的草稿鍵。換張之後才寫，也寫回原本那一支。

**開始。** `currentTime` 設成開頭，叫 `play()`。`play()` 被拒絕就放棄，不寫任何東西。

**跟著走。** `timeupdate` 與 `seeked` 時，結尾是 `max(開頭, currentTime)`。往回拖到開頭之前，結尾停在開頭。

**停。** 只有一條路：`finish()`。

| 誰叫它 | 備註 |
|---|---|
| 「停在這裡」 | |
| `video` 的 `pause` 事件 | 空白鍵、播放按鈕都走這裡。`video.paused` 是假就不理，那是遲到的事件 |
| `ended` | 結尾是 `duration` |
| 換張、關掉光箱 | 元件清理時叫。用清理當下讀到的 `currentTime` |
| 點別的標註、點紅線 | **先** `finish()` **再**跳時間，不然結尾會變成別則的開頭 |
| 「完成」 | 之後收起 |
| 「刪掉」 | 之後刪。刪掉的 id 再寫也沒有效果 |
| `Esc` | 只停，光箱不關，那一則照舊打開 |

寫之前，結尾減開頭不到 0.2 秒就當成開頭（一個時刻）。`finish()` 叫第二次什麼都不做。

**打開的那一項。**

| 這一則 | 按鈕 |
|---|---|
| `start` 等於 `end`，沒在標 | 繼續標註 |
| 正在標 | 停在這裡 |
| `end` 大於 `start`，沒在標 | 取消連續 |

「取消連續」：`setSpan(id, start)`、停住、`currentTime` 設成開頭。

**畫面上的時間。** `geometry.ts` 加 `clock(秒)`，寫成 `0:06`，無條件捨去。`MarkList` 與紅線的 `aria-label` 改用它。`formatTime` 不動，送出的文字用的是它。

**新加的那一則。** 錄影按「加上」之後，那一則直接打開（原稿：`mock.html`），馬上按得到「繼續標註」。`commit` 對錄影回到 `view`，對圖片照舊收起。

**拿掉拖紅點。** `Timeline` 的 `onEnd` 與圓點、`setEnd` 一起刪。還沒加上的那一則只剩一個點。

**提示。** `LightboxHint` 是圖上方的一條，`role="status"`。正在標時顯示 Requirement 7 第 9 條那兩句。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 「0:06 到 0:09」 | `MediaAnnotation.t`。正在標的那一則用 `live.end` |
| 哪一顆按鈕 | `t` 與 `live.id` |
| 紅框看得到 | 正在標的那一則就是打開的那一則，現有的 `shown` 已經包含它 |

### 6.5 先框再寫（Full Block）

**狀態。** `Card` 多一種：

```ts
| { mode: "draft"; rect: Rect; size: Size; t: { start: number; end: number } | null }
| { mode: "new";   rect: Rect; size: Size; t: ...; note: string }
| { mode: "view";  id: string }
```

```mermaid
stateDiagram-v2
  [*] --> none
  none --> draft: begin
  draft --> draft: move, resize, redraw
  draft --> new: write
  draft --> none: cancel
  new --> none: cancel or commit image
  new --> view: commit video
  none --> view: open
  draft --> view: open
```

| 狀態 | 畫面 |
|---|---|
| `draft` | 虛線紅框、兩個角、提示。沒有輸入框。「加標註」顯示按下（`aria-pressed`） |
| `new` | 框、輸入框（淡字「哪裡不對？」）、取消與加上。框不能拖 |

`composing` 只在 `new` 為真。`new` 的時候 `begin` 與 `open` 什麼都不做，不讓寫到一半的字被蓋掉。`commit` 去掉前後空白是空的就不加，游標留在輸入框。存的是原樣。

**開框。** `begin` 之前先 `finish()` 正在標的那一則，再停住影片取時間。「加標註」的框在圖中間，寬高各兩成，不小於最小尺寸。長按在按的地方。已經有 `draft` 時在框外長按，什麼都不做。

**手勢。** 一次按下只走一種：

| 按在哪 | 狀態 | 拖 | 長按 | 雙擊（電腦） |
|---|---|---|---|---|
| 框的角 | `draft` | 改大小 | 無 | 無 |
| 虛線框裡 | `draft` | 移動框 | `write` | `write` |
| 框外 | `draft`，電腦，沒放大，滑鼠 | 畫新框換掉 | 無 | 無 |
| 框外 | `draft`，手機或放大中 | 照舊（換張、拖畫面） | 無 | 照舊 |
| 空白或圖 | 其他 | 照舊 | `begin`，接著拖就照範圍畫 | 照舊 |
| 任何地方 | `new` | 無 | 無 | 無 |

`new` 的時候滾輪也不縮放，照原稿。縮放按鈕照舊能按。

拖過之後瀏覽器會補一個 `click`。拖過的那一次**不可以**走到點空白關光箱。沒拖的點空白照舊關。虛線框裡按 `Enter` 等於雙擊，鍵盤的人照樣寫得了。

**丟掉虛線框。** 換張、播放影片、再按「加標註」、按 `Esc`、按「取消」、打開別則。`draft` 時 `seeked` 或 `timeupdate` 讓 `t` 跟著 `currentTime`。`new` 之後 `t` 固定。

**`Esc` 的順序。** 由上往下，第一個成立的做完就停。這張表由 `useLightboxKeys` 一處判。

| 情況 | 做什麼 |
|---|---|
| 中文組字中 | 不管 |
| 輸入框開著（`new`） | 什麼都不做，字留著 |
| `draft` | 丟掉虛線框 |
| 正在標 | `finish()` |
| 游標在打開那一則的字裡 | 什麼都不做 |
| 其他 | 關光箱 |

「關閉」按鈕只有 `new` 的時候不關。手機的回上一頁照舊一律關。

**最小尺寸。** 照畫面上看到的大小：手機 44、電腦 24。

| 哪裡 | 怎麼做 |
|---|---|
| 換成原圖像素 | 最小邊 = 畫面像素 × 原圖寬 ÷ 圖在畫面上的寬（含縮放）。不超過原圖 |
| `clampRect`、`resizeCorner` | 多收一個最小寬高。不給就是現在的 `MIN_SIDE` |
| 靠邊放不下 | 框整個往內移，寬高保住最小尺寸 |
| 開框、長按拖、拖角 | 用最小尺寸 |
| 只移動框 | 不放大。舊的小框保持原樣 |
| 可以點的範圍 | 框置中的 `::before`，至少最小尺寸 |
| 角的抓取範圍 | 只往框外長。看得到的圓點不吃事件 |

框在會縮放的容器裡，CSS 的像素會跟著放大。點的範圍與角的大小要除以 `zoom`。

**輸入框放哪裡。** 電腦用 `anchor.ts` 放在框旁邊。手機蓋在畫面底部，照 `visualViewport` 往上讓開鍵盤。標註列表不收起，現在「寫字時藏列表」的那個條件拿掉。

**手機叫鍵盤。** 手機瀏覽器只在手指的事件裡才叫得出鍵盤。長按時間到就出現輸入框，放手的那個事件裡再對焦一次。放手不算點擊、不算滑動。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 框 | `card.rect`、`card.size` |
| 淡字、兩句提示 | 寫死的字 |

### 6.6 紅線併進播放列（Summary Only）

`SeekBar` 留著現在的 Mantine `Slider`（手指拖曳剛在 #2953 修好，鍵盤操作也在），紅線是疊在軌道上方的一層按鈕。只有紅線本身吃點擊。重疊的照 `lanes()` 分排，往上疊，播放列跟著變高，不蓋到圖。點紅線走現有的 `jump`。`Timeline.tsx` 刪掉。沒開標註就只有播放列。

| 畫面上的欄位 | 從哪裡拿 |
|---|---|
| 紅線的位置與長度 | `MediaAnnotation.t` 與 `video.duration` |
| 正在標的那一條 | `live.end` |
| 打開的那一條 | `card.id` |
| 編號 | 現有的 `nums` |

## 7. Data Models

不改。`MediaAnnotation` 的欄位、草稿的鍵、`{ v: 1, list }` 的外層都一樣。已經存著的草稿照樣打得開。拖紅點做出來的舊時間段會顯示「取消連續」。

`format.ts`、`uploads.ts`、`renderMark.ts` 不動。一段時間照舊附開頭與結尾兩張圖。

虛線框、正在標到哪、縮圖列收起、錄影長度都只在記憶體。

## 8. System Flows

標一段時間：

```mermaid
sequenceDiagram
  participant O as 廠主
  participant L as 光箱
  participant R as 連續標註
  participant V as video
  participant D as 草稿
  O->>L: 點列表的一項
  L->>V: 停住，跳到開頭
  O->>L: 按繼續標註
  L->>R: start
  R->>V: play
  V-->>R: timeupdate
  O->>L: 按停在這裡
  L->>R: finish
  R->>V: pause
  R->>D: 寫一次結尾
```

會被反覆叫的東西：

| 什麼 | 多久一次 | 一次做多少事 |
|---|---|---|
| 正在標的更新 | 播放中約每秒 4 次 | 改一個記憶體裡的數字，重畫列表與紅線。**不寫草稿** |
| 改字 | 每打一個字 | 把這個 PR 的草稿整份寫一次，通常幾則 |
| 讀錄影長度 | 打開光箱後每支錄影一次 | 一個 metadata 請求。server 那一邊會讀整個證據檔。換張不重讀 |
| 數標註 | 光箱重畫時 | 每個 PR 讀一次草稿。有快取，不重新解析 |

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 按鈕沒有字、`aria-label` 跟表一致、手機沒有提示 | 元件測試 |
| 空白鍵：輸入框裡、焦點在按鈕上、按住不放 | 送 `keydown` 與 `keyup` |
| `Esc` 那張表的每一列 | 一列一個測試 |
| 手勢那張表的每一列 | 現有的 pointer 事件寫法 |
| 最小尺寸、靠邊、放大之後 | `geometry.ts` 的單元測試 |
| 連續標註的每一種停法 | 假的 `video` 事件 |
| **預算：正在標時不寫草稿** | 送 40 次 `timeupdate`，`localStorage.setItem` 是 0 次；`finish` 之後是 1 次 |
| **預算：讀長度** | 讀長度的 `video` 最多等於錄影支數；讀完是 0 個；換張五次不再出現 |
| 送出格式沒變 | 現有的 `format.test.ts`、`uploads.test.ts` 不改就過 |
| 守門 | `icons/guard`、`noDefaultControls`、`colorGuard` |

畫面、真的手勢、真的播放由驗證站在兩條預覽情境上錄，電腦與手機都拍。

## 10. Integration & Migration Notes

照第 3 節的順序一個一個合併，每一個合併就上線。沒有資料要搬，也沒有 server 要改。退回任何一個，已經存的草稿照樣讀得到。

#2958 接在這一筆後面。它沿用這裡做出來的按鈕、虛線框、改字與繼續標註。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| iPhone 長按後鍵盤沒跳出來 | 預覽的瀏覽器驗不到。上線後廠主在手機試一次。沒跳出來的話，點一下輸入框仍然寫得了 |
| 鍵盤蓋住手機底部的輸入框 | 同上，預覽沒有真的鍵盤 |
| 錄影很多支時，讀長度的請求跟著多 | 一般證據一兩支。慢的話改由 server 給長度，是另一筆 |
| 原稿加上之後那一則是打開的，需求沒寫 | 照原稿做（6.4） |
| 中途版本電腦有兩條時間軸 | 只到第 6 個合併為止，跟現在一樣 |

沒有要廠主回答的事。

## 跟別的規格重疊

重疊的只有 `.factory/contract.json`。每一份各加自己的預覽情境，名字不同。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案 | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案 | 不用等 |
| #2887 load-queue-late | 不是，只是改同一個檔案 | 不用等 |
| #2918 merged-awaiting-ship | 不是，只是改同一個檔案 | 不用等 |
| #2928 no-screen-auto-mark | 不是，只是改同一個檔案 | 不用等 |
| #2936 pr-row | 不是，只是改同一個檔案 | 不用等 |

## 12. Requirements Traceability

| 需求 | 驗收條件 | Boundary |
|---|---|---|
| 1 | 1 | 1（關閉、換張、播放、縮放、加標註）、2（縮圖列）、3（完成、刪掉）、4（繼續、停、取消連續）、5（加上、取消） |
| 1 | 2 到 5 | 1 |
| 2 | 1 到 3 | 1 |
| 2 | 4 到 6 | 6 |
| 2 | 7 到 16 | 2 |
| 2 | 17、18 | 1 |
| 3 | 1 到 4 | 1 |
| 4 | 1 到 23 | 5 |
| 5 | 1 到 5 | 5 |
| 6 | 1 到 10 | 3 |
| 7 | 1 到 19 | 4 |
| 8 | 1 | 1（按鈕、底部一列、空白鍵）、2（縮圖列） |
| 8 | 2 | 1（加標註）、6（紅線）、4（列表） |
| 8 | 3 | 5 |
| 8 | 4 | 2 |
| 9 | 1、2 | 3 |
| 9 | 3 | 1、5 |
| 9 | 4 | 1、4、5 |
| 9 | 5、6 | 1 |
| 9 | 7 | 1、2 |
