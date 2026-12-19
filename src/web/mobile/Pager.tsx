import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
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
  // 帶出處分頁：只有 from === tab 才算數。網址換掉的那一次 render 就是靜止位置，不等 effect。
  const [settlingState, setSettling] = useState<{ from: Tab; delta: -1 | 0 | 1 } | null>(null);
  const settling = settlingState !== null && settlingState.from === tab ? settlingState.delta : null;
  const timer = useRef<number | null>(null);

  // 只做清理：把已經過期的 settling 丟掉。歸零靠上面的判斷，不靠它。
  useLayoutEffect(() => {
    setSettling((s) => (s !== null && s.from !== tab ? null : s));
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
        setSettling({ from: tab, delta: 0 });
        return;
      }
      if (prefersReducedMotion()) {
        go(target);
        return;
      }
      setSettling({ from: tab, delta });
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        go(target);
      }, SETTLE_MS);
    },
    [tab, prev, next, go],
  );

  const pagerRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  // 藍線的量寫在 .m-tab-bar 自己身上，不寫 .m-shell：自訂屬性會被繼承，寫在外殼等於讓整個外殼重算樣式。
  const writeSwipe = useCallback((swipe: number) => {
    const bar = pagerRef.current?.closest<HTMLElement>(".m-shell")?.querySelector<HTMLElement>(".m-tab-bar") ?? null;
    bar?.style.setProperty("--m-swipe", String(swipe));
  }, []);

  // 拖動中每幀一次：橫帶位移與藍線量直接寫 DOM，不進 React。
  // 藍線 = -dx / 一頁寬。走的是五格分頁列，跳過一格時，一頁等於兩格。
  const onDrag = useCallback(
    (dx: number) => {
      const strip = stripRef.current;
      const pager = pagerRef.current;
      if (strip === null || pager === null) return;
      strip.style.transform = `translateX(calc(-100% + ${dx}px))`;
      const target = dx > 0 ? prev : next;
      const span = target === null ? 1 : Math.abs(TAB_ORDER.indexOf(target) - TAB_ORDER.indexOf(tab));
      const w = pager.clientWidth;
      writeSwipe(w > 0 ? (-dx / w) * span : 0);
    },
    [prev, next, tab, writeSwipe],
  );

  const { bind, edge, dragging } = useSwipePager({
    enabled: settling === null || settling === 0,
    index: order.indexOf(tab),
    count: order.length,
    onSettle,
    onDrag,
  });

  // 不在拖動中：橫帶回到靜止或目標位置，藍線量 = 放手換頁 ±1（網址換掉後歸 0），其餘 = 0。
  // 橫帶的 transform 與 data-settling 完全由這裡與 onDrag 寫，不放進 style prop：
  // React 看到自己的值沒變就不寫，DOM 會停在手寫的舊值上。
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const shell = pagerRef.current?.closest<HTMLElement>(".m-shell") ?? null;
    if (strip === null) return;
    if (dragging) {
      shell?.setAttribute("data-dragging", "true");
      return;
    }
    shell?.removeAttribute("data-dragging");
    let swipe = 0;
    if (settling === 1 || settling === -1) {
      const to = settling === 1 ? next : prev;
      swipe = settling * (to === null ? 1 : Math.abs(TAB_ORDER.indexOf(to) - TAB_ORDER.indexOf(tab)));
    }
    writeSwipe(swipe);
    if (settling === null) {
      strip.removeAttribute("data-settling");
      strip.style.transform = "translateX(-100%)";
      return;
    }
    // 先讓瀏覽器把放手位置算進去，再開 transition 與寫目標位置，動畫才從放手的地方起跑。
    void strip.offsetWidth;
    strip.setAttribute("data-settling", "true");
    strip.style.transform = settling === 0 ? "translateX(-100%)" : `translateX(calc(-100% - ${settling * 100}%))`;
  }, [dragging, settling, tab, prev, next, writeSwipe]);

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
      <div ref={stripRef} className="m-pager-strip">
        {panes}
      </div>
    </div>
  );
}
