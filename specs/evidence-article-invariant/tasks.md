# 實作任務 — evidence-article-invariant

- [x] 1. 不變量字句
- [x] 1.1 不變量 7 與照抄的兩處改成「PR 的證據文章一打開就是展開的」
  - 改 `SPEC.md` 不變量表第 7 列，寫「PR 的證據文章一打開就是展開的。」
  - 改 `README.md`「設計思維」照抄的那一行，寫「PR 的證據文章一打開就是展開的」
  - 改 `src/shared/specInvariants.test.ts` 第 7 條的預期字串
  - 其他不變量的字與編號不動
  - 可觀察完成狀態：`SPEC.md` 第 7 列與 `README.md` 那一行都是新句子；這兩個檔案與 `src/` 裡找不到「PR 的證據一打開就是展開的」；`npm test` 綠，`specInvariants.test.ts` 全過
  - _Requirements: 1.1, 1.2, 2.1, 2.2_
  - _Boundary: 不變量字句_
