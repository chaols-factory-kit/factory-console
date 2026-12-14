# 實作任務 — ready-home-height

- [ ] 1. 首頁補登記
- [ ] 1.1 `useQuota` 多吐「第一次讀完」的訊號
  - 在 `src/web/quota/useQuota.ts` 新增 `useQuotaState(active, tick)`，回 `{ quota, settled }`；`useQuota` 改成包它，簽名與回傳不變
  - `settled` 在第一次 `fetchQuota` 結束（成功、回 null、拒絕）時變真，之後不回頭，換 `tick` 重讀不重設；被 abort 不算
  - 可觀察完成狀態：測試裡 `active` 為真、`fetchQuota` 還沒回時 `settled` 為假；回有額度、回 null、拒絕三種情況之後都為真；再換 `tick` 重讀的過程中它仍為真；`active` 一直為假時它維持假；既有 `quota.test.tsx` 照舊綠
  - _Requirements: 1.2, 2.2, 2.3_
  - _Boundary: 首頁補登記_
- [ ] 1.2 首頁補 `quota`、`gaps` 兩個登記
  - 在 `src/web/App.tsx` 首頁那一支、`tasks` 與 `relations` 旁邊加 `<ReadyWhen k="quota" …/>` 與 `<ReadyWhen k="gaps" …/>`
  - `quota` 的 done：`poll.rate` 有值，或 1.1 的 `settled`
  - `gaps` 的 done：`poll.polled`，或 `poll.stale !== null`，或 `poll.status === "off"`
  - 先對 `.factory/evidence/pr-1334/run2/`：能讀到就確認那 96 像素是這兩塊；對出來是別的區塊就停下來回規格站
  - 可觀察完成狀態：測試裡額度沒讀完或輪詢還沒有結果時首頁沒有 `data-ready`；兩者完成（含額度失敗、輪詢失敗、不輪詢）才有；放了之後額度重讀與輪詢重讀，`data-ready` 仍在；放了之後頂端區塊的數量不變
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3_
  - _Boundary: 首頁補登記_
- [ ] 2. 守門測試
- [ ] 2.1 首頁頂端非同步區塊都要登記
  - 新增 `src/web/ready/homeRegistry.test.tsx`：列出首頁頂端非同步區塊（Credential、Quota、LoadGap）與各自對應的登記 key，斷言首頁實際登記的 key 涵蓋清單
  - 可觀察完成狀態：把任一個登記從 `App.tsx` 拿掉，這條測試紅；首頁頂端清單多一塊而沒有登記 key，測試紅；它被 `.factory/checks.json` 的 `commands.test` 跑到
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: 守門測試_

## 跟別的規格重疊

待 `push-spec.sh` 比對；有印出編號就在這裡補。
