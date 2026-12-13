import type { ReactNode } from "react";
import type { Console, Task } from "../shared/model.ts";
import { GateTip } from "./notify/GateTip.tsx";
import type { ToastBatch } from "./notify/matchToast.ts";
import type { BellFeed } from "./notify/useBellFeed.ts";
import { Breadcrumb } from "./nav/NavBar.tsx";
import { navModel } from "./nav/navModel.ts";
import { TopBar, type PollView } from "./nav/TopBar.tsx";
import { PollBar } from "./poll/PollBar.tsx";
import { StaleBanner } from "./poll/StaleBanner.tsx";
import type { Route } from "./route.ts";

// 每一頁同一個版面：頂端一條、下面是內容區。沒有側欄。
// info 是 null 時是還在讀取：頂端照樣畫，欄位寫「還沒有資料」。
// poll 只有首頁用：讀不到的橫幅。其他頁不重讀，不畫。
export function Shell({
  info,
  route,
  tasks = [],
  poll,
  toast,
  feed,
  children,
}: {
  info: Console | null;
  route: Route;
  tasks?: Task[];
  poll?: PollView;
  toast?: ToastBatch | null;
  feed?: BellFeed;
  children: ReactNode;
}): ReactNode {
  return (
    <div className="shell">
      <TopBar info={info} route={route} tasks={tasks} feed={feed} />
      {poll !== undefined && route.page === "home" ? <PollBar status={poll.status} intervalMs={poll.intervalMs} /> : null}
      <main className={route.page === "home" ? "shell-main is-home" : "shell-main"}>
        {toast !== undefined && toast !== null && feed !== undefined ? <GateTip toast={toast} feed={feed} /> : null}
        {poll !== undefined && route.page === "home" ? <StaleBanner stale={poll.stale} /> : null}
        <Breadcrumb crumbs={navModel(route, tasks).crumbs} />
        {children}
      </main>
    </div>
  );
}
