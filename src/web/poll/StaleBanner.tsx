import type { ReactNode } from "react";
import { HelpButton } from "../help/HelpButton.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { staleText } from "./UpdatedAt.tsx";
import type { Stale } from "./usePoll.ts";

// 重讀失敗時頁面上方的橫幅。一行：圖示、文字、問號。不放失敗原因。
export function StaleBanner({ stale, intervalMs }: { stale: Stale | null; intervalMs: number }): ReactNode {
  if (stale === null) return null;
  return (
    <div className="stale-banner" role="region" aria-label="重讀失敗">
      <p className="stale-line">
        <Icon of={Warn} /> {staleText(stale.at, intervalMs)}
      </p>
      <HelpButton block="重讀" />
    </div>
  );
}
