import { Stack } from "@mantine/core";
import type { ReactNode } from "react";
import type { Console, Quota, Task } from "../shared/model.ts";
import { CredentialBanner } from "./credential/CredentialBanner.tsx";
import { useDispatchHaltView } from "./halt/DispatchHaltContext.ts";
import { HaltBanner } from "./halt/HaltBanner.tsx";
import { mergesQuota } from "./halt/text.ts";
import type { VersionState } from "./version/useVersion.ts";
import { QuotaBanner } from "./quota/QuotaBanner.tsx";
import type { LoadGap } from "./load/gaps.ts";
import { LoadGapBanner } from "./load/LoadGapBanner.tsx";
import { QueuePendingBanner } from "./load/QueuePendingBanner.tsx";
import { PipelineMap } from "./map/PipelineMap.tsx";
import { StationDrawer } from "./map/StationDrawer.tsx";
import { BackCloses, useStationDrawer } from "./map/useStationDrawer.ts";
import { POLL_INTERVAL_MS } from "../shared/poll.ts";
import { StaleBanner } from "./poll/StaleBanner.tsx";
import type { PollStamp } from "./poll/stamps.ts";
import type { Stale } from "./poll/usePoll.ts";
import type { RelationsState } from "./relations/useRelations.ts";
import { StatusRow } from "./standing/StatusRow.tsx";
import { WaitingList } from "./standing/WaitingList.tsx";

export const NO_CREDENTIAL = "沒有憑證，按鈕不會送出";

// 首頁：一張產品產線圖，任務放在框裡。「開新任務」與「跑派工」在頂端那一條，不在這裡。
// 已完成的任務不在首頁列出；圖底部有「已完成 N 筆 →」連到已完成頁。
// now 是 server 給的現在；沒給就算不出等了多久（AgeBadge 寫「不知道等多久」）。
// pollAt 是最後一次輪詢成功的時間（poll.lastOk）；它一變，狀態那一列才重讀站內時間。
// gaps 是合併佇列、規格檔案、動作紀錄讀失敗的那幾類；有的話最上面多一條標示。
// queuePending：合併佇列還在讀，多一條細列。
// relations 給右欄每張卡的關聯那一行；沒給或讀不到，那一行寫「還沒有資料」。
export function Home({
  tasks,
  now = "",
  pollAt = null,
  stale = null,
  intervalMs = POLL_INTERVAL_MS,
  gaps = [],
  queuePending = false,
  relations,
  quota = null,
  info,
  version,
}: {
  info?: Console | null;
  version?: VersionState;
  quota?: Quota | null;
  tasks: Task[];
  now?: string;
  pollAt?: PollStamp | null;
  stale?: Stale | null;
  intervalMs?: number;
  gaps?: LoadGap[];
  queuePending?: boolean;
  relations?: RelationsState;
}): ReactNode {
  const { shown, toggle, close, initialScroll, onScroll } = useStationDrawer();
  const halt = useDispatchHaltView().data?.halt ?? null;

  return (
    <Stack gap="md" className="home-page">
      {/* 派工暫停放最上面。原因是 GitHub 額度時，額度橫幅併進這一條，不另外畫。 */}
      <HaltBanner quota={quota} readAt={pollAt} />
      <CredentialBanner info={info} version={version} relations={relations} />
      <QuotaBanner quota={mergesQuota(halt, quota) ? null : quota} readAt={pollAt} />
      <QueuePendingBanner show={queuePending} />
      <LoadGapBanner gaps={gaps} />
      {/* 重讀失敗只渲染一次，一律中級：在其他橫幅之後、狀態列之前。 */}
      <StaleBanner stale={stale} intervalMs={intervalMs} />
      <StatusRow tasks={tasks} now={now} pollAt={pollAt} gaps={gaps} {...(relations === undefined ? {} : { relations })} />
      <div className="standing-grid">
        <PipelineMap tasks={tasks} now={now} onPick={toggle} {...(relations === undefined ? {} : { relations })} />
        <WaitingList tasks={tasks} now={now} relations={relations} />
      </div>
      {shown === null ? null : <BackCloses onClose={close} />}
      {shown === null ? null : (
        <StationDrawer
          name={shown}
          tasks={tasks}
          now={now}
          {...(relations === undefined ? {} : { relations })}
          initialScroll={initialScroll}
          onScroll={onScroll}
          onClose={close}
        />
      )}
    </Stack>
  );
}
