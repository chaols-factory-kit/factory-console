import { UnstyledButton, VisuallyHidden } from "@mantine/core";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import type { UpdateLogItem, UpdateLogTier } from "../../shared/update-log.ts";
import { FilterBar, type FilterMenu } from "../lists/FilterBar.tsx";
import { SearchBox } from "../lists/SearchBox.tsx";
import { inInterval, intervalOf, presetPhrase, toMinute, type TimeSelection } from "../lists/time.ts";
import { RangeText, TimeBar } from "../lists/TimeBar.tsx";
import { useLate } from "../lists/useLate.ts";
import { WeekPager } from "../lists/WeekPager.tsx";
import { weekPages } from "../lists/weeks.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { getSnapshotTime } from "../showcase/snapshotTime.ts";
import { useDrawerLinks } from "../taskDrawer/drawerLink.ts";
import { LevelChart } from "./LevelChart.tsx";
import { buildLevelChart, type LevelCell } from "./levelChart.ts";
import { Lightbox } from "./Lightbox.tsx";
import {
  EMPTY_FILTER,
  EVIDENCE_FILTERS,
  KINDS,
  LEVEL_FILTERS,
  TIER_LABEL,
  dayGroups,
  dayLabel,
  deskHref,
  deskListHref,
  mobileSpecHref,
  filterItems,
  isFilterActive,
  parseFilter,
  tagOf,
  tierOf,
  type DeskDay,
  type EvidenceFilter,
  type Filter,
  type Query,
} from "./model.ts";
import { Thumbs } from "./Thumbs.tsx";
import { UpdateLogSkeleton } from "./UpdateLogSkeleton.tsx";
import { type Feed, useUpdateLogFeed } from "./useUpdateLogFeed.ts";
import { onHashChange, onViewLeft, viewState, watchingList } from "./viewState.ts";

export function KindTag({ item }: { item: UpdateLogItem }): ReactNode {
  const t = tagOf(item);
  return <span className={`ul-kind ul-kind-${t.cls}`}>{t.label}</span>;
}

// 標題後的等級標示：只有重大與重要才畫。
function SeverityMark({ level }: { level: UpdateLogItem["severity"] }): ReactNode {
  if (level !== "major" && level !== "important") return null;
  return <SeverityBadge severity={{ level, labels: [], conflict: false }} />;
}

export type { Query };

const timeLabel = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function toggled<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

const shippedAt = (item: UpdateLogItem): number => Date.parse(item.shipped_at);

// 時段超過這麼長才按週換頁，跟 weekPages() 同一個 7 天。讀取中只知道時段，用它決定要不要留換頁的位置。
const PAGER_SPAN = 7 * 86_400_000;

// 最早一則的上線時間。「全部」從那天的 0:00 起算。
function earliestOf(items: UpdateLogItem[]): number | null {
  const times = items.map(shippedAt).filter((t) => !Number.isNaN(t));
  return times.length === 0 ? null : times.reduce((a, b) => Math.min(a, b));
}

function Row({
  item,
  filter,
  expanded,
  onToggle,
  onOpen,
  mobile,
}: {
  item: UpdateLogItem;
  filter: Filter;
  expanded: boolean;
  onToggle: () => void;
  onOpen: (index: number, from: HTMLElement) => void;
  mobile: boolean;
}): ReactNode {
  // 兩個連結一般左鍵點開右側抽屜；href 是整頁，開新分頁與抽屜的「開整頁」去那裡。
  const drawerLinks = useDrawerLinks();
  const specHref = item.spec === null ? null : mobile ? mobileSpecHref(item.spec) : deskHref(item.issue, filter);
  const action = SHOWCASE ? null : specHref !== null ? (
    <a className="ul-go" href={specHref} onClick={drawerLinks.log(item.issue, { href: specHref, title: item.title })} aria-label={`看規格：${item.title}`}>
      看規格
    </a>
  ) : (
    <a className="ul-go" href={mobile ? `#/m/task/${item.issue}` : `#/task/${item.issue}`} onClick={drawerLinks.task(item.issue)} aria-label={`看任務：${item.title}`}>
      看任務
    </a>
  );
  const title =
    item.summary === "" ? (
      <div className="ul-x ul-t">
        <span>{item.title}</span>
        <SeverityMark level={item.severity} />
      </div>
    ) : (
      <UnstyledButton type="button" className="ul-x ul-t" aria-expanded={expanded} onClick={onToggle}>
        <span>{item.title}</span>
        <SeverityMark level={item.severity} />
      </UnstyledButton>
    );
  const thumbs = SHOWCASE ? null : (
    <div className="ul-ms">
      <Thumbs evidence={item.evidence} onOpen={onOpen} />
    </div>
  );
  const body =
    item.summary !== "" && expanded ? (
      <div className="ul-body">
        <p>{item.summary}</p>
      </div>
    ) : null;
  const cls = item.minor ? "ul-row minor" : "ul-row";
  const missing = item.missing ? "true" : undefined;
  // 手機：類型在上、看規格在右上，標題獨立一行，然後縮圖。
  if (mobile) {
    return (
      <div className={cls} data-issue={item.issue} data-missing={missing} data-mobile="true">
        <div className="ul-head">
          <KindTag item={item} />
          {action}
        </div>
        {title}
        {body}
        {thumbs}
      </div>
    );
  }
  return (
    <div className={cls} data-issue={item.issue} data-missing={missing}>
      <KindTag item={item} />
      {title}
      {thumbs}
      {action}
      {item.summary !== "" && expanded ? (
        <div className="ul-body">
          <p>{item.summary}</p>
        </div>
      ) : null}
    </div>
  );
}

function Day({
  group,
  filter,
  open,
  onFold,
  expanded,
  onToggle,
  onOpen,
  mobile,
}: {
  group: DeskDay;
  filter: Filter;
  open: boolean;
  onFold: () => void;
  expanded: (issue: number) => boolean;
  onToggle: (issue: number) => void;
  onOpen: (item: UpdateLogItem, index: number, from: HTMLElement) => void;
  mobile: boolean;
}): ReactNode {
  const total = group.lead.length + group.minor.length;
  const row = (i: UpdateLogItem): ReactNode => (
    <Row key={i.issue} item={i} filter={filter} expanded={expanded(i.issue)} onToggle={() => onToggle(i.issue)} onOpen={(idx, from) => onOpen(i, idx, from)} mobile={mobile} />
  );
  return (
    <section className="ul-day" aria-label={dayLabel(group.day)} data-day={group.day}>
      <h2>
        {dayLabel(group.day)}　{total} 則
      </h2>
      {group.lead.map(row)}
      {group.fold ? (
        <>
          <UnstyledButton type="button" className="ul-rest" aria-expanded={open} onClick={onFold}>
            {open ? `收起這 ${group.minor.length} 則` : `還有 ${group.minor.length} 則`}
          </UnstyledButton>
          <div hidden={!open}>{group.minor.map(row)}</div>
        </>
      ) : null}
    </section>
  );
}

function Status({ feed }: { feed: Feed }): ReactNode {
  if (feed.refresh_error === null && !feed.refreshing) return null;
  return (
    <p className="ul-status" role="status">
      {feed.refreshing ? <span data-state="refreshing">更新中</span> : null}
      {feed.refresh_error !== null ? (
        <span data-state="refresh-error">
          更新失敗（{timeLabel(feed.refresh_error.at)}）：{feed.refresh_error.message}
        </span>
      ) : null}
      {feed.built_at !== null ? <span className="ul-built">　上次讀到 {timeLabel(feed.built_at)}</span> : null}
    </p>
  );
}

// 手機把清單放在分頁窗格裡，窗格自己捲。桌面沒有窗格，捲的是視窗。
function scrollPane(): HTMLElement | null {
  return document.querySelector(".update-log")?.closest<HTMLElement>(".m-pane") ?? null;
}

const initialFilter =(): Filter => {
  const parsed = parseFilter(window.location.hash);
  // 展示版沒有證據篩選：網址帶 ev 也不套用，否則整份清單會被濾空。
  const fromUrl = SHOWCASE ? { ...parsed, evidence: [] } : parsed;
  return isFilterActive(fromUrl) ? fromUrl : viewState.filter;
};

// 更新日誌（桌面）：已上線的任務，照時段列出，超過 7 天按週換頁。唯讀。
// mobile 為真時是手機版：同一份資料與篩選，一列改成類型在上、標題獨立一行。
// now 是 App 從 server 給的時間往下算的現在；沒有就用清單讀到的時間。
export function UpdateLog({ mobile = false, now = "" }: { mobile?: boolean; now?: string } = {}): ReactNode {
  const feed = useUpdateLogFeed();
  useReadyWhen("update-log", feed.error !== null || (feed.items !== null && feed.settled));
  const [filter, setFilterState] = useState<Filter>(initialFilter);
  const [time, setTimeState] = useState<TimeSelection>(viewState.time);
  const [week, setWeekState] = useState<number | null>(viewState.week);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(viewState.expanded));
  const [minorOpen, setMinorOpen] = useState<Set<string>>(() => new Set(viewState.minorOpen));
  const [box, setBox] = useState<{ item: UpdateLogItem; index: number; from: HTMLElement } | null>(null);
  const restored = useRef(false);
  const listStart = useRef<HTMLDivElement>(null);

  const setWeek = useCallback((w: number | null) => {
    setWeekState(w);
    viewState.week = w;
  }, []);
  const setTime = (t: TimeSelection): void => {
    setTimeState(t);
    viewState.time = t;
    // 沒有縮小的範圍了，「回到…」跟著沒有
    if (t.zoom === null) viewState.beforeZoom = null;
    setWeek(null);
  };
  const setFilter = useCallback(
    (f: Filter) => {
      setFilterState(f);
      viewState.filter = f;
      setWeek(null);
      const target = deskListHref(f);
      if (window.location.hash !== target && /^#\/update-log\/?(?:\?|$)/.test(window.location.hash)) window.history.replaceState(null, "", target);
    },
    [setWeek],
  );

  useEffect(
    () =>
      onViewLeft(() => {
        setTimeState(viewState.time);
        setWeekState(viewState.week);
        // 手機掛著的窗格自己留著捲動位置。桌面捲的是視窗，下次打開時才捲。
        const pane = scrollPane();
        if (pane !== null) pane.scrollTop = viewState.scrollY;
      }),
    [],
  );

  // 網址帶來的篩選也記進記憶體，從規格頁返回時沒有查詢參數也能還原。
  useEffect(() => {
    viewState.filter = filter;
  }, [filter]);

  // 離開時的捲動位置放記憶體。手機的清單在分頁窗格裡，捲的是窗格不是視窗。
  useEffect(() => {
    const pane = scrollPane();
    const onScroll = (): void => {
      // 瀏覽器把視窗夾進比較短的頁面也會發捲動：換頁時清單還掛著，或清單還沒讀到、只有讀取畫面。
      if (restored.current && watchingList()) viewState.scrollY = pane !== null ? pane.scrollTop : window.scrollY;
    };
    const target: HTMLElement | Window = pane ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (feed.items === null || restored.current) return;
    restored.current = true;
    // 0 也要捲：桌面的視窗還停在別頁捲到的深度。
    const pane = scrollPane();
    if (pane !== null) pane.scrollTop = viewState.scrollY;
    else window.scrollTo(0, viewState.scrollY);
  }, [feed.items]);

  const all = feed.items;
  const hits = useMemo(() => (all === null ? [] : filterItems(all, filter)), [all, filter]);
  const filtering = isFilterActive(filter);
  const earliest = useMemo(() => (all === null ? null : earliestOf(all)), [all]);
  // 展示版的「現在」是快照的時間。只到分鐘。
  const clock = toMinute((SHOWCASE ? getSnapshotTime() : now) || (feed.built_at ?? ""));
  const nowMs = clock === "" ? null : Date.parse(clock);
  const interval = useMemo(() => (nowMs === null ? null : intervalOf(time, nowMs, earliest)), [time, nowMs, earliest]);
  const inRange = useMemo(() => (interval === null ? [] : hits.filter((i) => inInterval(shippedAt(i), interval))), [hits, interval]);
  const page = useMemo(() => (interval === null ? { rows: [], pager: null } : weekPages(inRange, shippedAt, interval, week)), [inRange, interval, week]);
  const days = useMemo(() => dayGroups(page.rows, filtering), [page, filtering]);
  // 等級圖吃換頁之前的那一批，跟清單同一批資料。手機最多 10 格。
  const levels = useMemo(() => (interval === null ? null : buildLevelChart(inRange, interval, mobile ? 10 : 32)), [inRange, interval, mobile]);

  // 記週一，不記第幾頁。背景更新還沒完時不記：新的一週讀進來，打開的仍是最新一週。
  // 沒看著清單也不記：記了，下次打開會停在舊的那一週。
  const pagerWeek = page.pager?.week ?? null;
  const watching = useSyncExternalStore(onHashChange, watchingList);
  useEffect(() => {
    if (watching && week === null && pagerWeek !== null && feed.settled) setWeek(pagerWeek);
  }, [watching, week, pagerWeek, feed.settled, setWeek]);

  // 清單或「現在」還沒到。圖卡與清單畫占位塊，讀超過 0.3 秒才看得到。
  const ready = all !== null && interval !== null && levels !== null && nowMs !== null ? { all, interval, levels, nowMs } : null;
  const late = useLate(ready === null && feed.error === null);

  const toggleExpanded = (issue: number): void => {
    setExpanded((s) => {
      const n = new Set(s);
      if (!n.delete(issue)) n.add(issue);
      viewState.expanded = n;
      return n;
    });
  };
  const toggleMinor = (day: string): void => {
    setMinorOpen((s) => {
      const n = new Set(s);
      if (!n.delete(day)) n.add(day);
      viewState.minorOpen = n;
      return n;
    });
  };

  const rootClass = mobile ? "update-log ul-m" : "update-log";
  // 看得到的頁面標題拿掉了，這一個只給報讀軟體。
  const heading = <VisuallyHidden component="h1">更新日誌</VisuallyHidden>;
  if (feed.error !== null) {
    return (
      <div className={rootClass}>
        {heading}
        <p role="alert">{feed.error}</p>
      </div>
    );
  }

  // 讀取中拿不到「現在」就用瀏覽器時鐘到分鐘，只給時段列用。
  const barNow = nowMs ?? Date.parse(toMinute(new Date().toISOString()));
  const barInterval = interval ?? intervalOf(time, barNow, null);
  // 「全部」的起點要讀完才知道。
  const unknownFrom = ready === null && time.preset === "all" && time.custom === null && time.zoom === null;
  const phrase = (time.zoom ?? time.custom) === null ? presetPhrase(time.preset) : <RangeText interval={barInterval} />;

  // 筆數要讀完才知道：讀取中是 null，不寫。
  const count = (match: (i: UpdateLogItem) => boolean): number | null => (ready === null ? null : ready.all.filter(match).length);
  const countKind = (k: UpdateLogTier): number | null => count((i) => tierOf(i) === k);
  const countLevel = (l: SeverityLevel): number | null => count((i) => i.severity === l);
  const countEv = (e: EvidenceFilter): number | null =>
    count((i) => (e === "none" ? i.evidence.length === 0 : i.evidence.some((x) => x.kind === (e === "image" ? "image" : "video"))));
  const menus: FilterMenu[] = [
    { key: "kind", name: "類型", options: KINDS.map((k) => ({ key: k, label: TIER_LABEL[k], count: countKind(k) })), selected: filter.kinds },
    { key: "severity", name: "等級", options: LEVEL_FILTERS.map((l) => ({ key: l, label: SEVERITY[l].name, count: countLevel(l) })), selected: filter.levels },
    ...(SHOWCASE ? [] : [{ key: "evidence", name: "證據", options: EVIDENCE_FILTERS.map((e) => ({ ...e, count: countEv(e.key) })), selected: filter.evidence }]),
  ];
  const onToggleOption = (menu: string, option: string): void => {
    if (menu === "kind") setFilter({ ...filter, kinds: toggled(filter.kinds, option as UpdateLogTier) });
    else if (menu === "severity") setFilter({ ...filter, levels: toggled(filter.levels, option as SeverityLevel) });
    else setFilter({ ...filter, evidence: toggled(filter.evidence, option as EvidenceFilter) });
  };
  const onClearMenu = (menu: string): void => {
    if (menu === "kind") setFilter({ ...filter, kinds: [] });
    else if (menu === "severity") setFilter({ ...filter, levels: [] });
    else setFilter({ ...filter, evidence: [] });
  };
  // 點等級圖的一格：「等級」只勾那一級，時段縮到那一格。圖上只有一格就不換時段。
  const pick = (level: SeverityLevel, cell: LevelCell, last: boolean): void => {
    if (ready === null) return;
    const zoomable = ready.levels.cells.length > 1;
    if (zoomable && time.zoom === null) viewState.beforeZoom = filter.levels;
    setFilter({ ...filter, levels: [level] });
    if (zoomable) setTime({ ...time, zoom: { from: cell.from, to: ready.interval.live && last ? null : cell.to } });
  };
  const back = time.zoom === null ? null : `回到${time.custom === null ? presetPhrase(time.preset) : "自訂的時段"}`;
  const goBack = (): void => {
    setFilter({ ...filter, levels: viewState.beforeZoom ?? filter.levels });
    setTime({ ...time, zoom: null });
  };
  // 下面那一組換頁另外捲回清單開頭。
  const turnFromBottom = (w: number): void => {
    setWeek(w);
    listStart.current?.scrollIntoView?.({ block: "start" });
  };

  return (
    <div className={rootClass}>
      {heading}
      <Status feed={feed} />
      <SearchBox value={filter.q} placeholder="搜尋標題、說明、編號" onChange={(q) => setFilter({ ...filter, q })} />
      <FilterBar
        menus={menus}
        active={filtering}
        onToggle={onToggleOption}
        onClear={onClearMenu}
        onClearAll={() => setFilter(EMPTY_FILTER)}
      />
      {/* 上面這幾個在讀取中與讀完之後位置一樣，讀完時不重掛：打的字與開著的下拉都還在 */}
      <TimeBar
        selection={time}
        interval={barInterval}
        now={barNow}
        unknownFrom={unknownFrom ? (late ? true : "blank") : false}
        onPreset={(preset) => setTime({ preset, custom: null, zoom: null })}
        onCustom={(custom) => setTime({ ...time, custom, zoom: null })}
      />
      {ready === null ? (
        <UpdateLogSkeleton late={late} phrase={phrase} pager={unknownFrom || barInterval.to - barInterval.from > PAGER_SPAN} mobile={mobile} />
      ) : (
        <>
          {ready.all.length === 0 ? null : (
            <LevelChart data={ready.levels} phrase={phrase} mobile={mobile} onPick={pick} back={back} onBack={goBack} />
          )}
          <div ref={listStart}>
            {page.pager === null ? null : <WeekPager pager={page.pager} unit="則" onPick={setWeek} />}
            {ready.all.length === 0 ? (
              <p className="ul-empty">還沒有更新</p>
            ) : days.length === 0 ? (
              <div className="ul-empty">
                <p>這段時間沒有符合的更新</p>
                {hits.length === 0 ? null : (
                  <UnstyledButton type="button" className="ul-all" onClick={() => setTime({ preset: "all", custom: null, zoom: null })}>
                    全部時間有 {hits.length} 則，看全部
                  </UnstyledButton>
                )}
              </div>
            ) : (
              <div className="ul-card">
                {days.map((g) => (
                  <Day
                    key={g.day}
                    group={g}
                    filter={filter}
                    open={minorOpen.has(g.day)}
                    onFold={() => toggleMinor(g.day)}
                    expanded={(n) => expanded.has(n)}
                    onToggle={toggleExpanded}
                    onOpen={(item, index, from) => setBox({ item, index, from })}
                    mobile={mobile}
                  />
                ))}
              </div>
            )}
          </div>
          {page.pager === null ? null : (
            <div className="ul-below">
              <WeekPager pager={page.pager} unit="則" onPick={turnFromBottom} />
            </div>
          )}
        </>
      )}
      {SHOWCASE || box === null ? null : <Lightbox items={box.item.evidence} start={box.index} title={box.item.title} from={box.from} onClose={() => setBox(null)} />}
    </div>
  );
}
