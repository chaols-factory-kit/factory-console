import type { ReactNode } from "react";
import css from "./QueueCheckChip.module.css";

// 清單裡還沒定的那幾張卡多加這個 class。
export const CHECKING_CARD = css.card ?? "";
// 待決定卡裡還沒定的那一列多加這個 class。
export const CHECKING_ROW = css.row ?? "";

// 合併佇列還沒讀到時的標記，放在「合併中」標記的位置。什麼時候畫由呼叫端照 isQueueChecking 決定。
export function QueueCheckChip({ fact }: { fact?: string | undefined } = {}): ReactNode {
  return (
    <span className={css.chip} data-queue-chip="" data-fact={fact}>
      確認是否在合併中
    </span>
  );
}
