import { Anchor, Button, Text as MText } from "@mantine/core";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { outerHref } from "../map/taskHref.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { ReadyRegistry } from "../ready/ReadyRegistry.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { parseRoute, type Route } from "../route.ts";
import { TaskRoute } from "../task/TaskRoute.tsx";
import css from "./TaskLinkDrawer.module.css";
import { useTaskDrawer } from "./TaskDrawerContext.tsx";
import { positionLinkOfHref } from "./taskLink.ts";
import { TaskNavContext, type TaskNav } from "./TaskNavContext.ts";

type Pos = { station: Extract<Route, { page: "task" }>["station"]; run: number | "latest" | undefined; history: boolean };
const START: Pos = { station: null, run: undefined, history: false };

// 抽屜裡的任務頁：跟整頁同一個 TaskRoute，少了路由。
// 自己的登記處：任務頁裡的 useReadyWhen 登記在這裡，不影響底下那一頁的就緒判斷。
// 呼叫的人用編號當 key，換筆整個重掛，草稿與規格分頁都從頭。
export function DrawerTask({
  number,
  tasks,
  relations,
  now,
  repo,
  pollAt,
  seedQuery,
  settled,
  onReread: onRereadProp,
}: {
  number: number;
  tasks: Task[];
  relations: RelationsState;
  now: string;
  repo: string;
  pollAt: string | null;
  seedQuery: string;
  settled: boolean;
  // 「找不到」的重試。預設是單筆重抓。
  onReread?: () => void;
}): ReactNode {
  const refreshTask = useRefreshTask();
  const onReread = onRereadProp ?? ((): void => void refreshTask(number));
  const drawer = useTaskDrawer();
  const mobile = useIsMobile();
  const open = drawer?.open;
  // 站、輪、歷史頁只活在抽屜自己的狀態，不寫網址。
  const [pos, setPos] = useState<Pos>(START);
  const go = useCallback(
    (hash: string): void => {
      // 帶位置的網址交給抽屜：同一筆換位置，別筆疊一格。
      const link = positionLinkOfHref(hash);
      if (link !== null) {
        open?.(link.number, null, link.at);
        return;
      }
      const r = parseRoute(hash);
      if (r.page !== "task" || r.number === null) return;
      if (r.number === number) setPos({ station: r.station, run: r.run, history: r.history === true });
      else open?.(r.number);
    },
    [number, open],
  );
  const nav = useMemo<TaskNav>(() => ({ go, inDrawer: true }), [go]);

  // 打開歷史，抽屜的內容停在歷史的開頭。認 pos 這個物件：歷史開著時再按一次「完整歷史」也要回到開頭。
  // 只改抽屜自己的捲動位置，底下那一頁不動。指定了哪一件的，歷史頁之後才用 useEffect 捲過去，蓋過這裡。
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!pos.history) return;
    const history = box.current?.querySelector("[data-history]");
    const scroller = box.current?.closest<HTMLElement>("[data-drawer-scroll]");
    if (history == null || scroller == null) return;
    scroller.scrollTop += history.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }, [pos]);

  // 點擊委派：抽屜內容區裡的 #/task/… 連結走 nav.go。按修飾鍵、非左鍵、已經被別人處理過的放行。
  const onClick = (e: MouseEvent<HTMLDivElement>): void => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    // 手機版寫法（#/m/task/…）只有帶位置的交給抽屜，其餘照舊。
    const a = (e.target as Element).closest("a[href^='#/task/'], a[href^='#/m/task/']");
    if (a === null || !e.currentTarget.contains(a) || a.getAttribute("target") === "_blank") return;
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#/m/") && positionLinkOfHref(href) === null) return;
    e.preventDefault();
    go(href);
  };

  const task = tasks.find((t) => t.number === number);
  if (task === undefined) {
    return (
      <div className={css.state} data-part="drawer-not-found">
        <MText role="alert">{`找不到 #${number}`}</MText>
        <MText size="sm" c="dimmed">清單裡沒有這一筆</MText>
        <Button type="button" variant="default" onClick={onReread}>重試</Button>
      </div>
    );
  }

  // 外迴圈任務不在抽屜裡畫任務內容與動作：只給一個去外迴圈頁的連結。
  if (task.outer !== undefined) {
    const href = outerHref(mobile);
    // 跟「開整頁」一樣：先換網址、再關抽屜。
    const toOuter = (e: MouseEvent<HTMLAnchorElement>): void => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      window.location.hash = href;
      drawer?.close();
    };
    return (
      <div className={css.state} data-part="drawer-outer">
        <Anchor href={href} onClick={toOuter}>打開工廠外迴圈</Anchor>
      </div>
    );
  }

  return (
    <ReadyRegistry routeKey={`drawer:${number}`}>
      <TaskNavContext.Provider value={nav}>
        {/* 點擊委派在這一層：抽屜外的連結不經過這裡。 */}
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div className={css.drawerBody} onClick={onClick} ref={box}>
          {task.state === "closed" ? (
            <MText className={css.closed} data-part="drawer-closed">已關掉</MText>
          ) : null}
          <TaskRoute
            number={number}
            raw={String(number)}
            station={pos.station}
            {...(pos.run === undefined ? {} : { run: pos.run })}
            {...(pos.history ? { history: true } : {})}
            mobileHistory={mobile}
            tasks={tasks}
            now={now}
            relations={relations}
            repo={repo}
            loading={false}
            pollAt={pollAt}
            seedQuery={seedQuery}
            settled={settled}
          />
        </div>
      </TaskNavContext.Provider>
    </ReadyRegistry>
  );
}
