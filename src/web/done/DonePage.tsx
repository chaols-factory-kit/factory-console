import { UnstyledButton, VisuallyHidden } from "@mantine/core";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import { FilterBar, type FilterMenu } from "../lists/FilterBar.tsx";
import { SearchBox } from "../lists/SearchBox.tsx";
import { presetPhrase, type TimeSelection } from "../lists/time.ts";
import { RangeText, TimeBar } from "../lists/TimeBar.tsx";
import { useLate } from "../lists/useLate.ts";
import { WeekPager } from "../lists/WeekPager.tsx";
import { isLong, weekPages } from "../lists/weeks.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { useUpdateLogFeed, type Feed } from "../updatelog/useUpdateLogFeed.ts";
import { DoneChart } from "./DoneChart.tsx";
import { DoneList, KIND_TEXT } from "./DoneList.tsx";
import { DoneSkeleton } from "./DoneSkeleton.tsx";
import { buildView, hasResult, textHit, toDoneTasks, type DoneTask, type Query, type Result } from "./model.ts";
import classes from "./DonePage.module.css";

// 已完成頁：搜尋、篩選、時段，主任務與子任務兩個數字、一張長條圖，按週換頁的清單。
// 版面照 docs/design/lists-unified/ 與 docs/design/done-time-range/，清單每一行照 docs/design/done-page/。
// 條件、展開、看哪一週只活在這一頁：不進網址、不存。

const LEVELS: SeverityLevel[] = ["major", "important", "notice", "normal"];
const RESULTS: [Result, string][] = [
  ["back", "退回過"],
  ["wont", "不做"],
];

type MenuKey = "kinds" | "levels" | "results";

const FIRST: Query = { time: { preset: "24h", custom: null, zoom: null }, mode: "main", text: "", kinds: [], levels: [], results: [] };

// 寬 700 以下是手機版面。
const NARROW = "(max-width: 700px)";
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const update = (): void => setNarrow(mq.matches);
    mq.addEventListener("change", update);
    update();
    return () => mq.removeEventListener("change", update);
  }, []);
  return narrow;
}

interface Props {
  tasks: Task[];
  relations: RelationsState;
  // 這一頁要的已關任務關聯讀完了沒
  settled: boolean;
  // 現在，到分鐘
  now: string;
  repo: string;
}

// 已關任務的編號每多一批加一（重讀帶回剛關掉的）。打開時那一批不算。
function useNewClosed(tasks: Task[]): number {
  const seen = useRef<Set<number> | null>(null);
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const before = seen.current;
    const closed = tasks.filter((t) => t.state === "closed").map((t) => t.number);
    if (before !== null && closed.some((n) => !before.has(n))) setTimes((v) => v + 1);
    seen.current = new Set([...(before ?? []), ...closed]);
  }, [tasks]);
  return times;
}

// resetKey 換了，條件與展開回到預設。更新日誌的讀取在外面這一層，不跟著重讀。
// memo：App 每秒重畫，傳進來的東西沒變就不重畫。
export const DonePage = memo(function DonePage({ resetKey = 0, ...props }: Props & { resetKey?: number }): ReactNode {
  const feed = useUpdateLogFeed(useNewClosed(props.tasks));
  useReadyWhen("update-log", feed.items !== null || feed.error !== null);
  return <Body key={resetKey} feed={feed} {...props} />;
});

function Body({ tasks, relations, settled, now, repo, feed }: Props & { feed: Feed }): ReactNode {
  const [query, setQuery] = useState<Query>(FIRST);
  // 看的那一週週一，null 是最新一週。
  const [week, setWeek] = useState<number | null>(null);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const listTop = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  // 換時段、條件、主任務子任務，清單都回到最新一週。
  const change = (patch: Partial<Query>): void => {
    setQuery((q) => ({ ...q, ...patch }));
    setWeek(null);
  };
  const changeTime = (patch: Partial<TimeSelection>): void => change({ time: { ...query.time, ...patch } });
  const toggle = (number: number): void => {
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(number)) next.add(number);
      return next;
    });
  };

  const nowMs = Date.parse(now);
  const source = useMemo(() => toDoneTasks(tasks, relations, settled), [tasks, relations, settled]);
  const view = useMemo(() => buildView(source, query, nowMs, narrow ? 16 : 32), [source, query, nowMs, narrow]);
  const paged = useMemo(() => weekPages(view.rows, (t) => t.closedAt!, view.interval, week), [view, week]);
  // 記下看的是哪一週：資料自己更新多出一週時，停在原本那一週。
  useEffect(() => {
    if (week === null && paged.pager !== null) setWeek(paged.pager.week);
  }, [week, paged]);
  const byNumber = useMemo(() => new Map(tasks.map((t) => [t.number, t])), [tasks]);
  const children = useMemo(() => {
    const out = new Map<number, DoneTask[]>();
    if (source.status === "loading") return out;
    for (const t of [...source.tasks].sort((a, b) => a.number - b.number)) {
      if (t.root !== null) out.set(t.root, [...(out.get(t.root) ?? []), t]);
    }
    return out;
  }, [source]);
  const logged = useMemo(() => new Map((feed.items ?? []).map((i) => [i.issue, i.title])), [feed.items]);
  const hit = useMemo(() => (query.text.trim() === "" ? null : textHit(query.text)), [query.text]);

  const loading = source.status === "loading";
  const late = useLate(loading);

  const mode = source.status === "degraded" ? "main" : query.mode;
  // 下拉的數量：目前看的那一種全部已關的任務，不看時段與條件。
  const pool = useMemo(
    () => (source.status === "loading" ? [] : source.tasks.filter((t) => t.closedAt !== null && (t.root === null) === (mode === "main"))),
    [source, mode],
  );
  const menu = (key: MenuKey, name: string, options: [string, string][], has: (t: DoneTask, option: string) => boolean): FilterMenu => ({
    key,
    name,
    // 讀取中不寫數量
    options: options.map(([value, label]) => ({ key: value, label, count: loading ? null : pool.filter((t) => has(t, value)).length })),
    selected: query[key],
  });
  const menus = [
    menu("kinds", "類型", Object.entries(KIND_TEXT), (t, kind) => t.kind.includes(kind)),
    menu("levels", "等級", LEVELS.map((level) => [level, SEVERITY[level].name]), (t, level) => t.severity.level === level),
    menu("results", "結果", RESULTS, (t, result) => hasResult(t, result as Result)),
  ];
  const toggleOption = (key: string, option: string): void => {
    const list: string[] = query[key as MenuKey];
    change({ [key]: list.includes(option) ? list.filter((v) => v !== option) : [...list, option] });
  };
  const active = query.text !== "" || menus.some((m) => m.selected.length > 0);

  const { preset, custom, zoom } = query.time;
  const unit = mode === "sub" ? "筆子任務" : "筆";
  // 「全部」的起點要讀完才知道
  const unknownFrom = loading && preset === "all" && custom === null && zoom === null;
  // 圖卡第一行「完成」前面那一段
  const phrase =
    zoom === null && custom === null ? (
      presetPhrase(preset)
    ) : (
      <>
        <RangeText interval={view.interval} />{" "}
      </>
    );

  return (
    <section className={classes.page}>
      <VisuallyHidden>
        <h1>已完成</h1>
      </VisuallyHidden>
      <SearchBox value={query.text} placeholder="搜尋標題、編號（含子任務）" onChange={(text) => change({ text })} />
      <FilterBar
        menus={menus}
        active={active}
        onToggle={toggleOption}
        onClear={(key) => change({ [key]: [] })}
        onClearAll={() => change({ text: "", kinds: [], levels: [], results: [] })}
      />
      <TimeBar
        selection={query.time}
        interval={view.interval}
        now={nowMs}
        unknownFrom={unknownFrom ? (late ? true : "blank") : undefined}
        onPreset={(next) => changeTime({ preset: next, custom: null, zoom: null })}
        onCustom={(span) => changeTime({ custom: span, zoom: null })}
      />

      {source.status === "loading" ? (
        <DoneSkeleton
          late={late}
          lead={phrase}
          mode={mode}
          onMode={(next) => change({ mode: next })}
          pager={unknownFrom || isLong(view.interval)}
          narrow={narrow}
        />
      ) : (
        <>
          <section className={`${classes.card} ${classes.chart}`} aria-label="結束的任務">
            {source.status === "degraded" && (
              <p role="alert">
                讀不到任務的關聯，分不出主任務與子任務：{source.reason === "no-credential" ? "沒有憑證" : (source.detail ?? "沒有原因文字")}
              </p>
            )}
            <div className={classes.top}>
              <div className={classes.totals}>
                <div className={classes.lead} data-part="lead" aria-live="polite">
                  {phrase}完成
                </div>
                {source.status === "degraded" ? (
                  <div className={classes.two}>
                    <div className={classes.count} data-part="count-main" data-kind="main">
                      <i className={classes.key} />
                      任務 <b>{view.counts.main}</b> 筆
                    </div>
                  </div>
                ) : (
                  <div className={classes.two} role="group" aria-label="看哪一種">
                    {(["main", "sub"] as const).map((kind) => (
                      <UnstyledButton
                        key={kind}
                        className={classes.count}
                        data-part={`count-${kind}`}
                        data-kind={kind}
                        aria-pressed={mode === kind}
                        onClick={() => change({ mode: kind })}
                      >
                        <i className={classes.key} />
                        {kind === "main" ? "主任務" : "子任務"} <b>{view.counts[kind]}</b> 筆
                      </UnstyledButton>
                    ))}
                  </div>
                )}
              </div>
              {zoom !== null && (
                <UnstyledButton className={`${classes.control} ${classes.back2}`} onClick={() => changeTime({ zoom: null })}>
                  回到{custom !== null ? "自訂的時段" : presetPhrase(preset)}
                </UnstyledButton>
              )}
            </div>
            {/* 拖到「現在」那一端的一段，結束跟著時間走。 */}
            <DoneChart buckets={view.buckets} tone={mode} onZoom={(from, to) => changeTime({ zoom: { from, to: to >= nowMs ? null : to } })} />
            <p className={classes.hint}>在圖上拖一段，或點一根長條，只看那一段。</p>
          </section>

          {feed.error !== null && <p role="alert">讀不到更新日誌</p>}
          <div ref={listTop}>
            {paged.pager !== null && <WeekPager pager={paged.pager} unit={unit} onPick={setWeek} />}
            <section className={`${classes.card} ${classes.list}`} aria-label="任務">
              {view.rows.length === 0 ? (
                <div className={classes.empty}>
                  <p>這段時間沒有符合的任務</p>
                  {view.allTime > 0 && (
                    <UnstyledButton className={classes.control} onClick={() => changeTime({ preset: "all", custom: null, zoom: null })}>
                      全部時間有 {view.allTime} 筆，看全部
                    </UnstyledButton>
                  )}
                </div>
              ) : (
                <DoneList rows={paged.rows} mode={mode} children={children} hit={hit} open={open} onToggle={toggle} tasks={byNumber} repo={repo} logged={logged} narrow={narrow} />
              )}
            </section>
            {paged.pager !== null && (
              <WeekPager
                pager={paged.pager}
                unit={unit}
                onPick={(picked) => {
                  setWeek(picked);
                  listTop.current?.scrollIntoView?.({ block: "start" });
                }}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}
