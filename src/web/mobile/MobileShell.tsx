import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { Console } from "../../shared/model.ts";
import { TabDone, TabLine, TabMore, TabSpecs, TabWaiting, type IconComponent } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { LiveAgeCell } from "../nav/LiveAgeCell.tsx";
import { useHeaderHeight } from "../nav/useHeaderHeight.ts";
import { Bell, IDLE_FEED } from "../notify/Bell.tsx";
import { GateTip } from "../notify/GateTip.tsx";
import type { ToastBatch } from "../notify/matchToast.ts";
import type { BellFeed } from "../notify/useBellFeed.ts";
import { OuterBadge } from "../outer/OuterBadge.tsx";
import { useIsReady } from "../ready/ReadyRegistry.tsx";
import type { Route } from "../route.ts";
import { MobileAvatar } from "./MobileAvatar.tsx";
import { Pager } from "./Pager.tsx";

export type Tab = "line" | "waiting" | "done" | "specs" | "more";

const TABS: { key: Tab; label: string; href: string; icon: IconComponent }[] = [
  { key: "line", label: "產線", href: "#/m/line", icon: TabLine },
  { key: "waiting", label: "待決定", href: "#/m", icon: TabWaiting },
  { key: "done", label: "已完成", href: "#/m/done", icon: TabDone },
  { key: "specs", label: "更新日誌", href: "#/m/specs", icon: TabSpecs },
  { key: "more", label: "更多", href: "#/m/more", icon: TabMore },
];

// 每條路由屬於哪一格。桌面路由不屬於任何一格。
// closedTask：m-task 那一筆是已關的。找不到、讀取中、失敗時任務狀態未知，當作進行中。
export function tabOf(route: Route, closedTask = false): Tab | null {
  switch (route.page) {
    case "m-task":
      return closedTask ? "done" : "line";
    case "m-line":
      return "line";
    case "m-home":
    case "m-spec":
    case "m-answer":
    case "m-review":
    case "m-verify":
    case "m-wont-do":
      return "waiting";
    case "m-done":
      return "done";
    case "m-specs":
    case "m-spec-view":
    // 網址是電腦版的，手機外殼畫得出來（已完成頁的「更新日誌」）。
    case "update-log-item":
    case "m-factory-log":
    case "m-scaffold-diff":
      return "specs";
    case "m-more":
    case "m-new-task":
    case "m-dispatch":
    case "m-page-opens":
    case "m-outer-loop":
      return "more";
    default:
      return null;
  }
}

// 只有五個分頁根路由能左右拖換頁。點進去的畫面照舊單頁。
const PAGER_ROUTES: ReadonlySet<string> = new Set(["m-line", "m-home", "m-done", "m-specs", "m-more"]);

function hrefOfTab(tab: Tab): string {
  return TABS.find((t) => t.key === tab)?.href ?? "#/m";
}

// null（讀取中或失敗）與 0 都不畫；大於 99 畫 99+。
function badgeText(pending: number | null): string | null {
  if (pending === null || pending <= 0) return null;
  return pending > 99 ? "99+" : String(pending);
}

// 手機外殼：頂端一行（Factory Console、鈴鐺）、內容區、底部固定五格分頁列。
// pending 是待決定筆數，由 App 用 waitingCards(tasks).length 算；null 是還沒讀完或讀失敗。
export function MobileShell({
  children,
  route,
  feed = IDLE_FEED,
  pending = null,
  waitingTotal = null,
  toast = null,
  closedTask = false,
  info = null,
  renderTab,
}: {
  children?: ReactNode;
  // 隔壁分頁的頁面。目前頁 ready 之後才掛進隔壁窗格。
  renderTab?: (tab: Tab) => ReactNode;
  closedTask?: boolean;
  info?: Console | null;
  route?: Route;
  feed?: BellFeed;
  pending?: number | null;
  // 待決定全部筆數（親自、待開工、自動決定）。null 是讀取中或失敗，不灰。
  waitingTotal?: number | null;
  toast?: ToastBatch | null;
}): ReactNode {
  const headerRef = useRef<HTMLElement>(null);
  useHeaderHeight(headerRef);
  const current = route === undefined ? null : tabOf(route, closedTask);
  const gray = waitingTotal === 0 && current !== "waiting";
  const badge = badgeText(pending);
  const ready = useIsReady();
  const paged = route !== undefined && PAGER_ROUTES.has(route.page) && current !== null;
  const content = children ?? <p>手機版建置中</p>;
  // 藍線：現在不在五格裡時，位置停在最後一格，只淡出。從不在回來那一次只淡入，不滑。
  const lastIdx = useRef(0);
  const prevCurrent = useRef<Tab | null>(current);
  const idx = current === null ? lastIdx.current : TABS.findIndex((t) => t.key === current);
  const instant = current !== null && prevCurrent.current === null;
  useLayoutEffect(() => {
    lastIdx.current = idx;
    prevCurrent.current = current;
  });
  return (
    <div className="m-shell">
      <header className="m-header" ref={headerRef}>
        <span className="m-repo">Factory Console</span>
        <LiveAgeCell />
        <OuterBadge mobile />
        <Bell feed={feed} />
        <MobileAvatar info={info} />
      </header>
      <GateTip toast={toast} feed={feed} hideDesktopAllow />
      <main className="m-main" data-paged={paged ? "true" : undefined} data-ready={ready ? "true" : undefined}>
        {paged && current !== null ? (
          <Pager tab={current} hrefOf={hrefOfTab} ready={ready} skipWaiting={gray} {...(renderTab === undefined ? {} : { renderTab })}>
            {content}
          </Pager>
        ) : (
          content
        )}
      </main>
      <nav aria-label="主要" className="m-tabs">
        <span
          className="m-tab-bar"
          aria-hidden="true"
          data-visible={current !== null ? "true" : "false"}
          {...(instant ? { "data-instant": "true" } : {})}
          style={{ "--m-idx": idx } as CSSProperties}
        />
        {TABS.map((t) => {
          const disabled = gray && t.key === "waiting";
          return (
          <a
            key={t.key}
            href={t.href}
            {...(t.key === current ? { "aria-current": "page" as const } : {})}
            {...(disabled
              ? {
                  "aria-disabled": "true" as const,
                  onClick: (e: MouseEvent<HTMLAnchorElement>) => e.preventDefault(),
                }
              : {})}
          >
            <Icon of={t.icon} size={20} />
            <span className="m-tab-label">{t.label}</span>
            {t.key === "waiting" && !disabled && badge !== null ? (
              <span className="m-badge" aria-label={`${badge} 筆`}>
                {badge}
              </span>
            ) : null}
          </a>
          );
        })}
      </nav>
    </div>
  );
}
