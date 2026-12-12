# 實作任務 — showcase-drawer-stable

- [x] 1. 展示版時鐘凍結
- [x] 1.1 先重現，再讓展示版的時鐘不前進
  - 在 `src/web/poll/useClock.test.tsx` 先寫重現測試：`enabled` 為真、`performance.now()` 往前 90 秒，`ageShort` 跨過分鐘邊界字會變。重現不出來就停下來回報，不要硬修
  - `src/web/poll/clock.ts`：第一個 effect 只取一次 `performance.now()`，`sync` 與 `read` 共用
  - `src/web/App.tsx`：`useClock(poll.lastOk, polling && !SHOWCASE, speed)`，從 `src/web/showcase/flag.ts` import `SHOWCASE`
  - 可觀察完成狀態：測試顯示 `enabled` 為假時，假計時器走過 90 秒，`clockNow` 仍等於 `serverNow`；第一次對齊後讀出的字串等於 `serverNow`；`enabled` 為真的既有 `useClock` 測試全綠；`src/web/showcase/guard.test.ts` 綠
  - 驗證站證據：展示版同一個 commit 起兩次，「站的抽屜」截圖逐位元相同
  - _Requirements: 1.1, 1.2, 2.1, 4.1, 4.2_
  - _Boundary: 展示版時鐘凍結_

- [x] 2. 容許清單加 `.mc-age`
- [x] 2.1 合約宣告加 `.mc-age`
  - 任務內文要寫明「改 `.factory/contract.json` 的 `allowance`」，實作站才准改那一份
  - `.factory/contract.json`：`allowance` 加 `{kind: selector, value: ".mc-age", why: 見 design 第 6 節 B}`，`allowance_why` 的「八項」改「九項」並補一句
  - `src/server/contract.test.ts`、`src/web/poll/contract.test.ts`：項目數與清單斷言跟著改，加 `.mc-age` 那一項的斷言
  - 可觀察完成狀態：`contract.json` 是合法 JSON；`allowance` 有九項，其中一項 `value` 是 `.mc-age` 且 `why` 非空；清單裡沒有遮住 `.mc-no` 或 `[data-title]` 的項目；`npm test` 綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 2.2, 2.3, 3.1, 4.1_
  - _Boundary: 容許清單加 `.mc-age`_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 showcase-snapshot | 不是，只是改同一個檔案 `src/web/App.tsx` | 不用等 |
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json` | 不用等 |
| #1077 relations-open-only | 不是，只是改同一個檔案 `src/web/App.tsx` | 不用等 |

兩塊互相獨立，不互掛 `--blocked-by`。
