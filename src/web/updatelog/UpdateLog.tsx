import { Checkbox, TextInput, UnstyledButton } from "@mantine/core";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { UpdateLogItem, UpdateLogTier } from "../../shared/update-log.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { UPDATE_LOG_LOAD_KEYS } from "../load/pageNeeds.ts";
import { initialLoad, type LoadState } from "../load/useLoad.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useDrawerLinks } from "../taskDrawer/drawerLink.ts";
import { Lightbox } from "./Lightbox.tsx";
import {
  EMPTY_FILTER,
  EVIDENCE_FILTERS,
  KINDS,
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
  weekLabel,
  weeksOf,
  type DeskDay,
  type EvidenceFilter,
  type Filter,
  type Query,
} from "./model.ts";
import { Thumbs } from "./Thumbs.tsx";
import { type Feed, useUpdateLogFeed } from "./useUpdateLogFeed.ts";
import { viewState } from "./viewState.ts";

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

// 一個多選的下拉。選項後面的數字是全部資料裡有幾則，不隨目前的條件變。
function Menu<K extends string>(props: {
  name: string;
  options: { key: K; label: string; count: number }[];
  selected: K[];
  onToggle: (k: K) => void;
  onClear: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): ReactNode {
  const { open } = props;
  const labels = props.options.filter((o) => props.selected.includes(o.key)).map((o) => o.label);
  return (
    <>
      <UnstyledButton type="button" className="ul-ctl" aria-haspopup="true" aria-expanded={open} onClick={() => props.onOpenChange(!open)}>
        {props.name}
        {labels.length > 0 ? <em>{labels.join("、")}</em> : null}
      </UnstyledButton>
      {open ? (
        <div className="ul-pop" role="group" aria-label={props.name}>
          {props.options.map((o) => (
            <div key={o.key} className="ul-opt-row">
              <Checkbox label={o.label} checked={props.selected.includes(o.key)} onChange={() => props.onToggle(o.key)} />
              <i>{o.count}</i>
            </div>
          ))}
          <UnstyledButton type="button" className="ul-clear" onClick={props.onClear}>
            清除
          </UnstyledButton>
        </div>
      ) : null}
    </>
  );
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

// 讀取畫面：跟首頁同一套進度條與關鍵詞說明。列的是 /api/update-log 背後讀的那幾項。
function Loading(): ReactNode {
  const state = useMemo<LoadState>(() => {
    const s = initialLoad(performance.now());
    return { ...s, lines: s.lines.map((l) => (UPDATE_LOG_LOAD_KEYS.includes(l.key) ? { ...l, state: "run", runAt: s.startedAt } : l)) };
  }, []);
  return <LoadingScreen state={state} only={UPDATE_LOG_LOAD_KEYS} />;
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

// 更新日誌（桌面）：已上線的任務，分週，一週一頁。唯讀。
// mobile 為真時是手機版：同一份資料與篩選，一列改成類型在上、標題獨立一行。
export function UpdateLog({ mobile = false }: { mobile?: boolean } = {}): ReactNode {
  const feed = useUpdateLogFeed();
  useReadyWhen("update-log", feed.error !== null || (feed.items !== null && feed.settled));
  const [filter, setFilterState] = useState<Filter>(initialFilter);
  const [weekKey, setWeekKey] = useState<string | null>(viewState.week);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(viewState.expanded));
  const [minorOpen, setMinorOpen] = useState<Set<string>>(() => new Set(viewState.minorOpen));
  const [weekMenu, setWeekMenu] = useState(false);
  // 篩選列的選單一次只開一個。只在畫面裡，不進 viewState 與網址。
  const [openMenu, setOpenMenu] = useState<"kind" | "evidence" | null>(null);
  const [box, setBox] = useState<{ item: UpdateLogItem; index: number; from: HTMLElement } | null>(null);
  const restored = useRef(false);

  const setFilter = useCallback((f: Filter) => {
    setFilterState(f);
    viewState.filter = f;
    const target = deskListHref(f);
    if (window.location.hash !== target && /^#\/update-log\/?(?:\?|$)/.test(window.location.hash)) window.history.replaceState(null, "", target);
  }, []);

  // 選單開著時，點選單與它的鈕以外的任何地方就關掉。
  useEffect(() => {
    if (openMenu === null) return;
    const onDown = (e: Event): void => {
      const t = e.target;
      if (t instanceof Element && t.closest(".ul-pop, .ul-seg .ul-ctl") !== null) return;
      setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [openMenu]);

  // 網址帶來的篩選也記進記憶體，從規格頁返回時沒有查詢參數也能還原。
  useEffect(() => {
    viewState.filter = filter;
  }, [filter]);

  // 離開時的捲動位置放記憶體。手機的清單在分頁窗格裡，捲的是窗格不是視窗。
  useEffect(() => {
    const pane = scrollPane();
    const onScroll = (): void => {
      viewState.scrollY = pane !== null ? pane.scrollTop : window.scrollY;
    };
    const target: HTMLElement | Window = pane ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (feed.items === null || restored.current) return;
    restored.current = true;
    if (viewState.scrollY <= 0) return;
    const pane = scrollPane();
    if (pane !== null) pane.scrollTop = viewState.scrollY;
    else window.scrollTo(0, viewState.scrollY);
  }, [feed.items]);

  const all = feed.items;
  const hits = useMemo(() => (all === null ? [] : filterItems(all, filter)), [all, filter]);
  const filtering = isFilterActive(filter);
  const weeks = useMemo(() => weeksOf(hits), [hits]);
  const wi = Math.max(0, weeks.findIndex((w) => w.start === weekKey));
  const shown = filtering ? hits : (weeks[wi]?.items ?? []);
  const days = useMemo(() => dayGroups(shown, filtering), [shown, filtering]);

  const pick = (i: number): void => {
    const w = weeks[i];
    if (w === undefined) return;
    setWeekKey(w.start);
    viewState.week = w.start;
    setWeekMenu(false);
    const pane = scrollPane();
    if (pane !== null) pane.scrollTop = 0;
    else window.scrollTo(0, 0);
  };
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
  if (feed.error !== null) {
    return (
      <div className={rootClass}>
        <p role="alert">{feed.error}</p>
      </div>
    );
  }
  if (all === null) {
    return (
      <div className={rootClass}>
        <Loading />
      </div>
    );
  }

  const countKind = (k: UpdateLogTier): number => all.filter((i) => tierOf(i) === k).length;
  const countEv = (e: EvidenceFilter): number =>
    all.filter((i) => (e === "none" ? i.evidence.length === 0 : i.evidence.some((x) => x.kind === (e === "image" ? "image" : "video")))).length;

  return (
    <div className={rootClass}>
      <Status feed={feed} />
      <div className="ul-bar">
        <div className="ul-seg">
          <Menu
            name="類型"
            options={KINDS.map((k) => ({ key: k, label: TIER_LABEL[k], count: countKind(k) }))}
            selected={filter.kinds}
            onToggle={(k) => setFilter({ ...filter, kinds: toggled(filter.kinds, k) })}
            onClear={() => setFilter({ ...filter, kinds: [] })}
            open={openMenu === "kind"}
            onOpenChange={(o) => setOpenMenu(o ? "kind" : null)}
          />
          {SHOWCASE ? null : (
            <Menu
              name="證據"
              options={EVIDENCE_FILTERS.map((e) => ({ key: e.key, label: e.label, count: countEv(e.key) }))}
              selected={filter.evidence}
              onToggle={(k) => setFilter({ ...filter, evidence: toggled(filter.evidence, k) })}
              onClear={() => setFilter({ ...filter, evidence: [] })}
              open={openMenu === "evidence"}
              onOpenChange={(o) => setOpenMenu(o ? "evidence" : null)}
            />
          )}
        </div>
        <TextInput
          className="ul-search"
          classNames={{ input: "ul-ctl" }}
          type="search"
          aria-label="搜尋更新或編號"
          placeholder="搜尋"
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
        />
        {filtering ? (
          <UnstyledButton type="button" className="ul-ctl" onClick={() => setFilter(EMPTY_FILTER)}>
            清除全部
          </UnstyledButton>
        ) : null}
      </div>
      {all.length === 0 ? (
        <p className="ul-empty">還沒有更新</p>
      ) : days.length === 0 ? (
        <p className="ul-empty">沒有符合的更新</p>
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
      {filtering ? (
        hits.length > 0 ? (
          <div className="ul-pager">
            <span className="ul-n">共 {hits.length} 則</span>
          </div>
        ) : null
      ) : weeks.length > 0 ? (
        <nav className="ul-pager" aria-label="翻週">
          <UnstyledButton type="button" className="ul-ctl" disabled={wi === 0} onClick={() => pick(wi - 1)}>
            ‹ 較新一週
          </UnstyledButton>
          <div className="ul-dd">
            <UnstyledButton type="button" className="ul-ctl ul-week" aria-haspopup="true" aria-expanded={weekMenu} onClick={() => setWeekMenu((o) => !o)}>
              {weekLabel(weeks[wi]!.start)}
            </UnstyledButton>
            {weekMenu ? (
              <div className="ul-pop up" role="group" aria-label="選一週">
                {weeks.map((w, i) => (
                  <UnstyledButton key={w.start} type="button" className="ul-opt" aria-current={i === wi} onClick={() => pick(i)}>
                    {weekLabel(w.start)}
                    <i>{w.items.length} 則</i>
                  </UnstyledButton>
                ))}
              </div>
            ) : null}
          </div>
          <UnstyledButton type="button" className="ul-ctl" disabled={wi >= weeks.length - 1} onClick={() => pick(wi + 1)}>
            較舊一週 ›
          </UnstyledButton>
        </nav>
      ) : null}
      {SHOWCASE || box === null ? null : <Lightbox items={box.item.evidence} start={box.index} title={box.item.title} from={box.from} onClose={() => setBox(null)} />}
    </div>
  );
}
