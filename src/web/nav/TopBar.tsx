import { Title } from "@mantine/core";
import { useEffect, useRef, type ReactNode } from "react";
import type { Console, Task } from "../../shared/model.ts";
import { Bell, IDLE_FEED } from "../notify/Bell.tsx";
import type { BellFeed } from "../notify/useBellFeed.ts";
import { useDispatch } from "../dispatch/DispatchButton.tsx";
import { OuterBadge } from "../outer/OuterBadge.tsx";
import type { Stale } from "../poll/usePoll.ts";
import type { Route } from "../route.ts";
import { ActionMenu } from "./ActionMenu.tsx";
import { LiveAgeCell } from "./LiveAgeCell.tsx";
import { MainNav } from "./NavBar.tsx";
import { navModel } from "./navModel.ts";
import { RepoChip } from "./RepoChip.tsx";
import { SettingsMenu } from "./SettingsMenu.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { SnapshotTime } from "../showcase/SnapshotTime.tsx";
import { useUsageMenuContext } from "../usage/UsageMenuContext.tsx";
import { useVersionContext } from "../version/VersionContext.tsx";

export interface PollView {
  lastOk: string | null;
  intervalMs: number;
  stale: Stale | null;
}

// 頂端一條，每一頁同一條（包括讀取中）。依序：標題、主導覽，靠右由左到右是鈴鐺、
// 動作按鈕（跑派工、新任務兩個置中視窗）、設定（亮暗）、repo 元件（RepoChip）。
// 憑證狀態、版本在 RepoChip 的選單裡，平常不畫。版本由 App.tsx 持有，經 VersionProvider 傳下來。
export function TopBar({
  info,
  route,
  tasks,
  feed = IDLE_FEED,
}: {
  info: Console | null;
  route: Route;
  tasks: Task[];
  feed?: BellFeed | undefined;
}): ReactNode {
  const version = useVersionContext();
  const menu = useUsageMenuContext();
  const dispatch = useDispatch();
  const v = navModel(route, tasks);
  const headerRef = useRef<HTMLElement>(null);

  // 把頂端的高度寫進 --top-bar-h，頁內提示用它排在頂端下面。沒有 ResizeObserver 就不量。
  useEffect(() => {
    const el = headerRef.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--top-bar-h", `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="top-wrap">
      <header className="top-bar" ref={headerRef}>
        <Title order={1} size="h3" className="wordmark" data-top="title">
          Factory Console
        </Title>
        <div data-top="nav">
          <MainNav current={v.current} />
        </div>
        <div className="top-right">
          <SnapshotTime />
          <LiveAgeCell />
          <OuterBadge mobile={false} />
          {/* 展示版不收通知也沒有動作：外層一起不畫，flex gap 才不會多算一格。 */}
          {SHOWCASE ? null : (
            <span data-top="bell">
              <Bell feed={feed} />
            </span>
          )}
          {SHOWCASE ? null : (
            <span data-top="action">
              <ActionMenu dispatch={dispatch} />
            </span>
          )}
          <span data-top="settings">
            <SettingsMenu />
          </span>
          <RepoChip info={info} version={version} usage={menu.state} onOpenChange={menu.onOpenChange} />
        </div>
      </header>
    </div>
  );
}
