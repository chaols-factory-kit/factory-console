// 鈴鐺與通知清單。資料與已讀都在 useBellFeed（App 呼叫一次），這裡只畫。
// 清單一頁 20 筆、每一列固定高度，只畫前一頁、當頁、下一頁，其他頁換成同高的空白。
// 設計見 specs/bell-notifications/design.md 6.4。沒有事件送出去，不改任何任務。
import { UnstyledButton } from "@mantine/core";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BellIcon, Close, MarkAllRead } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { createClock } from "../poll/clock.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { BellRow } from "./BellRow.tsx";
import { dayKey, dayLabel } from "./groupByDay.ts";
import { OPEN_BELL_EVENT } from "./openBell.ts";
import { pageOffsets, windowFor } from "./pagesWindow.ts";
import type { BellFeed, BellTab, PageState } from "./useBellFeed.ts";

const TICK_MS = 30_000;
const SKELETON_ROWS = 5;

// 沒有 feed 的畫面（測試與還沒接線的外殼）用的空殼：鈴鐺不亮，打開是骨架。
export const IDLE_FEED: BellFeed = {
  unread: null,
  now: null,
  read: { base: "1970-01-01T00:00:00.000Z", ids: [] },
  tab: "unread",
  tabs: { unread: { phase: "loading" }, all: { phase: "loading" } },
  open() {},
  close() {},
  setTab() {},
  loadNext() {},
  retry() {},
  mark() {},
  markAll() {},
  latest: () => Promise.reject(new Error("讀取失敗")),
};

const EMPTY_TEXT: Record<BellTab, string> = { unread: "沒有未讀的通知", all: "沒有任何通知" };

function List({
  feed,
  tab,
  state,
  now,
}: {
  feed: BellFeed;
  tab: BellTab;
  state: PageState;
  now: string;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(0);

  const ready = state.phase === "ready";
  const pages = ready ? state.pages : [];
  const next = ready ? state.next : null;
  const more = ready ? state.more : "idle";
  const layout = useMemo(() => pageOffsets(pages, (at) => dayKey(at)), [pages]);
  const win = windowFor(layout, scrollTop, viewportH, next);

  // 掛上與換分頁時量一次可視高度，捲動位置回頂。
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    el.scrollTop = 0;
    setScrollTop(0);
    setViewportH(el.clientHeight);
  }, [tab]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el !== null && viewportH === 0) setViewportH(el.clientHeight);
  }, [viewportH, state.phase]);

  // 快到底而且還有下一頁才讀。讀的中間與失敗之後 loadNext 自己不送。
  const wantNext = win.wantNext;
  useEffect(() => {
    if (ready && wantNext && more === "idle") feed.loadNext(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, wantNext, more, pages.length, tab]);

  if (state.phase === "loading") {
    return (
      <div className="bell-scroll" data-pages="0" ref={ref}>
        <div className="bell-skeleton" role="status" aria-label="讀取中">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className="bell-skel-row">
              <span className="bell-kind">
                <Skel w={28} h={28} round />
              </span>
              <span className="bell-mid">
                <span className="bell-route">
                  <Skel w={52} h={18} round />
                  <Skel w={64} h={18} round />
                </span>
                <span className="bell-line">
                  <Skel w="70%" h={12} />
                </span>
              </span>
              <span className="bell-end">
                <Skel w={44} h={12} />
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (state.phase === "failed") {
    return (
      <div className="bell-scroll" data-pages="0" ref={ref}>
        <div className="bell-fail" role="alert">
          <span>{state.reason === "" ? "讀取失敗" : state.reason}</span>
          <UnstyledButton type="button" className="bell-retry" onClick={() => feed.retry(tab, "first")}>
            重試
          </UnstyledButton>
        </div>
      </div>
    );
  }
  if (pages.every((p) => p.length === 0)) {
    return (
      <div className="bell-scroll" data-pages="0" ref={ref}>
        <div className="bell-empty">{EMPTY_TEXT[tab]}</div>
      </div>
    );
  }

  const nowKey = dayKey(now);
  const renderSet = new Set(win.render);
  let prev: string | null = null;
  const blocks = pages.map((items, i) => {
    const startPrev = prev;
    for (const it of items) prev = dayKey(it.at);
    if (!renderSet.has(i)) {
      return <div key={i} className="bell-spacer" style={{ height: layout[i]!.height }} aria-hidden="true" />;
    }
    let before = startPrev;
    return (
      <div key={i} data-page={i}>
        {items.map((it) => {
          const k = dayKey(it.at);
          const head = k !== before;
          before = k;
          return (
            <div key={it.id}>
              {head ? <div className="bell-day">{dayLabel(k, nowKey)}</div> : null}
              <BellRow item={it} read={feed.read} now={now} onOpen={feed.mark} />
            </div>
          );
        })}
      </div>
    );
  });

  return (
    <div
      className="bell-scroll"
      ref={ref}
      data-pages={win.render.length}
      data-page-indexes={win.render.join(",")}
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
        setViewportH(e.currentTarget.clientHeight);
      }}
    >
      {blocks}
      {more === "loading" ? (
        <div className="bell-foot bell-foot-loading" role="status" aria-label="讀取中">
          <Skel shape="pill" w={96} h={12} />
        </div>
      ) : more === "failed" ? (
        <div className="bell-foot bell-foot-failed">
          <span>讀取失敗</span>
          <UnstyledButton type="button" className="bell-retry" onClick={() => feed.retry(tab, "next")}>
            重試
          </UnstyledButton>
        </div>
      ) : null}
    </div>
  );
}

export function Bell({ feed }: { feed: BellFeed }): ReactNode {
  const [opened, setOpened] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [tick, setTick] = useState(0);

  const show = feed.unread !== null && feed.unread > 0;

  const openIt = (): void => {
    setOpened(true);
    feed.open();
  };
  const closeIt = (): void => {
    setOpened(false);
    feed.close();
  };

  // 手機版通知視窗蓋滿畫面：回上一頁就關掉。
  useBackCloses(opened, closeIt, useIsMobile());

  // 頁內提示的「還有 N 筆」：收到訊號等於按了鈴鐺，已經開著不動。
  const openedRef = useRef(false);
  openedRef.current = opened;
  const openRef = useRef(openIt);
  openRef.current = openIt;
  useEffect(() => {
    const onSignal = (): void => {
      if (!openedRef.current) openRef.current();
    };
    window.addEventListener(OPEN_BELL_EVENT, onSignal);
    return () => window.removeEventListener(OPEN_BELL_EVENT, onSignal);
  }, []);

  useEffect(() => {
    if (!opened) return;
    const onDown = (e: MouseEvent | TouchEvent): void => {
      if (root.current !== null && !root.current.contains(e.target as Node)) closeIt();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      closeIt();
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", closeIt);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", closeIt);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  // 多久以前：server 給的 now 對齊，performance.now() 往前走，每 30 秒重算。不讀瀏覽器的時鐘。
  const clock = useMemo(() => createClock(1), []);
  const serverNow = feed.now;
  useEffect(() => {
    if (serverNow !== null) clock.sync(serverNow, performance.now());
    setTick((t) => t + 1);
  }, [clock, serverNow]);
  useEffect(() => {
    if (!opened) return;
    const id = window.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => window.clearInterval(id);
  }, [opened]);
  const now = useMemo(
    () => clock.read(performance.now()) ?? serverNow ?? "",
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clock, serverNow, tick],
  );

  const state = feed.tabs[feed.tab];
  const tabBtn = (t: BellTab, label: string): ReactNode => (
    <UnstyledButton
      type="button"
      role="tab"
      aria-selected={feed.tab === t}
      className={feed.tab === t ? "bell-tab is-on" : "bell-tab"}
      onClick={() => feed.setTab(t)}
    >
      {label}
      {t === "unread" && feed.unread !== null && feed.unread > 0 ? <em>{feed.unread}</em> : null}
    </UnstyledButton>
  );

  // 展示版的快照不收通知，鈴鐺沒有東西可看，整個不畫。
  if (SHOWCASE) return null;
  return (
    <div className="bell" ref={root}>
      <UnstyledButton
        ref={button}
        type="button"
        className="bell-button round-btn"
        aria-label="通知"
        aria-haspopup="true"
        aria-expanded={opened}
        onClick={opened ? closeIt : openIt}
      >
        <Icon of={BellIcon} size={18} />
        {show ? (
          <>
            <span className="bell-dot" aria-hidden="true" />
            <span className="visually-hidden">有未讀</span>
          </>
        ) : null}
      </UnstyledButton>
      {opened ? (
        <div className="bell-list" role="dialog" aria-label="通知清單">
          <div className="bell-head">
            <b>通知</b>
            <UnstyledButton
              type="button"
              className="bell-markall"
              disabled={!show}
              onClick={() => feed.markAll()}
            >
              <Icon of={MarkAllRead} size={15} />
              全部標成已讀
            </UnstyledButton>
            <UnstyledButton type="button" className="bell-close" aria-label="關閉" onClick={closeIt}>
              <Icon of={Close} size={18} />
            </UnstyledButton>
          </div>
          <div className="bell-tabs" role="tablist">
            {tabBtn("unread", "未讀")}
            {tabBtn("all", "全部")}
          </div>
          <List key={feed.tab} feed={feed} tab={feed.tab} state={state} now={now} />
        </div>
      ) : null}
    </div>
  );
}
