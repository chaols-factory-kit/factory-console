import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { formatClock } from "../time.ts";
import type { Stale } from "./usePoll.ts";

// 只回傳文字。警告圖示由呼叫端畫。
// 拆成主句與次要兩半給橫幅分主次；staleText 把兩半接起來，文字跟原本逐字相同。
export const staleMain = (at: string): string => `畫面停在 ${formatClock(at)}，不是最新`;
export const staleSub = (intervalMs: number): string => `每 ${intervalMs / 1000} 秒自動重讀。`;
export const staleText = (at: string, intervalMs: number): string => `${staleMain(at)} · ${staleSub(intervalMs)}`;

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
