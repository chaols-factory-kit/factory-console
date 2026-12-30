# 設計文件 — machine-address

## 1. Overview

**要你判斷三件事**，都在第 11 節：主機在 WSL 裡怎麼知道自己看到的是不是區域網路位址、輔機位址只認 IPv4、位址讀取用系統的 `ssh -G`。做法是：server 多一個唯讀介面，回每一台的位址，只有數字或「沒有」。設定選單與頭像選單讀同一個介面，名稱下一行寫位址。公開展示版的快照不收這個介面。控制台不連輔機、不讀金鑰。

## 2. Goals / Non-Goals

**做：**

- 設定選單的「工人數」變成標題，下面一台一列，名稱下一行寫位址。
- 頭像選單的「機器」寫同一個位址，手機一起改。
- 預覽用假位址，展示版沒有位址。

**不做：**

- 首頁卡片、任務頁、用量頁不寫位址。
- 不顯示帳號、金鑰、機器名稱。
- 不改派工、不改 `factory.json` 的格式、不改 `/api/machines` 與 `/api/settings` 的回應。
- 不定時重讀位址。開選單時讀一次。

## 3. Boundary Commitments

| Boundary | 內容 | 有沒有畫面 |
|---|---|---|
| B1 位址來源 | server 讀位址、唯讀介面、前端讀取與共用的兩行名稱元件、假位址、展示版排除 | 沒有 |
| B2 設定選單 | 標題、兩行名稱、對齊 | 有 |
| B3 頭像選單 | 「機器」那張表寫位址、欄寬、對齊（電腦與手機） | 有 |

順序：B1 先做。B2 與 B3 都等 B1，彼此不用等。

## 4. Architecture

```mermaid
flowchart LR
  C[C] --> S[S]
  A[A] --> S
  H[H] --> C
  H --> A
  S --> R[R]
  S --> F[F]
  R --> N[N]
  R --> W[W]
  R --> G[G]
  X[X] -. 不收 .-> S
```

| 代號 | 是什麼 |
|---|---|
| C | 設定選單（`SettingsContent`） |
| A | 頭像選單的機器表（`MachinesTable`，電腦與手機共用） |
| H | 共用的兩行名稱元件 |
| S | `GET /api/machines/addresses` |
| R | 真的讀取器，只在 github 模式建 |
| F | 預覽的假位址檔 `seed/addresses/` |
| N | 本機的網路介面（主機） |
| W | `wslinfo --networking-mode`（主機在 WSL 時） |
| G | `ssh -G` 與名稱查詢（輔機） |
| X | 展示版的快照 |

三條由架構守住的規則：

| 規則 | 怎麼守 |
|---|---|
| 展示版拿不到位址 | 位址只在這一個新介面裡。快照只抓白名單上的路徑，白名單不加它。展示版的畫面不叫它 |
| 預覽不讀真位址 | seed 模式不建真的讀取器，介面只讀 `seed/addresses/` |
| 瀏覽器拿不到帳號、金鑰、名稱 | 回應的每一個值出去之前過同一個檢查：是 IPv4 而且不是本機位址，否則是 `null` |

## 5. File Structure Plan

| 檔案 | 新增或改 | Boundary | 做什麼 |
|---|---|---|---|
| `src/shared/machines.ts` | 改 | B1 | 加 `AddressesResponse` |
| `src/server/local/addresses.ts` | 新增 | B1 | 真的讀取器 |
| `src/server/local/addresses.test.ts` | 新增 | B1 | 判法、不外流、次數 |
| `src/server/routes/addresses.ts` | 新增 | B1 | 唯讀介面 |
| `src/server/routes.addresses.test.ts` | 新增 | B1 | github 與 seed 兩種模式 |
| `src/server/app.ts` | 改 | B1 | 掛上介面 |
| `src/server/main.ts` | 改 | B1 | github 模式建讀取器 |
| `src/web/machines/useAddresses.ts` | 新增 | B1 | 前端讀取與位址那一行的字 |
| `src/web/machines/MachineName.tsx` | 新增 | B1 | 名稱加位址兩行 |
| `src/web/machines/MachineName.module.css` | 新增 | B1 | 兩行的樣式 |
| `src/web/machines/addresses.test.tsx` | 新增 | B1 | 四種字、展示版不叫 |
| `seed/addresses/default.json` | 新增 | B1 | 假位址 |
| `seed/addresses/fail.json` | 新增 | B1 | 第一台輔機讀不到 |
| `seed/addresses/fail-main.json` | 新增 | B1 | 主機讀不到 |
| `seed/addresses/long.json` | 新增 | B1 | 最長的位址 |
| `scripts/seed-verify.mjs` | 改 | B1 | 檢查假位址檔齊全 |
| `scripts/showcase/allowlist.mjs` | 改 | B1 | 明列不收這個介面與理由 |
| `scripts/showcase/snapshot.test.mjs` | 改 | B1 | 快照裡沒有任何位址 |
| `.factory/scenarios/3272-machine-address.json` | 新增 | B1 | 登記預覽情境 |
| `src/web/settings/SettingsContent.tsx` | 改 | B2 | 標題、兩行名稱 |
| `src/web/settings/SettingsContent.helpers.test.tsx` | 改 | B2 | 新的字與位址 |
| `src/web/styles.css` | 改 | B2 | 設定列的位址字級 |
| `seed/factory/factory-helpers-two.json` | 新增 | B2 | 兩台輔機的設定情境 |
| `src/web/nav/MachinesTable.tsx` | 改 | B3 | 名稱欄寫位址 |
| `src/web/nav/MachinesTable.module.css` | 改 | B3 | 欄寬與置中 |
| `src/web/nav/MachinesTable.test.tsx` | 改 | B3 | 電腦與手機 |
| `src/web/nav/MachinesTable.showcase.test.tsx` | 改 | B3 | 展示版沒有位址那一行 |

`seed/factory/factory-helpers-two.json` 的檢查也寫在 `scripts/seed-verify.mjs`，由 B2 加。

## 6. Components & Interfaces

### B1 位址來源（Full Block）

**介面**

```ts
// GET /api/machines/addresses，Cache-Control: no-store
export interface AddressesResponse {
  addresses: Record<string, string | null>; // 鍵同 MachineRow.key："main"、"h0"、"h1"…
}
```

- 沒有登記輔機回 `{ "addresses": {} }`，不讀任何位址。
- `null` 就是讀不到。回應沒有錯誤訊息欄：`ssh` 的錯誤訊息帶帳號與機器名稱。
- 跟其他讀取一樣在 `guard` 後面。區網模式有配對時要先配對。

**輔機清單。** 讀本機的 `.factory/factory.json`，用既有的 `registered()` 判。派工連輔機用的也是這一份。`ssh` 欄從同一份清單照順序拿。`registered()` 不改。

**主機位址**，由上往下第一個成立的：

| 情況 | 結果 |
|---|---|
| 在 WSL 裡（系統版本字串含 `microsoft`），網路模式問不到 | `null` |
| 在 WSL 裡，網路模式不是 `mirrored` 也不是 `bridged` | `null` |
| 拿掉容器的虛擬介面（`docker*`、`br-*`、`veth*`、`virbr*`）後，`pickLanAddress` 丟錯 | `null` |
| 其他 | `pickLanAddress` 的結果 |

`pickLanAddress` 照舊用，不改它。每次讀都重新拿網路介面，位址換了下一次就對。

**輔機位址**

1. 跑 `ssh -G -- <ssh 欄>`。它只印出套用後的連線設定，不連線。只取 `hostname` 與 `proxyjump` 兩行，其他丟掉。
2. 有 `proxyjump`（`none` 當成沒有）：取逗號分開的**最後一段**，去掉 `ssh://`、`帳號@`、`:埠`，剩下的主機名再跑一次 `ssh -G`，取它的 `hostname`。只做這一層。
3. 沒有 `proxyjump`：用第 1 步的 `hostname`。
4. 是名稱就查它的 IPv4。
5. 結果是 `127.` 開頭、`0.` 開頭、IPv6、查不到、任何一步失敗或超過 3 秒：`null`。

第 2 步拿到的主機名是空的，或以 `-` 開頭：`null`。

**呼叫方式。** 用 `execFile`，不經過 shell。

**暫存。** 結果在 server 留 60 秒。同時進來的請求共用同一次讀取。

**依賴注入。** 網路介面、WSL 判斷、`ssh -G`、名稱查詢都從參數給。測試用假的。

**前端**

```ts
type AddressState = "withheld" | "loading" | "failed" | Record<string, string | null>;
useAddresses(enabled: boolean): AddressState   // enabled 變成 true 時讀一次
addressText(state, key): string | undefined
```

| state | `addressText` | 畫面 |
|---|---|---|
| `withheld`（展示版） | `undefined` | 只有名稱 |
| `loading` | `""` | 第二行空著，高度照留 |
| `failed`，或那一鍵是 `null` 或沒有 | `位址讀取失敗` | |
| 有值 | 那個位址 | |

展示版不發請求。網址上的 `seed-address` 只認小寫字母與連字號，照 `seed-machines` 的做法帶給介面。

`MachineName({ label, address })`：`address` 是 `undefined` 只畫名稱；否則畫兩行，行高固定，第二行灰色小字，不折行、不截斷。灰色用既有的 dimmed 顏色，亮色與深色跟著主題換。

**預覽。** 假位址檔的格式就是回應的格式。`default` 是 `main`、`h0`、`h1` 三筆文件用保留位址（`192.0.2.x`）。`long` 全部是 `255.255.255.255`。情境名稱不認得就用 `default`。

### B2 設定選單（Summary Only）

有輔機時，工人數那一段上面加標題「工人數」，用「決定模式」同一個樣式。每一列的名稱換成 `MachineName`，列本來就是上下置中。數字框的無障礙名稱、存檔列的字、「不派工」、錯誤訊息都不變。沒有輔機時整段照舊，也不讀位址。

| 畫面欄位 | 從哪裡來 |
|---|---|
| 要不要畫標題與位址 | `GateSettings.helpers.length > 0` |
| 主機的名稱 | 固定字「主機」 |
| 輔機的名稱 | `GateSettings.helpers[i].label` |
| 位址 | `AddressesResponse.addresses`，主機 `main`，第 i 台 `h${i}` |
| 數字框 | `GateSettings.parallel`、`helpers[i].slots`（照舊） |
| 不派工、存檔列、錯誤 | 照舊 |

### B3 頭像選單（Summary Only）

`MachinesTable` 自己叫 `useAddresses`，名稱欄換成 `MachineName`。電腦與手機用同一個元件，兩邊一起改，選單本身不用動。有位址那一行時，名稱欄固定 96 px，後面三欄平分剩下的寬，整列上下置中。展示版沒有位址那一行，欄寬照舊。

| 畫面欄位 | 從哪裡來 |
|---|---|
| 名稱 | `MachineLine.label`（照舊） |
| 位址 | `AddressesResponse.addresses[MachineLine.key]` |
| 工人、CPU、記憶體、進度條 | `MachineLine.cells`（照舊） |
| 連不上、讀取中、讀取失敗的字 | `MachineLine.whole`（照舊）。位址不看狀態，照樣寫 |

## 7. Data Models

不新增儲存的資料。`factory.json` 不改，位址不寫進任何檔案。只新增回應型別 `AddressesResponse`。

## 8. System Flows

```mermaid
flowchart TD
  a[a] --> b{b}
  b -- 否 --> z[z]
  b -- 是 --> c[c]
  c --> d{d}
  d -- 是 --> e[e]
  d -- 否 --> f[f]
  f --> e
```

| 代號 | 是什麼 |
|---|---|
| a | 廠主打開設定選單或頭像選單 |
| b | 有登記輔機嗎 |
| z | 照舊，不讀位址 |
| c | 前端叫一次介面，第二行先空著 |
| d | server 60 秒內讀過嗎 |
| e | 回位址，寫上去 |
| f | 讀主機與每一台輔機 |

**多久一次 × 一次多貴**

| | |
|---|---|
| 多久被叫一次 | 每打開一次選單一次。開著不重讀，不輪詢 |
| server 一次做多少 | 60 秒內最多真的讀一次。一次是：網路介面一次、`wslinfo` 最多 1 次、每一台輔機 `ssh -G` 最多 2 次加名稱查詢最多 1 次 |
| 一台輔機時的上限 | 每分鐘 3 個子程序 |

## 9. Testing Strategy

跑 `npm test`。樣本與測試一律用假位址。主機位址的測試要私有網段才過得了判斷，用編出來的值。

| 測什麼 | 怎麼算過 |
|---|---|
| 有 `ProxyJump` | 寫最後一跳那一台的位址，一段與多段都測 |
| 沒有 `ProxyJump` | 寫設定的位址 |
| 本機位址與查不到 | `127.0.0.1`、`localhost`、查詢失敗、逾時、沒有中間那一跳而設定是本機位址，全部是 `null` |
| 主機在 WSL | `nat` 與問不到是 `null`；`mirrored` 寫位址；虛擬介面排在前面也不寫它 |
| 不外流 | 假的 `ssh -G` 輸出帶帳號、金鑰路徑、機器名稱，回應裡都找不到 |
| 預覽 | seed 模式下真的讀取器一次都沒被叫 |
| 展示版 | 快照的任何檔案沒有那幾個假位址；展示版畫面不發請求 |
| 請求預算（server） | 60 秒內叫 10 次，`ssh -G` 次數跟叫 1 次一樣 |
| 請求預算（畫面） | 選單開著、畫面重讀好幾輪，位址介面只被叫 1 次 |
| 兩個選單 | 同一份回應畫出同樣的位址 |

對齊、390 px 不左右捲、亮色與深色，由驗證站看截圖。

## 10. Integration & Migration Notes

- 沒有資料要搬。B1 合併後畫面沒有變化；B2、B3 各自合併各自看得到。
- 上線後開一次頭像選單，確認主機那一列是區域網路的位址。看到「位址讀取失敗」就開一筆任務。

## 11. Open Questions / Risks

**要你判斷的三件**

| # | 事情 | 這份的做法 | 不同意的話 |
|---|---|---|---|
| 1 | 主機在 WSL 裡，內部位址跟區域網路位址長得很像，只看位址分不出來 | 問 WSL 自己的 `wslinfo --networking-mode`。`nat` 就寫「位址讀取失敗」。它是 WSL 內附的工具，不是呼叫 Windows 的程式 | 不問的話，WSL 換回預設網路時會寫出內部位址，違反 Requirement 4 第 3 條 |
| 2 | 輔機連線設定可能寫 IPv6 | 只認 IPv4，IPv6 寫「位址讀取失敗」。IPv6 太長，手機放不下一行 | 要寫 IPv6 就得讓位址折行，改 Requirement 3 第 3 條 |
| 3 | 輔機位址從哪裡讀 | 問系統的 `ssh -G`，不自己解析連線設定檔。它不連線、不讀金鑰 | 自己解析要處理引入檔與萬用字元，容易寫錯位址 |

**沒有驗過的**

- 工人沒有在那台主機上跑過 `wslinfo` 與 `ssh -G`。決定留言只確認了系統看得到區域網路的位址。上線後看到「位址讀取失敗」，先查這兩個指令。

**風險**

| 風險 | 影響 |
|---|---|
| 主機裝了 VPN，它的介面排在前面 | 主機寫 VPN 的位址。配對網址現在也是這個取法 |
| 控制台本機的 `factory.json` 落後 GitHub，而輔機的順序剛換過 | 設定選單的位址短暫對錯台。派工下一輪拉新版就好 |
| 派工用環境變數 `FAC_SSH` 換了連線設定檔 | 控制台讀的是預設的那一份，可能寫「位址讀取失敗」 |
| 能打開控制台的人都看得到兩台的位址 | 廠主在討論時看過這一點 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.4、1.5、1.6、1.7、1.8、1.9、1.10、1.12 | B2 |
| 1.3、1.11 | B2（畫）、B1（字與 `null`） |
| 2.1、2.3、2.4、2.5、2.6、2.8 | B3 |
| 2.2 | B1（同一個介面與元件）、B3 |
| 2.7 | B3（畫）、B1 |
| 3.1、3.2 | B3 |
| 3.3 | B3、B1（元件不截斷） |
| 3.4、3.5 | B2、B3、B1（顏色） |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.12 | B1 |
| 4.8、4.9 | B1 |
| 4.10、4.11 | B1 |
| 4.13、4.14 | B1（字與元件）、B2、B3 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案（`app.ts`、`main.ts` 各掛自己的路由） | 不用等 |
| #3082 | 不是，只是改同一個檔案（`app.ts`、`main.ts` 各掛自己的路由） | 不用等 |
| #3255 | 不是，只是改同一個檔案。它加的是輔機過去紀錄的路徑與檢查，沒有位址 | 不用等 |
