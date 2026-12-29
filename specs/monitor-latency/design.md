# 設計文件 — monitor-latency

## 1. Overview

控制台日誌的一般行多記 `ms`（這次花幾毫秒）。`traffic` 指令從日誌算出每條路徑的中位數與最慢，另外列出 `/api/load` 的舊用時。監控站把數字記進工廠帳本。`SPEC.md` 不變量 12 先改字，日誌才開始記。

需求那一道的問題 1，廠主已經答了：多記「花幾毫秒」。

## 2. Goals / Non-Goals

**做：**
- 改不變量 12 的字
- 一般行多一個 `ms`，量到回應送完或連線中斷
- `traffic` 多輸出中位數、最慢、次數
- 在 `CLAUDE.md`「這個產品」寫明帳本怎麼記

**不做：**
- 不定「多慢算慢」，不開任務，不提醒
- 不改畫面與監控報告
- 不改 `factory.json`、`run-worker.sh`、`fac-monitor`
- 不改 `/api/load` 用時行的形狀
- 不改 `errors` 指令的輸出

## 3. Boundary Commitments

| Boundary | 做什麼 | 等誰 |
|---|---|---|
| A. 不變量字句 | 改 `SPEC.md` 不變量 12。照廠主規矩，這是單獨一筆任務 | 不用等 |
| B. 日誌記毫秒 | 一般行多 `ms`，讀與寫兩邊都認得 | A |
| C. 指令與帳本 | `traffic` 輸出數字，`CLAUDE.md` 寫帳本記法 | B |

A 排第一：日誌開始記毫秒之前，不變量就要准它。

## 4. Architecture

```mermaid
flowchart LR
  A --> B --> C --> D --> E
```

| 代號 | 是什麼 |
|---|---|
| A | 日誌中介層：記開始時間，等回應送完或連線中斷 |
| B | 寫入器：附加一行，保留 30 天（不改） |
| C | 本機日誌檔 |
| D | `traffic` 指令：讀日誌、算數字、輸出 JSON |
| E | 監控站：記進帳本 |

| 決定 | 理由 |
|---|---|
| 掛在 Node 回應物件的 `close` 事件，不包回應內容 | 正常送完與中途中斷都會觸發。回應本身一個字不動，分段送與一次送都一樣 |
| `close` 的監聽在呼叫下一層之前就掛上 | 連線可能在路由還沒做完時就斷了。之後才掛會漏掉那一行 |
| 量時間用單調時鐘 `performance.now()` | 系統時間被調整也不會量出負數 |
| 欄位叫 `ms`，一般行變五個欄位 | 用時行已經有自己的兩個毫秒欄位，不混用 |
| 舊的四欄位一般行照舊合格 | 日誌保留 30 天，上線後舊行還在 |

## 5. File Structure Plan

| 檔案 | Boundary | 做什麼 |
|---|---|---|
| `SPEC.md` | A | 只改不變量表第 12 列 |
| `src/shared/specInvariants.test.ts` | A | 它逐字比對第 1 到 12 條。改第 12 條那一句 |
| `src/server/monitor-log/record.ts` | B | 一般行加選填的 `ms`，`checkLine` 認得 |
| `src/server/monitor-log/record.test.ts` | B | 兩種一般行與不合格的 `ms` |
| `src/server/monitor-log/middleware.ts` | B | 量時間，送完或中斷才寫 |
| `src/server/monitor-log/middleware.test.ts` | B | 送完、中斷、寫入失敗、沒有 Node 回應物件 |
| `src/server/monitor-log/wiring.test.ts` | B | 一般行的欄位清單多 `ms` |
| `src/server/wiring.test.ts` | B | 同上 |
| `docs/tech-spec.md` | B | 目錄結構表 `monitor-log/` 那一列寫明記花幾毫秒 |
| `src/server/monitor-log/summarize.ts` | C | 算中位數、最慢、次數 |
| `src/server/monitor-log/summarize.test.ts` | C | 時間窗、舊行、用時行、中位數 |
| `scripts/monitor-sources.test.mjs` | C | 直接跑原始碼指令，看得到新欄位 |
| `CLAUDE.md` | C | 「這個產品」加一節：帳本怎麼記這些數字 |

## 6. Components & Interfaces

### A. 不變量字句（Summary Only）

不變量表第 12 列改成「控制台寫的本機日誌只含時間、路徑樣板、狀態碼、錯誤種類、花幾毫秒。」其他列的字與編號不動。守著原文的那一支測試同一筆改，CI 才過得了。

### B. 日誌記毫秒（Full Block）

**型別**

```ts
export interface RequestLogLine {
  t: string;
  path: string;
  status: number;
  kind: string;
  ms?: number; // 非負整數。舊行沒有；用時行不帶
}
```

**`checkLine` 認哪幾種**

| 形狀 | 結果 |
|---|---|
| 四欄位的一般行 | 合格，沒有 `ms` |
| 五欄位，多出來的是 `ms`，而且是非負整數 | 合格，帶 `ms` |
| 五欄位，`ms` 是負數、小數、字串 | 不合格 |
| 用時行的六欄位 | 照舊 |
| 其他欄位組合 | 不合格 |

**中介層**

介面不變：`monitorLog(writer)`。

| 時間點 | 做什麼 |
|---|---|
| 進來 | 記開始時間。拿得到 `c.env.outgoing` 就掛一次性的 `close` 監聽，記下結束時間 |
| 下一層回來 | 照舊取 `t`、`path`、`status`、`kind` |
| 之後 | `close` 已經發生就馬上寫；還沒就等它發生再寫 |
| 寫 | `ms` 是結束減開始，四捨五入成非負整數 |

| 條件 | 決定 |
|---|---|
| 回應正常送完 | `close` 觸發，寫一行 |
| 連線在送完之前中斷 | `close` 觸發，寫一行，`ms` 算到中斷為止 |
| 拿不到 `outgoing`（測試直接叫 app） | 下一層回來就寫，`ms` 算到那時 |
| 掛監聽失敗 | 同上 |
| 量時間失敗 | 那一行不帶 `ms`，照寫 |
| 寫入丟例外 | 吞掉。監聽函式裡丟出的例外會讓控制台停掉，所以一定包住 |
| 一個請求 | 只寫一行 |
| 預覽 | 沒有寫入器，中介層不掛。照舊 |

`t` 照舊是下一層回來的時間，不改成送完的時間。所以行的順序可能跟 `t` 不一致；讀的一側逐行看時間，不靠順序。

`createConsoleApp` 轉發請求時已經把 `env` 帶下去，不用改。

**欄位從哪裡來**

| 欄位 | 來源 |
|---|---|
| `t`、`path`、`status`、`kind` | 照舊 |
| `ms` | 中介層自己量的兩個時間相減 |

### C. 指令與帳本（Full Block）

**`trafficReport` 多兩個欄位**

```ts
interface Latency { median_ms: number; max_ms: number; count: number }
// by_route 照舊。
latency_by_route: Record<string, Latency>;
load_timing: Latency | null;
```

| 規則 | 決定 |
|---|---|
| 時間窗 | 跟 `by_route` 同一個 |
| `latency_by_route` | 只算帶 `ms` 的一般行，每一種狀態碼都算 |
| 某路徑沒有帶 `ms` 的行 | 這一格不出現那一條路徑 |
| `load_timing` | 窗內用時行，每一次是 `queue_ms + assemble_ms`。舊行一樣算 |
| 窗內沒有用時行 | `load_timing` 是 `null` |
| 用時行 | 照舊不進 `by_route`，也不進 `latency_by_route` |
| 中位數 | 排序後取中間。偶數筆取中間兩筆的平均，四捨五入成整數 |
| 沒有日誌檔 | `latency_by_route` 是空物件，`load_timing` 是 `null` |
| 略過行數 | 舊的四欄位行不算略過 |

這兩支檔案由 `node` 直接跑原始碼，不經建置，也不能引用外部套件。

`latency_by_route` 的 `/api/load` 是整個請求花多久；`load_timing` 是排隊加組裝。兩個分開列，不相加。

**欄位從哪裡來**

| 欄位 | 來源 |
|---|---|
| `latency_by_route` | `Summary.lines` 的 `path` 與 `ms` |
| `load_timing` | `Summary.timings` 的 `queue_ms` 與 `assemble_ms` |

**帳本記法（寫進 `CLAUDE.md`）**

| 規則 | 內容 |
|---|---|
| 放哪裡 | `docs/factory-log.md` 的「量測」那一節，在既有表格與它的補充下面 |
| 形狀 | 一行寫明 UTC 日期與時間窗，下面一張表：路徑、中位毫秒、最慢毫秒、次數 |
| 第一欄 | 一定是路徑。**不可以是日期**：派工把日期開頭的表格列當成量測列 |
| 列哪些 | `latency_by_route` 的每一條，加 `load_timing` 一列，名稱寫「`/api/load` 用時（排隊加組裝）」 |
| 沒有數字 | 寫一句「這一輪沒有用時數字」 |
| 變慢 | 只記數字，不開任務，不提醒 |
| 既有表格 | 一天一列、欄位不變 |

`fac-monitor` 3.1 寫「回應時間明顯變慢就開任務」。這座工廠在門檻定出來之前不做那一項。`CLAUDE.md` 要寫明蓋過它，不然監控站會照 skill 開任務。

## 7. Data Models

日誌的一行，有三種：

| 種類 | 欄位 |
|---|---|
| 舊的一般行 | `t`、`path`、`status`、`kind` |
| 新的一般行 | 上面四個加 `ms` |
| 用時行 | 上面四個加 `queue_ms`、`assemble_ms` |

控制台不新增任何檔案。日誌照舊保留 30 天。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 瀏覽器
  participant 中介層
  participant 路由
  participant 日誌
  瀏覽器->>中介層: 請求
  中介層->>中介層: 記開始時間、掛監聽
  中介層->>路由: 下一層
  路由-->>中介層: 回應物件
  中介層-->>瀏覽器: 送內容
  瀏覽器-->>中介層: 送完或中斷
  中介層->>日誌: 一行，含 ms
```

| 會被反覆叫的 | 多久一次 | 一次多做什麼 |
|---|---|---|
| 中介層 | 每個請求一次。畫面開著時每分鐘十幾次到幾十次 | 讀兩次時鐘、掛一個監聽、照舊附加一行 |
| `traffic` 指令 | 監控站每輪一次，一天約一次 | 照舊讀整份日誌一次，多排序一次 |

寫入次數與讀檔次數都沒有增加。

## 9. Testing Strategy

預覽不寫日誌（需求 1.6），這一筆也沒有改畫面。所以驗收全部靠測試，沒有要在預覽造的情境。

| 驗什麼 | 怎麼驗 |
|---|---|
| 量到送完 | 中介層測試傳一個假的 `outgoing`：`close` 之前日誌沒有行，之後有一行，`ms` 符合注入的時間 |
| 中斷 | 下一層還沒回來就 `close`，仍寫一行，`ms` 算到 `close` |
| 真的接得上 | 一條測試用 `@hono/node-server` 起在隨機埠，打一條分段送的路由，`ms` 大於等於分段的間隔 |
| 寫壞不影響回應 | 寫入器丟例外，回應照舊，沒有未接住的例外 |
| 只多這一個欄位 | 欄位清單逐一比對；帶編號與查詢參數的請求，日誌裡找不到 |
| 新舊行 | `checkLine` 與 `summarize` 混合三種行，略過行數是 0 |
| 中位數 | 奇數筆、偶數筆、一筆、零筆 |
| 監控站拿得到 | 直接跑原始碼指令，看得到 `latency_by_route` 與 `load_timing` |
| 請求預算 | 一個請求只呼叫寫入器一次；`traffic` 一次只讀日誌一次 |

## 10. Integration & Migration Notes

| 事 | 說明 |
|---|---|
| 上線順序 | A、B、C 依序合併 |
| 舊日誌 | 不轉換。舊的一般行只算次數；舊的用時行馬上有數字 |
| 退回舊版 | 舊版讀到帶 `ms` 的行會當成略過。退版那段期間次數會少算 |
| `#3204` | 它加開頁那一行，走同一個中介層，會自然帶 `ms`。它用 `checkLine` 判合格，所以照舊認得。後合併的那一筆跑對方的測試，並把寫死「四個欄位」的比對改成含 `ms` |

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 控制台重啟時還沒送完的請求，那一行會不見。以前送出前就寫了 | 接受。只影響換版那一瞬間 |
| 分段送的路徑，數字比畫面可以用的時間長 | 需求已定。帳本照實記 |
| 使用端讀得慢，數字會變大 | 只有廠主在本機或區網用。接受 |
| 帳本每天多幾十列 | 需求已定。之後定門檻時再收斂 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | B |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7、2.9 | C |
| 2.8 | B（讀的一側認舊行）、C（指令輸出） |
| 3.1、3.2、3.3 | C |
| 4.1、4.2 | A |

## 跟別的規格重疊

| 編號 | 對方要加的 | 怎麼辦 |
|---|---|---|
| #3204 | 中介層認路由指定的路徑樣板 | 不用等。改同一個檔案，加的不是同一個東西 |
