import type { ReactNode } from "react";
import type { Console, Quota } from "../../shared/model.ts";
import { CredentialBanner } from "../credential/CredentialBanner.tsx";
import type { LoadGap } from "../load/gaps.ts";
import { LoadGapBanner } from "../load/LoadGapBanner.tsx";
import { QueuePendingBanner } from "../load/QueuePendingBanner.tsx";
import { StaleBanner } from "../poll/StaleBanner.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import type { Stale } from "../poll/usePoll.ts";
import { QuotaBanner } from "../quota/QuotaBanner.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { RelationsBar } from "../relations/RelationsBar.tsx";
import type { VersionState } from "../version/useVersion.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";

// 手機的橫幅：順序與電腦版首頁（Home.tsx）相同。條件與文字都在那幾個元件裡。
// 關係提示列（RelationsBar）也在這裡，同一頁只有一條。
export interface MobileBannersProps {
  info?: Console | null;
  version?: VersionState;
  relations?: RelationsState;
  quota?: Quota | null;
  readAt?: PollStamp | null;
  gaps?: LoadGap[];
  queuePending?: boolean;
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
  queuePending = false,
  stale = null,
  intervalMs = POLL_INTERVAL_MS,
}: MobileBannersProps): ReactNode {
  return (
    <div className="m-banners">
      <CredentialBanner info={info} version={version} relations={relations} />
      <QuotaBanner quota={quota} readAt={readAt} />
      <QueuePendingBanner show={queuePending} />
      <LoadGapBanner gaps={gaps} />
      <RelationsBar />
      <StaleBanner stale={stale} intervalMs={intervalMs} />
    </div>
  );
}
