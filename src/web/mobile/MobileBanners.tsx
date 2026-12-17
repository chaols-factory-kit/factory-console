import type { ReactNode } from "react";
import type { Console, Quota } from "../../shared/model.ts";
import { CredentialBanner } from "../credential/CredentialBanner.tsx";
import type { LoadGap } from "../load/gaps.ts";
import { LoadGapBanner } from "../load/LoadGapBanner.tsx";
import { escalateAfterMs, useStaleLevel } from "../poll/staleLevel.ts";
import { StaleBanner } from "../poll/StaleBanner.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import type { Stale } from "../poll/usePoll.ts";
import { QuotaBanner } from "../quota/QuotaBanner.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { RetryBar } from "../retry/RetryBar.tsx";
import type { VersionState } from "../version/useVersion.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";

// 手機的橫幅：順序與電腦版首頁（Home.tsx）相同。條件與文字都在那五個元件裡。
// 產線頁原本單獨的 RetryBar 也在這裡，同一頁只有一條。
export interface MobileBannersProps {
  info?: Console | null;
  version?: VersionState;
  relations?: RelationsState;
  quota?: Quota | null;
  readAt?: PollStamp | null;
  gaps?: LoadGap[];
  stale?: Stale | null;
  intervalMs?: number;
}

export function MobileBanners({
  info,
  version,
  relations,
  quota = null,
  readAt = null,
  gaps = [],
  stale = null,
  intervalMs = POLL_INTERVAL_MS,
}: MobileBannersProps): ReactNode {
  const staleLvl = useStaleLevel(stale, escalateAfterMs(info?.source, typeof window === "undefined" ? "" : window.location.search));
  return (
    <div className="m-banners">
      <CredentialBanner info={info} version={version} relations={relations} />
      <QuotaBanner quota={quota} readAt={readAt} />
      <LoadGapBanner gaps={gaps} />
      <RetryBar />
      <StaleBanner stale={stale} intervalMs={intervalMs} level={staleLvl ?? "light"} />
    </div>
  );
}
