import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Tab } from "./MobileShell.tsx";
import { useSwipePager } from "./useSwipePager.ts";

// 五個分頁的順序，與底部分頁列一致。
export const TAB_ORDER: readonly Tab[] = ["line", "waiting", "done", "specs", "more"];

/** 換頁動畫的長度（ms）。 */
export const SETTLE_MS = 200;

/** 左右隔壁的分頁。到盡頭那一邊是 null。 */
export function neighborsOf(tab: Tab): { prev: Tab | null; next: Tab | null } {
  const i = TAB_ORDER.indexOf(tab);
  return { prev: TAB_ORDER[i - 1] ?? null, next: TAB_ORDER[i + 1] ?? null };
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 橫帶：[上一格][目前][下一格]。帶子平時往左偏一格，讓目前窗格在視窗裡。
// 隔壁窗格先是空殼（inert、aria-hidden），內容由後面的塊補。
export function Pager({
  tab,
  hrefOf,
  children,
}: {
  tab: Tab;
  hrefOf: (tab: Tab) => string;
  children: ReactNode;
}): ReactNode {
  const { prev, next } = neighborsOf(tab);
  const [settling, setSettling] = useState<-1 | 0 | 1 | null>(null);
  const timer = useRef<number | null>(null);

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
      setSettling(delta);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        go(target);
      }, SETTLE_MS);
    },
    [prev, next, go],
  );

  const { bind, dragX, edge, dragging } = useSwipePager({
    enabled: settling === null || settling === 0,
    index: TAB_ORDER.indexOf(tab),
    count: TAB_ORDER.length,
    onSettle,
  });

  const offset = dragging ? `calc(-100% + ${dragX}px)` : `calc(-100% - ${(settling ?? 0) * 100}%)`;
  const style: CSSProperties = { transform: `translateX(${offset})` };

  return (
    <div className="m-pager" data-edge={edge ?? undefined} {...bind}>
      <div className="m-pager-strip" data-settling={!dragging && settling !== null ? "true" : undefined} style={style}>
        <div className="m-pane" data-pane="prev" aria-hidden="true" inert />
        <div className="m-pane" data-pane="current">
          {children}
        </div>
        <div className="m-pane" data-pane="next" aria-hidden="true" inert />
      </div>
    </div>
  );
}
