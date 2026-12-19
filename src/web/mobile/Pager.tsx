import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Tab } from "./MobileShell.tsx";
import { PaneReady } from "../ready/ReadyRegistry.tsx";
import { RelationsNoticeContext, useRelationsNotice } from "../relations/RelationsNoticeContext.ts";
import { useSwipePager } from "./useSwipePager.ts";

// 五個分頁的順序，與底部分頁列一致。
export const TAB_ORDER: readonly Tab[] = ["line", "waiting", "done", "specs", "more"];

/** 換頁動畫的長度（ms）。 */
export const SETTLE_MS = 200;

/** 左右隔壁的分頁。到盡頭那一邊是 null。 */
export function neighborsOf(tab: Tab, skipWaiting = false): { prev: Tab | null; next: Tab | null } {
  const order = orderOf(skipWaiting);
  const i = order.indexOf(tab);
  return { prev: order[i - 1] ?? null, next: order[i + 1] ?? null };
}

// 灰掉時待決定那一格不在順序裡。
function orderOf(skipWaiting: boolean): readonly Tab[] {
  return skipWaiting ? TAB_ORDER.filter((t) => t !== "waiting") : TAB_ORDER;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 橫帶：[上一格][目前][下一格]。帶子平時往左偏一格，讓目前窗格在視窗裡。
// 隔壁窗格先是空殼（inert、aria-hidden），內容由後面的塊補。
export function Pager({
  tab,
  hrefOf,
  ready = false,
  renderTab,
  skipWaiting = false,
  children,
}: {
  tab: Tab;
  hrefOf: (tab: Tab) => string;
  // 目前這一頁 ready 了沒。ready 之後才掛隔壁。
  ready?: boolean;
  // 隔壁分頁的頁面。沒給就是空殼。
  renderTab?: (tab: Tab) => ReactNode;
  // 待決定那一格灰掉：滑動跳過它，不掛它的窗格。
  skipWaiting?: boolean;
  children: ReactNode;
}): ReactNode {
  const order = orderOf(skipWaiting);
  const { prev, next } = neighborsOf(tab, skipWaiting);
  const outerNotice = useRelationsNotice();
  const [settling, setSettling] = useState<-1 | 0 | 1 | null>(null);
  const timer = useRef<number | null>(null);
  const settleTab = useRef<Tab | null>(null);

  // 換頁完成（分頁變了）就回到靜止位置，不帶動畫。
  useEffect(() => {
    setSettling(null);
  }, [tab]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const go = useCallback(
    (target: Tab) => {
      window.location.hash = hrefOf(target);
    },
    [hrefOf],
  );

  const onSettle = useCallback(
    (delta: -1 | 0 | 1) => {
      const target = delta === -1 ? prev : delta === 1 ? next : null;
      if (delta === 0 || target === null) {
        setSettling(0);
        return;
      }
      if (prefersReducedMotion()) {
        go(target);
        return;
      }
      settleTab.current = tab;
      setSettling(delta);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        go(target);
      }, SETTLE_MS);
    },
    [tab, prev, next, go],
  );

  const { bind, dragX, edge, dragging } = useSwipePager({
    enabled: settling === null || settling === 0,
    index: order.indexOf(tab),
    count: order.length,
    onSettle,
  });

  // 把拖動量交給分頁列的藍線：拖動中 = -dragX / 一頁寬，放手換頁 = ±1（網址換掉後歸 0），其餘 = 0。
  const pagerRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const pager = pagerRef.current;
    const shell = pager?.closest<HTMLElement>(".m-shell") ?? null;
    if (pager === null || shell === null) return;
    // 藍線走的是五格分頁列，跳過一格時，一頁等於兩格。
    const target = dragX > 0 ? prev : next;
    const span = target === null ? 1 : Math.abs(TAB_ORDER.indexOf(target) - TAB_ORDER.indexOf(tab));
    let swipe = 0;
    if (dragging) {
      const w = pager.clientWidth;
      swipe = w > 0 ? (-dragX / w) * span : 0;
    } else if ((settling === 1 || settling === -1) && settleTab.current === tab) {
      const to = settling === 1 ? next : prev;
      swipe = settling * (to === null ? 1 : Math.abs(TAB_ORDER.indexOf(to) - TAB_ORDER.indexOf(tab)));
    }
    shell.style.setProperty("--m-swipe", String(swipe));
    if (dragging) shell.setAttribute("data-dragging", "true");
    else shell.removeAttribute("data-dragging");
  }, [dragX, dragging, settling, tab, prev, next]);

  const offset = dragging ? `calc(-100% + ${dragX}px)` : `calc(-100% - ${(settling ?? 0) * 100}%)`;
  const style: CSSProperties = { transform: `translateX(${offset})` };

  // 掛過的窗格留著不卸載。目前頁 ready 之後才把左右隔壁加進來（讀完目前這一頁才讀隔壁）。
  const [mounted, setMounted] = useState<ReadonlySet<Tab>>(() => new Set([tab]));
  useEffect(() => {
    const want = [tab, ...(ready && renderTab !== undefined ? [prev, next] : [])].filter((t): t is Tab => t !== null);
    setMounted((old) => (want.every((t) => old.has(t)) ? old : new Set([...old, ...want])));
  }, [tab, prev, next, ready, renderTab]);

  // 窗格依分頁順序排進 DOM，各自用 key 認，換頁時不重掛。畫面上的位置由 CSS order 決定。
  // 兩端沒有隔壁時放一個空殼，帶子的位移才不用分兩種。
  const panes: ReactNode[] = [];
  if (prev === null) panes.push(<div key="edge-prev" className="m-pane" data-pane="prev" aria-hidden="true" inert />);
  for (const t of order) {
    const role = t === tab ? "current" : t === prev ? "prev" : t === next ? "next" : "far";
    if (role === "far" && !mounted.has(t)) continue;
    // 隔壁窗格預讀的頁看不到，不畫關係提示列：同一頁只有一條。
    // 目前窗格與隔壁窗格都包同一層，換頁時形狀一樣，不重掛。
    const inner = role === "current" ? children : mounted.has(t) && renderTab !== undefined ? renderTab(t) : null;
    const content = <RelationsNoticeContext.Provider value={role === "current" ? outerNotice : null}>{inner}</RelationsNoticeContext.Provider>;
    panes.push(
      <div key={t} className="m-pane" data-pane={role} {...(role === "current" ? {} : { "aria-hidden": "true" as const, inert: true })}>
        <PaneReady paneKey={t} isolate={role !== "current"}>
          {content}
        </PaneReady>
      </div>,
    );
  }
  if (next === null) panes.push(<div key="edge-next" className="m-pane" data-pane="next" aria-hidden="true" inert />);

  return (
    <div ref={pagerRef} className="m-pager" data-edge={edge ?? undefined} {...bind}>
      <div className="m-pager-strip" data-settling={!dragging && settling !== null ? "true" : undefined} style={style}>
        {panes}
      </div>
    </div>
  );
}
