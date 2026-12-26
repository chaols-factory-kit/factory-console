import type { ReactNode } from "react";
import css from "./QueuePendingBanner.module.css";

// 進去之後合併佇列還沒讀到：說明為什麼沒有「合併中」標示。不讓它被讀成沒在排隊。
// 什麼時候畫由呼叫端決定（App 的 queuePending）。見 specs/load-queue-late/design.md B。
export function QueuePendingBanner({ show }: { show: boolean }): ReactNode {
  if (!show) return null;
  return (
    <div className={css.bar} role="status">
      <span className={css.dot} aria-hidden="true" />
      <span>合併佇列還在讀。讀完之前，卡片先不標「合併中」，停在驗證關卡的先標「確認是否在合併中」。</span>
    </div>
  );
}
