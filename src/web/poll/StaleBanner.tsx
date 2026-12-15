import type { ReactNode } from "react";
import { HelpButton } from "../help/HelpButton.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { staleMain, staleSub } from "./UpdatedAt.tsx";
import type { Stale } from "./usePoll.ts";

export type StaleBannerLevel = "light" | "medium";

// 重讀失敗時頁面上方的橫幅。一行：圖示、文字、問號。不放失敗原因。
// light 是一行小字無框無底；medium 是橘框淡橘底（滿 5 分鐘升級用）。
export function StaleBanner({
  stale,
  intervalMs,
  level = "light",
}: {
  stale: Stale | null;
  intervalMs: number;
  level?: StaleBannerLevel;
}): ReactNode {
  if (stale === null) return null;
  return (
    <div className={`stale-banner banner banner-${level}`} role="region" aria-label="重讀失敗">
      <p className="stale-line">
        <Icon of={Warn} /> <span className="banner-main">{staleMain(stale.at)}</span>
        {" · "}
        <span className="banner-sub">{staleSub(intervalMs)}</span>
      </p>
      <HelpButton block="重讀" />
    </div>
  );
}
