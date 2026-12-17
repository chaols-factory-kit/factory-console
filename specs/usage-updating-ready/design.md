# 設計文件 — usage-updating-ready

## 1. Overview

兩件事。

1. 用量頁「用在哪裡」「怎麼變化」兩區的讀完標記，改成看「更新中」：新的數字還沒回來就不標記，回來了或等滿 10 秒才標記，標了就不收回。
2. 預覽（seed 模式）多三個造「更新中」的網址參數，並登記進 `preview.scenarios`。

畫面沒有任何改動。「更新中」字樣的樣子與位置都不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 兩區的讀完標記看 `updating` | 改標記登記處 `ReadyRegistry`（全站共用，理由見 requirements 的「不包含」） |
| 一個共用的 hook 管「更新中不標、到上限標、標了不收回」 | 用量頁每週、報告兩區 |
| 預覽三個情境：兩區的讀取變慢、更新日誌先更新中再結束 | 改更新日誌頁的讀完標記（#1717 已修） |
| 登記進 `preview.scenarios` | 教驗證站怎麼用新情境 |

## 3. Boundary Commitments

| # | Boundary | 一句話 | 可以獨立合併的原因 |
|---|---|---|---|
| 1 | 兩區等更新結束才標記讀完 | 新 hook `useUpdatingReady`，兩區各換掉一行 `useReadyWhen` | 只動前端兩區與新檔，不碰 server 與合約。合併後 CI 綠 |
| 2 | 預覽造「更新中」並登記 | server 三處讀參數、前端三處放行參數、合約登記三列 | 不用到 Boundary 1 的任何東西。沒有 Boundary 1，情境照樣造得出，只是標記還不等 |

兩塊互不點名對方新增的東西，並行即可。

## 4. Architecture

```mermaid
flowchart LR
  A[useWhere / useTimeline<br/>已有 updating] --> H[useUpdatingReady<br/>新增]
  H --> R[useReadyWhen<br/>已有]
  R --> G[ReadyRegistry<br/>不動]
  S[網址 seed-* 參數] --> W[前端放行名單]
  W --> API[server 路由<br/>只在 seed 模式讀]
```

| 框 | 說明 |
|---|---|
| useUpdatingReady | 吃三個值：有沒有資料、讀失敗了沒、更新中了沒。吐出「這一區算不算讀完」，餵給 `useReadyWhen` |
| ReadyRegistry | 一旦全部完成就閂鎖，換頁才清。所以第一次讀完之後再更新中，頁面標記已經是完成。這一筆不動它 |
| seed-* 參數 | 前端放行名單先過，server 在 seed 模式再過一次。github 模式 server 連看都不看 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/usage/useUpdatingReady.ts` | 新增 | 1 |
| `src/web/usage/useUpdatingReady.test.tsx` | 新增 | 1 |
| `src/web/usage/where/WhereSection.tsx` | 改一行：`useReadyWhen` 換成 `useUpdatingReady` | 1 |
| `src/web/usage/timeline/TimelineSection.tsx` | 同上 | 1 |
| `src/web/usage/where/api.ts` | `SEED_WHERE_VALUES` 加 `slow` | 2 |
| `src/web/usage/timeline/api.ts` | `SEED_TIMELINE_VALUES` 加 `slow` | 2 |
| `src/server/routes/usage-where.ts` | `SEED_WHERE_VALUES` 加 `slow`，路由改 async，`slow` 時等 3 秒 | 2 |
| `src/server/routes/usage-timeline.ts` | 同上，值是 `seed-timeline` | 2 |
| `src/web/updatelog/useUpdateLogFeed.ts` | 讀取網址帶上放行的 `seed-update-log` | 2 |
| `src/server/update-log/seed-refreshing.ts` | 新增：決定這一次回應的 `refreshing` | 2 |
| `src/server/update-log/seed-refreshing.test.ts` | 新增 | 2 |
| `src/server/routes/read.ts` | `/api/update-log` 在 seed 模式讀 `seed-update-log` | 2 |
| `.factory/contract.json` | `preview.scenarios` 加三列 | 2 |
| `src/server/contract.test.ts` | 加一條：三列都在、`from` 是本規格 | 2 |
| `src/server/routes/usage-where.test.ts`、`src/server/routes/usage-timeline.test.ts`、`src/web/usage/where/api.test.ts`、`src/web/usage/timeline/api.test.ts` | 各加 `slow` 的案例（檔案存在就加，不存在就新增同名檔） | 2 |

## 6. Components & Interfaces

### 6.1 useUpdatingReady（Boundary 1，Full Block）

簽章：`useUpdatingReady(key: string, s: { hasData: boolean; stale: boolean; updating: boolean }, capMs?: number): void`。`capMs` 預設 10000。

| 欄位 | 在畫面那一側從哪來 |
|---|---|
| `hasData` | 用在哪裡：`useWhere` 的 `where !== null`。怎麼變化：`useTimeline` 的 `timeline !== null`。都已有 |
| `stale` | 兩個 hook 已有的 `stale` |
| `updating` | 兩個 hook 已有的 `updating`（資料的範圍與選的範圍不同）。「更新中」字樣畫的也是它 |

規則，對到 requirements：

| 情況 | 這一區算讀完嗎 | 對到 |
|---|---|---|
| `hasData` 且不在 `updating` | 算 | 1.5 |
| 在 `updating` | 不算，直到上限 | 1.1、1.2 |
| 在 `updating` 滿 `capMs` | 算，`updating` 照舊是真，字樣照舊顯示 | 1.3 |
| `stale`（讀失敗，不論有沒有舊資料） | 算 | 1.6 |
| 算過一次 | 之後都算，`updating` 再變真也不收回 | 1.4 |

做法：
- 上限用一個一次性的計時器。`updating` 變真才開，變假或卸載就清掉；`updating` 再變真重新開一個。
- 「算過一次就不收回」靠 hook 內自己的記憶，不靠登記處的閂鎖：登記處的閂鎖管整頁，這一區單獨也要守這一條。
- `updating` 只在畫面已有別的範圍的資料時才為真（現有 hook 的定義）。第一次讀還沒回來是 `hasData` 為假，不算更新中，這一筆不改它，照舊是沒讀完。

邊界條件：
- `capMs` 到的那一刻 `updating` 剛好變假：以變假為準，不重複標記，標記本來就是冪等。
- 卸載時計時器要清，測試以假時鐘確認卸載後不再呼叫。

### 6.2 兩區（Summary Only）

`WhereSection` 與 `TimelineSection` 各把 `useReadyWhen("where", …)`、`useReadyWhen("timeline", …)` 換成 `useUpdatingReady`，key 不變。其餘一個字不動。

### 6.3 用量兩區變慢（Boundary 2，Full Block）

| | |
|---|---|
| 參數 | 用量頁網址 `?seed-where=slow`、`?seed-timeline=slow` |
| 前端 | 放行名單加 `slow`，其餘照舊轉給 server。兩個前端的 url 組裝函式已經只轉放行名單裡的值 |
| server | seed 模式且參數含 `slow`：處理完資料之後、回應之前等 3 秒。路由處理函式改成 async。等待用可注入的 sleep，預設是計時器，測試換成立即回並記下被叫了幾次、幾毫秒 |
| 非 seed | `want` 本來就是空集合，`slow` 不會被讀到 |
| 與其他值並用 | 可以：`seed-where=slow,extreme` 兩個都生效。`fail` 與 `slow` 並用時照樣等 3 秒再回失敗 |
| 為什麼是 3 秒 | 驗證站錄影要看得到「更新中」。比 10 秒上限短，所以標記會在新資料回來時標，不是被上限標 |

### 6.4 更新日誌先更新中再結束（Boundary 2，Full Block）

| | |
|---|---|
| 參數 | 更新日誌網址 `?seed-update-log=refreshing` |
| 前端 | `useUpdateLogFeed` 讀取網址帶上這個參數，只放行 `refreshing`。沒帶參數時網址與現在一模一樣 `/api/update-log` |
| 判斷 | `seed-refreshing.ts` 匯出 `createSeedRefreshing(now, windowMs = 4000, resetMs = 6000)`，回傳一個函式：每被叫一次回這一次該不該 `refreshing` |
| 規則 | 第一次被叫起算 4 秒內回真，之後回假。與上一次被叫相隔超過 6 秒，當成重新開頁，從頭起算 |
| 為什麼用時間 | 前端在 `refreshing` 時每 2 秒重讀一次，所以 4 秒內大約讀 2 到 3 次，之後讀到假而結束。重新開頁隔的比 6 秒久，所以每次開頁都先更新中 |
| 接進 `/api/update-log` | seed 模式、參數是 `refreshing`、走 snapshot 那一條時，把回應的 `refreshing` 換成上面的判斷。其餘欄位不動 |
| 非 seed | 不讀參數 |
| 沒涵蓋的 | 同時帶了別的會換讀取來源的 seed 參數（走另一條路，本來就是寫死 `refreshing: false`）：不處理，不支援併用 |

這樣也回答了 requirements 沒量的那題：平常路徑「`refreshing` 是否為真看兩次進來隔幾秒」是否為矛盾的原因，**這一份沒有起預覽實測**。但不管原因為何，這個情境不再依賴它，每次開頁都固定先更新中。原因要驗證站首次用到這個情境時量一次。

### 6.5 合約登記（Boundary 2，Summary Only）

`.factory/contract.json` 的 `preview.scenarios` 加三列：

| name | how | from |
|---|---|---|
| 用在哪裡：更新中 | seed 模式，用量頁網址加 `?seed-where=slow`，按「24 小時」或「全部」，那一區在新數字回來之前寫「更新中」，約 3 秒後消失 | `specs/usage-updating-ready/` |
| 怎麼變化：更新中 | 同上，改加 `?seed-timeline=slow` | `specs/usage-updating-ready/` |
| 更新日誌：更新中 | seed 模式，更新日誌頁網址加 `?seed-update-log=refreshing`，開頁先寫「更新中」，約 4 秒後消失 | `specs/usage-updating-ready/` |

## 7. Data Models

沒有新型別，沒有新欄位。`UpdateLogResponse.refreshing` 與 `WhereState.updating`、`TimelineState.updating` 都已有。

## 8. System Flows

兩區：

```mermaid
sequenceDiagram
  participant U as 驗證站
  participant S as 用量區
  participant H as useUpdatingReady
  U->>S: 切到別的範圍
  S->>H: updating 為真
  H->>H: 開 10 秒計時器
  S-->>H: 新資料回來，updating 為假
  H->>H: 清計時器，標記讀完
```

預覽：

| 網址參數 | server | 結果 |
|---|---|---|
| `seed-where=slow` | 每次讀取等 3 秒 | 切範圍後約 3 秒內寫「更新中」 |
| `seed-timeline=slow` | 同上 | 同上 |
| `seed-update-log=refreshing` | 前 4 秒回 `refreshing: true` | 開頁先寫「更新中」，前端 2 秒一次重讀，4 秒後結束 |

**會被反覆叫的東西：**

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 上限計時器 | 每進入一次「更新中」開一個，最多 10 秒就結束。不輪詢 | 不讀資料、不發請求，只設一個旗標 |
| `slow` 等待 | 只在 seed 模式、帶參數時。每次讀取一次 | 等 3 秒，不佔 CPU |
| 更新日誌的判斷 | 每次 `/api/update-log` 一次，seed 模式帶參數時才有 | 讀一次時鐘、比兩個數字 |

更新日誌前端本來就最多 16 次 GET（`POLL_MS`、`POLL_MAX`），這一筆不改。

## 9. Testing Strategy

| 測什麼 | 怎麼測 | 對到 |
|---|---|---|
| hook：更新中不標、回來就標 | 假的 fetcher，切範圍後 fetcher 不回，檢查登記為未完成；回了之後完成 | 1.1、1.2、1.5 |
| hook：到上限標 | 假時鐘，快轉 10 秒，完成，且「更新中」字樣還在 | 1.3 |
| hook：標了不收回 | 完成後再切範圍，登記不變回未完成 | 1.4 |
| hook：讀失敗標 | fetcher 回 null | 1.6 |
| **請求預算** | 假時鐘快轉 10 秒，數 fetcher 被叫幾次、讀幾次檔：計時器自己不引發任何請求，總次數等於切範圍那一次加初始一次，超過就紅 | 效能（4.6） |
| server：`slow` 等 3 秒 | 注入 sleep 並記下毫秒數，斷言是 3000；沒帶或 github 模式不被叫 | 2.1、2.2、2.4 |
| server：更新日誌 | `createSeedRefreshing` 注入時鐘：第一次真、4 秒後假、隔 6 秒以上再真 | 2.3 |
| server：路由 | seed 模式帶參數回 `refreshing: true`；github 模式帶參數不影響 | 2.3、2.4 |
| 前端：網址放行 | `slow`、`refreshing` 放行；別的值丟掉 | 2.1 至 2.3 |
| 合約 | 三列都在、`from` 是 `specs/usage-updating-ready/`、`how` 寫出網址怎麼加 | 2.5 |

Boundary 1 沒有新畫面，驗證站證據指向測試，不錄影。Boundary 2 的「更新中 → 更新完」用新情境錄，由驗證站產，不用核取方塊。

## 10. Integration & Migration Notes

兩塊互不依賴，哪一塊先合併都可以。沒有資料搬移。github 模式的行為不變：新參數它連看都不看。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 現有 hook 的 `updating` 在第一次讀時是假 | 第一次讀還沒回來是 `hasData` 為假，那一段本來就不標記，這一筆不改。`updating` 只出現在切範圍之後，所以兩區的新判斷在實際操作上只擋得到「第一次資料回來之前就切範圍」，其餘由登記處的閂鎖決定。這已經在 requirements 寫明，這裡再標一次，免得有人以為它擋得住之後的切換 |
| 預覽更新日誌原本截不到更新中的原因沒實測 | 見 6.4。新情境不依賴它。要實測原因，驗證站首次用到時量一次 |
| `slow` 讓路由變 async | 其他 seed 值的路徑沒有 await，行為不變。測試要確認不帶 `slow` 時沒有多出等待 |
| 上限 10 秒與 `slow` 的 3 秒是照建議定的數字 | 猜錯要改 Requirement 1 第 3 條與 6.1 的 `capMs` |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview（`.factory/contract.json`） | 不是，只是改同一個檔案。它動 `up_command` 與一列展示版情境，這一筆加三列別的情境，值不同 | 不用等 |
| #1720 dispatch-stopped-merged（`src/server/routes/read.ts`） | 不是，只是改同一個檔案。它改派工停止的判斷並傳 `matched`，這一筆只動 `/api/update-log` 那一個路由 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1 | 6.1、6.2（用在哪裡） |
| Requirement 1.2 | 6.1、6.2（怎麼變化） |
| Requirement 1.3 | 6.1（上限計時器） |
| Requirement 1.4 | 6.1（算過一次就不收回） |
| Requirement 1.5 | 6.1（資料回來） |
| Requirement 1.6 | 6.1（stale） |
| Requirement 2.1 | 6.3（`seed-where=slow`） |
| Requirement 2.2 | 6.3（`seed-timeline=slow`） |
| Requirement 2.3 | 6.4 |
| Requirement 2.4 | 6.3、6.4（非 seed 不讀） |
| Requirement 2.5 | 6.5 |

6.1 至 6.5 每一塊都對到至少一條驗收條件，沒有在做沒人要的東西。
