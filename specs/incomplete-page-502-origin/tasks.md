# 實作任務 — incomplete-page-502-origin

- [ ] 1. 兩條路徑的恢復測試
  - _Depends: none_
- [ ] 1.1 用測試鎖住 `/api/notifications` 與 `/api/tasks` 自己恢復
  - 只改 `src/server/source/incomplete-response.test.ts`，沿用裡面假的 GitHub
  - 假的 GitHub 對 `POST /graphql` 的規格分支清單回「沒有任何規格分支」，現有測試照舊通過
  - 每一個測試起一個新的控制台，對同一條路徑打兩次
  - 照 `design.md` 第 9 節寫四個測試
  - 可觀察完成狀態：四個新測試與原有測試都通過。暫時拿掉 `src/server/source/conditional.ts` 的不完整判斷時，四個新測試都紅；改回去之後才 commit。PR 內文寫兩次的結果，PR 的變更只有那一支測試檔與 `tasks.md`
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - _Boundary: 兩條路徑的恢復測試_
