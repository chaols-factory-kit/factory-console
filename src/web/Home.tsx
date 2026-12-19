import { Stack } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Box as MapBox, Console, Quota, Task } from "../shared/model.ts";
import { CredentialBanner } from "./credential/CredentialBanner.tsx";
import type { VersionState } from "./version/useVersion.ts";
import { QuotaBanner } from "./quota/QuotaBanner.tsx";
import type { LoadGap } from "./load/gaps.ts";
import { LoadGapBanner } from "./load/LoadGapBanner.tsx";
import { PipelineMap, tasksInBox } from "./map/PipelineMap.tsx";
import { classifyQueued } from "./map/classify.ts";
import { type DrawerMemo, readDrawer, writeDrawer } from "./map/drawerHistory.ts";
import { StationDrawer } from "./map/StationDrawer.tsx";
import { POLL_INTERVAL_MS } from "../shared/poll.ts";
import { useBackCloses } from "./overlayHistory.ts";
import { useIsMobile } from "./useIsMobile.ts";
import { StaleBanner } from "./poll/StaleBanner.tsx";
import type { PollStamp } from "./poll/stamps.ts";
import type { Stale } from "./poll/usePoll.ts";
import type { RelationsState } from "./relations/useRelations.ts";
import { StatusRow } from "./standing/StatusRow.tsx";
import { WaitingList } from "./standing/WaitingList.tsx";

export const NO_CREDENTIAL = "沒有憑證，按鈕不會送出";

// 手機版回上一頁關抽屜。抽屜開著才掛，所以 useIsMobile 讀 window 不會碰到伺服端渲染。
// 子元件的 effect 比 Home 自己的先跑：先 push 那一筆，下面寫 history.state 的記憶才落在新的那一筆上。
function BackCloses({ onClose }: { onClose: () => void }): ReactNode {
  useBackCloses(true, onClose, useIsMobile());
  return null;
}

// 首頁：一張產品產線圖，任務放在框裡。「開新任務」與「跑派工」在頂端那一條，不在這裡。
// 已完成的任務不在首頁列出；圖底部有「已完成 N 筆 →」連到已完成頁。
// now 是 server 給的現在；沒給就算不出等了多久（AgeBadge 寫「不知道等多久」）。
// pollAt 是最後一次輪詢成功的時間（poll.lastOk）；它一變，狀態那一列才重讀站內時間。
// gaps 是規格檔案、動作紀錄讀失敗的那幾類；有的話最上面多一條標示。
// relations 給右欄每張卡的關聯那一行；沒給或讀不到，那一行寫「還沒有資料」。
export function Home({
  tasks,
  now = "",
  pollAt = null,
  stale = null,
  intervalMs = POLL_INTERVAL_MS,
  gaps = [],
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
  relations?: RelationsState;
}): ReactNode {
  // 右邊的視窗開在哪一框。再點同一框收起來。初始值從這一筆瀏覽紀錄讀（上一頁回來還開著）。
  const restore = useRef<DrawerMemo | null>(null);
  const [shown, setShown] = useState<MapBox | null>(() => {
    restore.current = readDrawer();
    return restore.current?.name ?? null;
  });
  const toggle = (what: MapBox): void => setShown((cur) => (cur === what ? null : what));
  const close = (): void => setShown(null);
  const scrollTop = useRef(0);
  const flush = useRef<() => void>(() => {});
  const scrollHook = useRef<((top: number) => void) | undefined>(undefined);

  // 開、換站、收起時寫 history.state。
  useEffect(() => {
    if (shown === null) {
      writeDrawer(null);
      return;
    }
    const keep = restore.current?.name === shown ? restore.current.scroll : 0;
    restore.current = null;
    scrollTop.current = keep;
    writeDrawer({ name: shown, scroll: keep });
  }, [shown]);

  // 視窗開著才掛：Esc、點外面。捲動寫入停下來約 100 毫秒後一次，點進視窗裡的連結之前補寫。
  useEffect(() => {
    if (shown === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const write = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      writeDrawer({ name: shown, scroll: scrollTop.current });
    };
    flush.current = () => {
      if (timer !== null) write();
    };
    const queueWrite = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(write, 100);
    };
    scrollHook.current = (top: number) => {
      scrollTop.current = top;
      queueWrite();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      setShown(null);
      document.querySelector<HTMLElement>(`[data-box="${shown}"] .box-head`)?.focus();
    };
    const onClick = (e: MouseEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      if (target === null) return;
      if (target.closest(".station-drawer") !== null) {
        flush.current();
        return;
      }
      if (target.closest(".box-head, .more") !== null) return;
      setShown(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      if (timer !== null) clearTimeout(timer);
      scrollHook.current = undefined;
    };
  }, [shown]);
  const kinds = classifyQueued(tasks, relations ?? { phase: "loading" });

  return (
    <Stack gap="md" className="home-page">
      <CredentialBanner info={info} version={version} relations={relations} />
      <QuotaBanner quota={quota} readAt={pollAt} />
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
          tasks={tasksInBox(tasks, shown)}
          now={now}
          kinds={kinds}
          initialScroll={restore.current?.name === shown ? restore.current.scroll : 0}
          onScroll={(top) => scrollHook.current?.(top)}
          onClose={close}
        />
      )}
    </Stack>
  );
}
