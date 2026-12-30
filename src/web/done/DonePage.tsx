import { NativeSelect, TextInput, UnstyledButton } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { useUpdateLogFeed, type Feed } from "../updatelog/useUpdateLogFeed.ts";
import { DoneChart } from "./DoneChart.tsx";
import { DoneList, KIND_TEXT } from "./DoneList.tsx";
import { buildView, spanText, textHit, toDoneTasks, type DoneTask, type Query, type Range } from "./model.ts";
import classes from "./DonePage.module.css";

// 已完成頁：一列條件、主任務與子任務兩個數字、一張長條圖、一份清單。
// 版面照 docs/design/done-page/mock.html。條件、展開、列到第幾筆只活在這一頁：不進網址、不存。

// 值、時段鈕上的字、圖上方與「回到…」的字。
const RANGES: [Range, string, string][] = [
  ["1h", "1 小時", "最近 1 小時"],
  ["3h", "3 小時", "最近 3 小時"],
  ["8h", "8 小時", "最近 8 小時"],
  ["today", "今天", "今天"],
  ["yesterday", "昨天", "昨天"],
  ["7d", "7 天", "最近 7 天"],
  ["30d", "30 天", "最近 30 天"],
  ["all", "全部", "全部時間"],
];
const LEVELS: SeverityLevel[] = ["major", "important", "notice", "normal"];
const KIND_OPTIONS = [{ value: "", label: "類型：全部" }, ...Object.entries(KIND_TEXT).map(([value, label]) => ({ value, label }))];
const SEVERITY_OPTIONS = [{ value: "", label: "等級：全部" }, ...LEVELS.map((value) => ({ value, label: SEVERITY[value].name }))];

const PAGE = 100;
const FIRST: Query = { range: "today", zoom: null, mode: "main", text: "", kind: null, severity: null, backOnly: false, wontOnly: false };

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
  // 畫面最後一次讀到任務資料的時間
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
export function DonePage({ resetKey = 0, ...props }: Props & { resetKey?: number }): ReactNode {
  const feed = useUpdateLogFeed(useNewClosed(props.tasks));
  useReadyWhen("update-log", feed.items !== null || feed.error !== null);
  return <Body key={resetKey} feed={feed} {...props} />;
}

function Body({ tasks, relations, settled, now, repo, feed }: Props & { feed: Feed }): ReactNode {
  const [query, setQuery] = useState<Query>(FIRST);
  const [cap, setCap] = useState(PAGE);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const narrow = useNarrow();
  // 換時段、條件、種類、縮小的範圍，清單都回到第一頁。
  const change = (patch: Partial<Query>): void => {
    setQuery((q) => ({ ...q, ...patch }));
    setCap(PAGE);
  };
  const toggle = (number: number): void => {
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(number)) next.add(number);
      return next;
    });
  };

  const source = useMemo(() => toDoneTasks(tasks, relations, settled), [tasks, relations, settled]);
  const view = useMemo(() => buildView(source, query, Date.parse(now), narrow ? 16 : 32), [source, query, now, narrow]);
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

  const mode = source.status === "degraded" ? "main" : query.mode;
  const phrase = RANGES.find(([value]) => value === query.range)![2];
  const toggleButton = (label: string, key: "backOnly" | "wontOnly"): ReactNode => (
    <UnstyledButton className={`${classes.control} ${classes.toggle}`} aria-pressed={query[key]} onClick={() => change({ [key]: !query[key] })}>
      {label}
    </UnstyledButton>
  );

  return (
    <section className={classes.page}>
      <div className="heading-row">
        <h1>已完成</h1>
        <HelpButton block="已完成" />
      </div>
      <div className={classes.bar}>
        <TextInput
          type="search"
          classNames={{ root: classes.search, input: classes.field }}
          radius={8}
          aria-label="搜尋標題、編號（含子任務）"
          placeholder="搜尋標題、編號（含子任務）"
          value={query.text}
          onChange={(e) => change({ text: e.currentTarget.value })}
        />
        <NativeSelect
          classNames={{ root: classes.select, input: classes.field }}
          radius={8}
          aria-label="類型"
          data={KIND_OPTIONS}
          value={query.kind ?? ""}
          onChange={(e) => change({ kind: e.currentTarget.value || null })}
        />
        <NativeSelect
          classNames={{ root: classes.select, input: classes.field }}
          radius={8}
          aria-label="等級"
          data={SEVERITY_OPTIONS}
          value={query.severity ?? ""}
          onChange={(e) => change({ severity: (e.currentTarget.value || null) as SeverityLevel | null })}
        />
        {toggleButton("退回過", "backOnly")}
        {toggleButton("不做", "wontOnly")}
        <div className={classes.ranges} role="group" aria-label="時間範圍">
          {RANGES.map(([value, label]) => (
            <UnstyledButton
              key={value}
              className={`${classes.control} ${classes.range}`}
              aria-pressed={query.zoom === null && query.range === value}
              onClick={() => change({ range: value, zoom: null })}
            >
              {label}
            </UnstyledButton>
          ))}
        </div>
      </div>

      {source.status === "loading" ? (
        <p role="status">讀取中</p>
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
                  {query.zoom === null ? phrase : `${spanText(view.interval.from, view.interval.to)} `}完成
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
              {query.zoom !== null && (
                <UnstyledButton className={`${classes.control} ${classes.back2}`} onClick={() => change({ zoom: null })}>
                  回到{phrase}
                </UnstyledButton>
              )}
            </div>
            <DoneChart buckets={view.buckets} tone={mode} onZoom={(from, to) => change({ zoom: { from, to } })} />
            <p className={classes.hint}>在圖上拖一段，或點一根長條，只看那一段。</p>
          </section>

          {feed.error !== null && <p role="alert">讀不到更新日誌</p>}
          <section className={`${classes.card} ${classes.list}`} aria-label="任務">
            {view.rows.length === 0 ? (
              <div className={classes.empty}>
                <p>這段時間沒有符合的任務</p>
                {view.allTime > 0 && (
                  <UnstyledButton className={classes.control} onClick={() => change({ range: "all", zoom: null })}>
                    全部時間有 {view.allTime} 筆，看全部
                  </UnstyledButton>
                )}
              </div>
            ) : (
              <DoneList rows={view.rows} cap={cap} mode={mode} children={children} hit={hit} open={open} onToggle={toggle} tasks={byNumber} repo={repo} logged={logged} narrow={narrow} />
            )}
          </section>
          {view.rows.length > cap && (
            <div className={classes.pager}>
              <UnstyledButton className={classes.control} onClick={() => setCap(cap + PAGE)}>
                再列 {PAGE} 筆（還有 {view.rows.length - cap} 筆）
              </UnstyledButton>
            </div>
          )}
        </>
      )}
    </section>
  );
}
