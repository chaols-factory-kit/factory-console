# 實作任務 — showcase-auto-build

- [x] 1. 自動更新建展示版
- [x] 1.1 在 `run.mjs` 加展示版建置與掃描
  - `realDeps` 加 `npm.buildShowcase(dir)`（`npm run build:showcase`）與 `showcase.scan(dir)`（呼叫 `scripts/showcase/scan.mjs` 的 `scanSnapshot`，回乾淨與否的布林）
  - 在 `npm.build` 成功之後、改名換上去之前，建展示版；失敗就記 `showcase showcase-build-failed` 並移除 `dist/showcase`
  - 建置成功才掃描；命中或掃描丟例外，就記 `showcase showcase-scan-failed` 並移除 `dist/showcase`
  - 展示版這一段不寫 `last-failed`、不 `dropTmp`、結局照樣報 `ok`
  - 可觀察完成狀態：假依賴的測試中，呼叫順序是 build → buildShowcase → scan → rename；建置失敗與掃描命中兩種情況下，紀錄行恰好多一行、只有「時間 步驟 錯誤種類」三欄，`last-failed` 沒寫，`current` 指到新的一版，`dist/showcase` 被移除；控制台 `build` 失敗時 `buildShowcase` 沒被叫；`showcase.scan` 對含 `127.0.0.1` 的目錄回 `false`、對乾淨目錄回 `true`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5_
  - _Boundary: 自動更新建展示版_
  - 驗證：沒有可操作的畫面，證據指向測試

- [ ] 2. 部署文件
- [ ] 2.1 改 `deploy/README.md` 展示版快照那一節
  - 安裝第 1 步改成：自動更新會在每一版建展示版；手動 `npm run build:showcase` 只在第一次安裝、還沒經過自動更新時需要
  - 加一段：展示版建置失敗或掃描命中時，排程停在「沒有 index.html」，紀錄在 `journalctl --user -u factory-console-update`，搜 `showcase-build-failed` 或 `showcase-scan-failed`
  - 可觀察完成狀態：`deploy/README.md` 的「展示版快照」那一節含 `showcase-build-failed` 與 `showcase-scan-failed` 兩個字串、含「第一次安裝」的說明，安裝第 1 步不再把手動建當成每次都要做；既有的 `scripts/auto-update/tech-spec.test.mjs` 仍綠
  - _Requirements: 4.1, 4.2, 4.3_
  - _Boundary: 部署文件_
  - 驗證：沒有可操作的畫面，證據指向測試

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1018 showcase-snapshot | 只是改同一個檔案 `deploy/README.md`，加的不是同一個東西。#1018 已合併。不用等 |
