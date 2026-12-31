# 設計文件 — toc-more-articles

## Overview

目錄按鈕已經有了。這一次把它掛到五個地方：任務頁的驗證站（電腦與手機），手機的驗證關卡頁、審查關卡頁、回答頁、規格核准頁。

按鈕與選單的樣子不變。要改的是三件事：讓它只列文章的標題、讓同名的標題跳得到對的那一個、讓手機上開著的選單不被底部的按鈕列蓋住。

需求那一道的題目已經定了：手機的規格核准頁也加，更新日誌點開的文件不加。出處是任務上 2026-12-31 的決定留言（Claude 依廠主授權代為決定）。所以 Requirement 5 照寫的做。

## Goals / Non-Goals

**Goals：**
- 上面五個地方有目錄按鈕。
- 新掛的地方只列文章自己的標題。
- 同名的標題各自跳到自己那一個。
- 手機的規格核准頁拿掉文章上面收合的「目錄」。

**Non-Goals：**
- 不改按鈕與選單的樣子。
- 不改已經有目錄的那幾站列什麼（內文、規格三步、實作、審查）。
- 不改更新日誌點開的規格文件。
- 不新增路由，不新增請求。

## Boundary Commitments

| Boundary | 內容 | 深度 | 等誰 |
|---|---|---|---|
| B1 目錄與任務頁驗證站 | 目錄多一個「只列文章」的選項、同名標題、選單層級；任務頁驗證站（電腦與手機）掛上 | Full Block | 不用等 |
| B2 手機四個決定頁 | 驗證關卡、審查關卡、回答、規格核准四頁掛上目錄 | Full Block | B1 |

## Architecture

目錄照舊只讀畫面上已經畫出來的標題。內容變了（展開、收合、晚到），它自己重算。

「文章」用現成的記號認：`Text` 與 `AnnotatableText` 畫出來的那一層都帶 `data-article-root`。不在裡面的標題是介面的字，例如「PR #3519」「工人問的題目」、分批圖的「先後順序」。所以不用每一頁各自標。

「只列文章」是一個選項，只有這次新掛的地方開。已經有目錄的站不開，照舊。

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/web/task/useReadingToc.ts` | 多一個 `articlesOnly` 選項；同名標題給不同的 id | B1 |
| `src/web/task/useReadingToc.test.tsx` | 上面兩項的測試 | B1 |
| `src/web/task/ReadingToc.tsx` | `TOC_STEPS` 加 `verify` | B1 |
| `src/web/task/TaskPage.tsx` | 驗證站開 `articlesOnly` | B1 |
| `src/web/mobile/MobileStepper.tsx` | 驗證站開 `articlesOnly` | B1 |
| `src/web/styles.css` | 窄螢幕、選單開著時墊高層級 | B1 |
| `src/web/task/readingTocCss.test.ts` | 層級的測試 | B1 |
| `src/web/mobile/MobileTocScope.tsx` | 新增。手機決定頁共用的目錄範圍 | B2 |
| `src/web/mobile/MobileTocScope.test.tsx` | 新增。四個頁面的測試 | B2 |
| `src/web/mobile/MobileVerify.tsx` | 包住各 PR 那一段 | B2 |
| `src/web/mobile/MobileReview.tsx` | 包住各 PR 那一段 | B2 |
| `src/web/mobile/MobileAnswer.tsx` | 包住任務內文與提問 | B2 |
| `src/web/mobile/MobileSpec.tsx` | 包住文件；關掉上面收合的「目錄」 | B2 |
| `src/web/mobile/mobile.css` | 目錄按鈕右邊讓開 | B2 |
| `src/web/mobile/MobileSpec.test.tsx` | 原本測收合「目錄」的那一條改測目錄按鈕 | B2 |
| `src/web/docs/SpecDocs.tsx` | 拿掉沒有人用的 `tasksToc` | B2 |
| `src/web/docs/titles.ts` | 拿掉沒有人用的 `tocOfTasks` | B2 |
| `src/web/docs/TasksDoc.test.tsx` | 拿掉 `tocOfTasks` 的測試 | B2 |

`tasksToc` 與 `tocOfTasks` 只有 `MobileSpec.tsx` 在用。B2 改完就沒有人用了。

## Components & Interfaces

### B1 目錄與任務頁驗證站（Full Block）

**介面：**

```ts
useReadingToc(scope, key, options?: { articlesOnly?: boolean }): ReadingToc
```

`ReadingToc` 與 `TocItem` 的形狀不變。`articlesOnly` 要進重算的相依項。

**讀標題的規則：**

| 規則 | 什麼時候 |
|---|---|
| 讀 h1 到 h4，空字的不要，收合的 `details` 裡面的不要 | 永遠（現在就是） |
| 只要 `data-article-root` 裡面的 | `articlesOnly` |
| 不要註腳區自動產生的那個標題（`[data-footnotes]` 裡的） | `articlesOnly` |
| 標題沒有 id，或用它的 id 找到的是別的元素，就給一個新的 id | 永遠（新增後半句） |

最後一條的原因：可以標註的文章，部分標題的 id 是照字算的。兩篇證據都有「未驗證項目」時 id 相同，點第二個會跳到第一個。

**任務頁：**
- `TOC_STEPS` 加 `verify`。電腦與手機共用這一份名單。
- `TaskPage.tsx` 與 `MobileStepper.tsx` 在選著驗證站時傳 `articlesOnly: true`。其他站不傳。

**選單層級：** 按鈕外框是 `sticky` 加 `z-index: 8`，裡面的選單出不了這一層。手機的分頁列是 10，回答列、核准列、下一筆那一條是 9，任務頁的浮鈕是 11。在 768px 以下加一條 `.reading-toc-float[data-open="true"]` 的規則，`z-index: 40`。它高過分頁列、浮鈕、面板與標註卡片。選單沒開時層級不變。

**畫面上的欄位從哪來：**

| 欄位 | 來源 |
|---|---|
| 選單每一項的字與縮排 | `TocItem.text`、`TocItem.depth`，從畫面上的標題讀 |
| 讀到哪一項 | `ReadingToc.activeId`（現有） |

### B2 手機四個決定頁（Full Block）

**新元件：**

```ts
MobileTocScope({ tocKey, children }: { tocKey: string; children: ReactNode })
```

它自己持有 ref、呼叫 `useReadingToc(ref, tocKey, { articlesOnly: true })`，畫出一層 `.m-toc-scope`：裡面先放 `ReadingToc`，再放 `children`。`ReadingToc` 原樣重用。

做成元件的原因：目錄在掛上時才找得到範圍。回答頁與規格頁一開始還在讀取，直接在頁面元件裡呼叫會找不到。

**包哪一段：**

| 頁面 | 包進去的 | 留在外面的 | `tocKey` |
|---|---|---|---|
| 驗證關卡 | 「沒有開著的 PR」與各 PR 那一段（證據、程式檢查結果、diff、合併鈕） | 頁首、退回那一區 | 固定字串 |
| 審查關卡 | 各 PR 那一段 | 頁首、「看過了」、合併中、退回那一區 | 固定字串 |
| 回答 | 「廠主原本寫的話」到提問為止 | 返回與標題、底部的回答列與按鈕 | 固定字串 |
| 規格核准 | `article.m-doc` 裡的 `SpecDocs` | 頁首、核准列 | 現在的分頁 |

底部貼住的列是固定定位，包在裡面的（合併鈕那一列變成下一筆時）寬度不受影響。

**讓開按鈕：** `mobile.css` 加 `.m-toc-scope > .reading-toc-float ~ * { padding-right: 44px }`。跟任務頁同一套。目錄沒出現時這條不生效。

**規格核准頁：** `SpecDocs` 傳 `toc={false}`，不再傳 `tasksToc`。

**畫面上的欄位從哪來：** 跟 B1 一樣，全部從畫面上的標題讀。不用新的資料。

## Data Models

沒有改動。

## System Flows

1. 頁面畫出文章。
2. 目錄讀範圍裡的標題。不到 3 個就不出現。
3. 廠主展開收合的段落或舊的一輪，目錄自己重算。
4. 廠主點一項，畫面捲到那個標題。頁首的高度由現有的 `scroll-padding-top` 讓開。

沒有新的輪詢、計時器或路由。重算只在內容變動時發生，一個畫格最多一次，只讀 DOM。

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 只列文章：介面標題、分批圖標題、註腳標題不列；收合的不列，打開後列 | `useReadingToc` 的單元測試 |
| 兩個同字同 id 的標題，目錄兩項的 id 不同，點第二項捲到第二個 | 同上 |
| 驗證站有目錄 | `TOC_STEPS` 與任務頁的測試 |
| 選單開著的層級高過分頁列與底部列 | 讀 CSS 檔的測試 |
| 四個手機頁面：標題夠多有按鈕、不到 3 個沒有、選單沒有介面的字 | `MobileTocScope.test.tsx` |
| 規格核准頁沒有收合的「目錄」 | `MobileSpec.test.tsx` |

預覽的情境都是現成的，不用新增初始資料：

| 要看的 | 情境 |
|---|---|
| 任務頁驗證站、兩輪證據、收合的「驗證紀錄」 | 「證據文章：分章、其他截圖與錄影、錄影封面」（#9784） |
| 手機驗證關卡頁、長證據 | 「按鈕列貼底：長內文的驗證頁」（#9726，手機開 `#/m/verify/9726`） |
| 手機審查關卡頁 | 「程式檢查結果：新舊兩種說明與建議」（`#/m/review/9970`） |
| 手機回答頁 | 「待決定：題目很長」（#9140，手機開 `#/m/answer/9140`） |
| 手機規格核准頁 | 「拆單：有 `_Depends:`」（`#/m/spec/split-wait`） |

## Integration & Migration Notes

B1 先合併，B2 再做。B1 合併之後，任務頁的驗證站就有目錄。沒有資料要搬。

## Open Questions / Risks

沒有要廠主回答的。下面是這一道定的，核准時看得到：

- 任務頁的驗證站只列證據這類文章的標題。停下來的說明那種介面標題不列。展開「執行紀錄」時，裡面那篇文字的標題也會列。
- 已經有目錄的站不改。任務頁的拆單那一步照舊會列出分批圖的「先後順序」；手機規格核准頁不列。

風險：

- 「#3518 抽屜加寬」會改到抽屜裡的寬度。後做的那一筆要看抽屜裡的目錄按鈕沒有蓋到文字。
- 從拆單按「對應需求」跳到需求時，上面多一條貼住的返回列。這時用目錄跳章，標題可能停在那一條後面。這是少見的路，這一筆不處理。
- 手機決定頁的文章右邊會少 44px，跟任務頁現在一樣。

## Requirements Traceability

| 驗收條件 | 內容 | Boundary |
|---|---|---|
| 1.1 | 任務頁驗證站有按鈕，電腦與手機 | B1 |
| 1.2 | 點一項捲到那一章 | B1 |
| 1.3 | 章標題不被頁首蓋住 | B1 |
| 1.4 | 展開以前幾輪也列得到 | B1 |
| 1.5 | 點以前某一輪的標題捲到那一輪 | B1 |
| 2.1 | 手機驗證關卡頁有按鈕 | B2 |
| 2.2 | 手機審查關卡頁有按鈕 | B2 |
| 2.3 | 手機回答頁有按鈕 | B2 |
| 2.4 | 選單從底部滑上來 | B2 |
| 2.5 | 選單每一項都點得到 | B1（層級）、B2 |
| 2.6 | 點一項捲到那一章 | B2 |
| 2.7 | 章標題不被頁首蓋住 | B2 |
| 3.1 | 只列文章自己的標題 | B1、B2 |
| 3.2 | 收合的不列 | B1、B2 |
| 3.3 | 打開後列出 | B1、B2 |
| 3.4 | 多篇照畫面順序，不加字 | B1、B2 |
| 4.1 | 不到 3 個不出現 | B1、B2 |
| 4.2 | 不蓋到文字、圖片、標註 | B1、B2 |
| 4.3 | 沿用現在的樣子與操作 | B1、B2 |
| 5.1 | 手機規格核准頁有按鈕 | B2 |
| 5.2 | 不另外畫收合的「目錄」 | B2 |
| 5.3 | 照 2.4 到 2.7、3、4 的規則 | B2 |
