import type { ReactNode } from "react";
import type { Console, Task } from "../shared/model.ts";
import { GateTip } from "./notify/GateTip.tsx";
import type { ToastBatch } from "./notify/matchToast.ts";
import type { BellFeed } from "./notify/useBellFeed.ts";
import { Breadcrumb } from "./nav/NavBar.tsx";
import { navModel } from "./nav/navModel.ts";
import { TopBar } from "./nav/TopBar.tsx";
import { useIsReady } from "./ready/ReadyRegistry.tsx";
import { RelationsBar } from "./relations/RelationsBar.tsx";
import type { Route } from "./route.ts";

// 每一頁同一個版面：頂端一條、下面是內容區。沒有側欄。
// info 是 null 時是還在讀取：頂端照樣畫，欄位寫「還沒有資料」。
export function Shell({
  info,
  route,
  tasks = [],
  toast,
  feed,
  children,
}: {
  info: Console | null;
  route: Route;
  tasks?: Task[];
  toast?: ToastBatch | null;
  feed?: BellFeed;
  children: ReactNode;
}): ReactNode {
  const ready = useIsReady();
  return (
    <div className="shell">
      <TopBar info={info} route={route} tasks={tasks} feed={feed} />
      <main className={route.page === "home" ? "shell-main is-home" : "shell-main"} data-ready={ready ? "true" : undefined}>
        {toast !== undefined && toast !== null && feed !== undefined ? <GateTip toast={toast} feed={feed} /> : null}
        <RelationsBar />
        <Breadcrumb crumbs={navModel(route, tasks).crumbs} />
        {children}
      </main>
    </div>
  );
}
