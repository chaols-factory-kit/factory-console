# 技術設計 — ready-home-height

## 1. Overview

首頁登記的只有 `tasks`、`relations`。首頁最上面兩塊會在 `data-ready` 之後才決定出不出現：額度橫幅（`useQuota` 第一次讀回來）、讀取缺口標示（第一次輪詢帶回 `gaps` 取代進入時的 `loadGaps`）。這一份補兩項登記，再加一條測試守住。不改 `ReadyRegistry` 的規則。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 首頁補 `quota`、`gaps` 兩項登記 | 改 `ReadyRegistry` 機制 |
| `useQuota` 多吐一個「第一次讀完」的訊號 | 改額度橫幅的顯示規則（含重讀時 `active` 為假就回 null） |
| 一條測試：首頁頂端非同步區塊都有登記 | 手機首頁、其他頁、等一段時間 |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 首頁補登記 | `useQuota` 的 settled 訊號、`App.tsx` 首頁那一支補兩個 `ReadyWhen` |
| 2 | 守門測試 | 首頁頂端非同步區塊與登記項目對照的測試 |

順序：1 → 2。第 2 塊要引用第 1 塊新增的登記 key。

## 4. Architecture

登記全在 `App.tsx` 首頁那一支（既有 `tasks`、`relations` 旁邊）。資料與請求都不新增：額度本來就讀，輪詢本來就跑。只是把它們「第一次有結果」接進既有登記處。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/quota/useQuota.ts` | 新增 `useQuotaState`，回 `{ quota, settled }`；`useQuota` 包它，簽名不變 |
| `src/web/App.tsx` | 首頁那一支加 `quota`、`gaps` 兩個 `ReadyWhen` |
| `src/web/ready/homeRegistry.test.tsx` | 新增。守門測試 |

## 6. Components & Interfaces

### 6.1 `useQuotaState`（Full Block）

`useQuotaState(active, tick): { quota: Quota | null; settled: boolean }`

| 欄位 | 從哪來 |
|---|---|
| `quota` | 與 `useQuota` 現在回的一樣（`active ? quota : null`） |
| `settled` | 新增。第一次 `fetchQuota` 結束（成功、回 null、拒絕都算）就為真，之後不回頭。換 `tick` 重讀不重設 |

邊界條件：`active` 一直為假時 `settled` 維持假（沒讀就沒結果）。`fetchQuota` 被 abort 不算結束。

### 6.2 首頁登記（Full Block）

| key | done 條件 | 資料來源 |
|---|---|---|
| `quota` | `poll.rate` 有值，或 `useQuotaState` 的 `settled` | `usePoll` 的 `rate`、`useQuotaState` |
| `gaps` | `poll.polled`，或 `poll.stale !== null`，或 `poll.status === "off"` | `usePoll` 既有欄位 |

`gaps` 的意思是：第一次輪詢有了結果（成功或失敗）、或根本不輪詢，標示的內容就不會再被第一次輪詢換掉。失敗時內容停在進入時的 `loadGaps`，也算定了。

### 6.3 守門測試（Summary Only）

掛 `Home` 外面那一層的首頁，讓每一塊頂端非同步來源各自還沒完成，斷言 `data-ready` 不出現；逐一完成才出現。再加一條：頂端區塊清單（Credential、Quota、LoadGap）每一項在測試裡有對應的登記 key，新增一塊沒登記清單就對不上而紅。

## 7. Data Models

沒有新的資料模型。

## 8. System Flows

進入首頁 → `tasks`、`relations` 完成 → 額度第一次讀回、第一次輪詢有結果 → 四項全完成 → 放 `data-ready`。放了就閂住（既有規則），之後 10 秒重讀、額度重讀都不收回。

被叫的頻率：額度與輪詢本來就在跑，這一份**不新增請求**。登記是記憶體內的 reducer，隨渲染一次一個 dispatch，只在 `done` 變的時候發生，不是每秒。`useQuotaState` 多一個布林狀態，只變一次。

## 9. Testing Strategy

| 測試 | 對到 |
|---|---|
| 額度還沒讀完時沒有 `data-ready`，讀完（有額度、沒額度、失敗）才有 | R1.2、R2.3、R1.4 |
| 輪詢還沒有結果時沒有，成功、失敗、不輪詢都算完成 | R1.1、R1.4 |
| 放了之後額度重讀、輪詢重讀，標記留著 | R2.1、R2.2 |
| 放了之後頂端區塊數量不變 | R1.3 |
| 頂端區塊清單對登記 key | R3.1、R3.2 |

這些都在 `commands.test` 裡（R3.3）。沒有新的請求預算測試：本份不新增輪詢、計時器或路由。

## 10. Integration & Migration Notes

沒有資料遷移。第 1 塊合併後 CI 綠（既有測試不動簽名）；第 2 塊在其後。

## 11. Open Questions / Risks

- 差異圖不在規格站的 worktree，3903 與 3999 之間那 96 像素是不是這兩塊，沒有在圖上對過。實作站若能讀到 `.factory/evidence/pr-1334/run2/`，先對；對出來是別的區塊，停下來回規格站。
- `useQuota` 在 `active` 為假（輪詢重讀中）時回 null，橫幅會在每次重讀消失又出現，這本身就會讓高度跳。這一份照 R2 只保證標記不收回，不改它；若證據顯示重讀也在跳，另開一筆任務。
- `gaps` 的 done 條件讀的是 `usePoll` 的 `polled`、`stale`、`status`；實作站要確認首次輪詢在預覽（seed 模式、GitHub 模式）都會走到其中一個，否則標記永遠不放。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.2 `gaps` |
| R1.2 | 6.1、6.2 `quota` |
| R1.3 | 6.2（兩項都完成才放） |
| R1.4 | 6.2、既有 `allDone` |
| R2.1 | 既有閂鎖、6.2 |
| R2.2 | 6.1（`settled` 不回頭） |
| R2.3 | 6.1（失敗也算結束） |
| R3.1、R3.2 | 6.3 |
| R3.3 | 第 9 節 |

## 跟別的規格重疊

待 `push-spec.sh` 比對；有印出編號就在這裡補。
