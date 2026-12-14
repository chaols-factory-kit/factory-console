import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { formatClock } from "../time.ts";
import type { Stale } from "./usePoll.ts";

// 只回傳文字。警告圖示由呼叫端畫。
export const staleText = (at: string, intervalMs: number): string =>
  `重讀失敗，畫面停在 ${formatClock(at)} · 每 ${intervalMs / 1000} 秒重試`;

// 首頁頂端一行：最後一次成功讀到的時間與重讀間隔；讀不到時換成警告。
// 文字、圖示、框線三樣一起，不只靠顏色。
export function UpdatedAt({ lastOk, intervalMs, stale }: { lastOk: string | null; intervalMs: number; stale: Stale | null }): ReactNode {
  if (stale !== null) {
    return (
      <p className="updated-at updated-at-stale" role="status">
        <Icon of={Warn} /> {staleText(stale.at, intervalMs)}
      </p>
    );
  }
  const secs = intervalMs / 1000;
  return (
    <p className="updated-at" role="status">
      {lastOk === null ? "還沒有讀到時間" : `${formatClock(lastOk)} 更新`} · 每 {secs} 秒重讀
    </p>
  );
}
