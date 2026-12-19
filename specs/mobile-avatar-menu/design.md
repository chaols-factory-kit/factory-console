# 設計文件 — mobile-avatar-menu

## 1. Overview

手機版頂端在鈴鐺右邊加一顆頭像按鈕，點了開一個蓋滿畫面的選單，內容與電腦版的 repo 選單一致。選單開著時才讀即時用量。「更多」頁拿掉即時用量、版本、新版本與重新整理，這三項只留在頭像選單。

電腦版的 `RepoChip` 不動。手機版另寫一個元件，重用已有的資料與小元件，不改電腦版的樣子。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機頂端加頭像、紅點、停用狀態 | 改電腦版的 `RepoChip` 與它的選單 |
| 蓋滿畫面的選單，叉叉與回上一頁都能關 | 改「更多」頁留下的項目 |
| 選單開著才讀用量 | 手機頂端顯示更新時間（#2062） |
| 「更多」頁拿掉重複三項 | 新增任何會送出 GitHub 事件的按鈕 |

## 3. Boundary Commitments

| # | Boundary | 內容 | 可以獨立合併的理由 |
|---|---|---|---|
| 1 | 手機頭像與選單 | 新元件、頂端接上、用量只在選單開著時讀、樣式 | 只加不減，「更多」頁照舊，CI 照綠 |
| 2 | 「更多」頁搬家 | 從「更多」頁拿掉即時用量、版本、新版本與重新整理；用量不再因停在「更多」頁而讀 | 要等第 1 塊，不然那三項沒有地方放 |

順序：1 → 2。第 2 塊 `--blocked-by` 第 1 塊。

## 4. Architecture

```mermaid
flowchart LR
  App[App.tsx] -->|info| Shell[MobileShell]
  App -->|usageMenu context| Avatar[MobileAvatar]
  App -->|version context| Avatar
  Shell --> Avatar
  Avatar -->|onOpenChange| App
  Avatar --> Usage[MobileUsageSection]
  Avatar --> Back[useBackCloses]
```

| 部分 | 說明 |
|---|---|
| `App.tsx` | 已持有版本與用量，經 Provider 傳下來。用量只在選單開著時讀，開關由頭像回報 |
| `MobileShell` | 已經收到 `info`，現在才用它：把 `info` 交給頭像 |
| `MobileAvatar` | 新。按鈕加蓋滿畫面的選單。回上一頁關閉掛 `useBackCloses` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/mobile/MobileAvatar.tsx` | 新增 | 1 |
| `src/web/mobile/MobileAvatar.test.tsx` | 新增 | 1 |
| `src/web/mobile/MobileShell.tsx` | 頂端加頭像 | 1 |
| `src/web/mobile/MobileShell.test.tsx` | 補頂端的測試 | 1 |
| `src/web/mobile/mobile.css` | 頭像、選單樣式 | 1 |
| `src/web/App.tsx` | 第 1 塊：無（用量讀取條件保留）。第 2 塊：用量只在 `menuOpen` 時讀 | 2 |
| `src/web/mobile/MobileMore.tsx` | 拿掉三項與 `onReload` | 2 |
| `src/web/mobile/MobileUsageBudget.test.tsx` | 改成選單開著才讀 | 2 |
| `src/web/mobile/mobile.test.tsx` | 「更多」頁的測試改成不含三項 | 2 |

## 6. Components & Interfaces

### 6.1 MobileAvatar（Full Block）

型別：`MobileAvatar({ info }: { info: Console | null })`。版本從 `useVersionContext()`，用量從 `useUsageMenuContext()`，都是已有的。

| 畫面欄位 | 從哪裡來 |
|---|---|
| 縮寫 | `repoInitials(info.repo)`，已有（`src/web/nav/repoInitials.ts`） |
| repo 名稱、帳號 | `info.repo` 以第一個 `/` 切開，與 `RepoChip` 同一個切法 |
| 在 GitHub 開的連結 | `https://github.com/${info.repo}`，與電腦版相同 |
| 有沒有憑證 | `info.has_credential`（`Console`，已有） |
| 有沒有新版本 | `hasNewVersion(version)`，已有（`src/web/version/useVersion.ts`） |
| 新版本標示 | `version.current`，經 `versionLabel(merged_at)`，已有 |
| 目前版本與連結 | `version.loaded.url`、`commit`、`merged_at`，已有 |
| 即時用量 | `useUsageMenuContext().state`，交給 `MobileUsageSection`，已有 |

沒有任何欄位要新增。

行為：

| 狀況 | 行為 |
|---|---|
| `info` 是 null 或 `repo` 是空字串 | 畫停用的灰圓，點不開；選單若開著就收起。與 `RepoChip` 同一條路 |
| 點頭像 | 開選單，回報 `onOpenChange(true)` |
| 選單開著 | `role="dialog"`、`aria-modal`，蓋滿畫面，層級高過頂端與底部分頁列。右上叉叉。掛 `useBackCloses(true, close, true)`：回上一頁關閉，叉叉關閉時 hook 自己把多記的那一筆退掉，不留多的瀏覽紀錄 |
| 選單關閉（任何方式）或元件卸載 | 回報 `onOpenChange(false)` |
| 沒有憑證 | 選單顯示「GitHub 未登入」與 `gh auth login`；頭像畫紅點 |
| 有憑證而有新版本 | 頭像畫新版本的點；選單顯示新版本與「重新整理」，按了只呼叫 `window.location.reload()` |
| 名稱或帳號很長 | 單行截斷，`title` 給全文 |
| Escape | 關閉 |

可點範圍：頭像按鈕至少 44px × 44px，與 `.m-header .bell-button` 同。

只掛選單內容的那一段在 `open` 時，所以沒開時不渲染 `MobileUsageSection`。

### 6.2 MobileShell（Summary Only）

頂端在鈴鐺後面放 `<MobileAvatar info={info} />`。`info` 本來就是 `MobileShell` 的 props，只是沒用過。

### 6.3 MobileMore（Summary Only）

移除 `MobileUsageSection`、版本列、新版本列與 `onReload`、版本與用量的 context、對應的 import。保留新任務、跑派工、前情知識、亮暗切換、電腦版。

### 6.4 App.tsx 用量讀取條件（Summary Only）

`useUsage(menuOpen || (isMobile && rawRoute.page === "m-more"))` 改成 `useUsage(menuOpen)`。第 2 塊才改，因為第 1 塊合併時「更多」頁還在用。

## 7. Data Models

沒有新資料。沒有新的 API，不改伺服端。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant A as MobileAvatar
  participant H as useBackCloses
  participant P as App
  U->>A: 點頭像
  A->>H: 開，多記一筆紀錄
  A->>P: onOpenChange(true)
  P->>P: 開始讀用量，每 10 秒
  U->>H: 回上一頁
  H->>A: 關閉
  A->>P: onOpenChange(false)
  P->>P: 停止，進行中的讀取 abort
```

**會被反覆叫的東西：**

| | 多久一次 | 一次做多少 |
|---|---|---|
| 讀即時用量 | 選單開著每 10 秒一次；沒開 0 次 | 一次 `/api/usage` 請求 |
| 其他 | 不輪詢、不計時 | 頭像與選單只渲染，不讀資料 |

頻率與電腦版選單相同，由既有的 `useUsage` 決定，這一塊不新增計時器。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 頭像在鈴鐺右邊、44px 範圍 | `MobileShell.test.tsx` 看順序；樣式用既有的 css 斷言寫法 |
| 沒資料、空名稱：灰圓、點不開 | `MobileAvatar.test.tsx` |
| 紅點、新版本點 | 同上，四種組合：沒憑證、有新版本、兩者都有（只畫一個點，紅點優先）、都沒有 |
| 選單內容 | 名稱、帳號、連結、用量、版本；沒憑證與新版本時的額外列 |
| 回上一頁關閉、叉叉關閉不留紀錄 | 看 `history.length` 與 `history.state`，寫法同 `overlayHistory.test.tsx` |
| 重新整理只重載 | 注入 `onReload`，斷言沒有任何 fetch |
| 長名稱截斷、有 `title` | 元件測試 |
| **請求預算** | `MobileUsageBudget.test.tsx` 改寫：沒開選單 60 秒內 0 次；開了立刻 1 次、60 秒內不超過 7 次；關掉後 60 秒內不再增加，進行中的讀取被 abort；停在「更多」頁不開選單 0 次（第 2 塊） |
| 「更多」頁 | 不含即時用量、版本、新版本、重新整理；仍有五項 |

## 10. Integration & Migration Notes

先合併第 1 塊再第 2 塊。中間那段時間三項同時在兩處，沒有東西壞。第 2 塊合併後才是廠主要的樣子。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 與電腦版選單重複的文字 | 「GitHub 未登入」、「重新整理」、版本列寫在兩個元件。改一邊容易忘了另一邊。這次不抽共用，因為電腦版不在範圍內 |
| #2062 | 同樣動 `MobileShell` 的頂端。哪個後合併哪個處理衝突，兩邊加的位置不同（它加更新時間，這裡加頭像） |
| 蓋滿畫面蓋住鈴鐺的清單 | 選單層級高過鈴鐺清單。開頭像時鈴鐺清單若開著，點頭像的動作會先讓它收起（既有的點外面就關） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2057 | 不是，只是改同一個檔案（`mobile.css`）。它改 `.m-tab-bar`，這裡加頭像與選單的樣式 | 不用等 |
| #2062 | 不是，只是改同一個檔案（`MobileShell.tsx`、`mobile.css`、`App.tsx`、`mobile.test.tsx`）。它在鈴鐺左邊放更新時間，這裡在鈴鐺右邊放頭像；它改 `liveShow`，這裡改用量讀取條件，是不同的行 | 不用等。廠主已說不等它 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 鈴鐺右邊的頭像 | 6.1、6.2 |
| R1.2 沒資料灰圓 | 6.1 |
| R1.3 紅點 | 6.1 |
| R1.4 新版本點 | 6.1 |
| R1.5 44px | 6.1 |
| R2.1 點頭像開選單 | 6.1 |
| R2.2 選單內容 | 6.1 |
| R2.3 蓋滿畫面與叉叉 | 6.1 |
| R2.4 回上一頁關閉 | 6.1 |
| R2.5 叉叉不留紀錄 | 6.1 |
| R2.6 沒憑證提示 | 6.1 |
| R2.7 新版本與重新整理 | 6.1 |
| R2.8 重新整理只重載 | 6.1 |
| R2.9 用量只在開著時讀 | 6.1、6.4 |
| R2.10 長名稱截斷 | 6.1 |
| R3.1 「更多」頁不再顯示三項 | 6.3 |
| R3.2 只出現在頭像選單 | 6.1、6.3 |
| R3.3 「更多」頁留五項 | 6.3 |
