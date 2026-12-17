import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { staleMain, staleSub } from "./UpdatedAt.tsx";
import type { Stale } from "./usePoll.ts";

// 重讀失敗時頁面上方的橫幅。一行：圖示、文字。沒有問號（#1724）。不放失敗原因。
// 一律是中級：橘框淡橘底。
export function StaleBanner({ stale, intervalMs }: { stale: Stale | null; intervalMs: number }): ReactNode {
  if (stale === null) return null;
  return (
    <div className="stale-banner banner banner-medium" role="region" aria-label="重讀失敗">
      <p className="stale-line">
        <Icon of={Warn} /> <span className="banner-main">{staleMain(stale.at)}</span>
        {" · "}
        <span className="banner-sub">{staleSub(intervalMs)}</span>
      </p>
    </div>
  );
}
