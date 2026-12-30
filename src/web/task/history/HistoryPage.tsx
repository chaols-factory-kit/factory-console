import { Box, Checkbox, UnstyledButton } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { HISTORY_SOURCES, type HistoryEntry, type HistorySource } from "../../../shared/history.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { entryKey } from "./entryKey.ts";
import css from "./history.module.css";
import { HistoryRow, SOURCE_NAME } from "./HistoryRow.tsx";
import { useTaskHistory, type HistoryState } from "./useTaskHistory.ts";

type Filter = "all" | HistorySource;
const FILTER_NAME: Record<Filter, string> = { all: "全部", ...SOURCE_NAME };
// 篩選的順序：全部、狀態、執行、PR、CI、決定、規格、上線。
const ORDER: Filter[] = ["all", "status", "run", "pr", "ci", "decision", "spec", "ship"];

const p2 = (n: number): string => String(n).padStart(2, "0");
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

// 本機日期。壞的時間字串原樣當一組。
function dayOf(iso: string): { key: string; label: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { key: iso, label: iso };
  return { key: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, label: `${p2(d.getMonth() + 1)}-${p2(d.getDate())}（${WEEK[d.getDay()]}）` };
}

function groupByDay(rows: Row[]): { key: string; label: string; items: Row[] }[] {
  const groups: { key: string; label: string; items: Row[] }[] = [];
  for (const r of rows) {
    const day = dayOf(r.entry.at);
    const last = groups.at(-1);
    if (last !== undefined && last.key === day.key) last.items.push(r);
    else groups.push({ ...day, items: [r] });
  }
  return groups;
}

// 任務頁讀一次 /history，右欄與歷史頁共用：三個數字任一個變了才重讀（useTaskHistory）。
export function useHistoryOf(task: Task, enabled = true): HistoryState & { retry: () => void } {
  return useTaskHistory(
    task.number,
    {
      labels: (task.label_events ?? []).length,
      pulls: task.pulls.length,
      comments: (task.line?.stations ?? []).reduce((n, s) => n + s.comments.length, 0),
    },
    enabled,
  );
}

interface Row {
  // 這一件的識別字串。
  id: string;
  // 這一列自己的 key：同一個識別字串有兩件時後面加序號。
  key: string;
  entry: HistoryEntry;
}

// server 回新到舊；畫面舊到新。序號從舊的算起，新事進來不改舊列的 key。
function toRows(entries: readonly HistoryEntry[]): Row[] {
  const seen = new Map<string, number>();
  return [...entries].reverse().map((entry) => {
    const id = entryKey(entry);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return { id, key: n === 0 ? id : `${id}|${n}`, entry };
  });
}

// 歷史頁：標題、八個篩選、省略的開關、依日期分組的列表。篩選、開關、展開是頁內狀態，不進網址。
// target：要展開哪一件（entryKey）。讀到之後展開並捲到，只做一次。
// mobile：手機歷史頁（specs/mobile-task-history）。排版的差別放在樣式表的 .mobile 底下。
export function HistoryPage({
  number,
  history,
  back,
  mobile = false,
  target = null,
}: {
  number: number;
  history: HistoryState & { retry: () => void };
  back: { href: string; label: string };
  mobile?: boolean;
  target?: string | null;
}): ReactNode {
  const [filter, setFilter] = useState<Filter>("all");
  const [showExtra, setShowExtra] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [landing, setLanding] = useState<string | null>(null);
  const landed = useRef<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const page = mobile ? `${css.page} ${css.mobile}` : css.page;
  // mobile.css 靠它給按得到的地方 44px：任務抽屜不在手機外殼裡。
  const hit = mobile ? { "data-history-mobile": true } : {};
  const response = history.phase === "loaded" ? history.response : null;
  const rows = useMemo(() => (response === null ? [] : toRows(response.entries)), [response]);

  const toggle = (key: string): void =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  useEffect(() => {
    if (target === null || landed.current === target) return;
    const hit = rows.find((r) => r.id === target);
    if (hit === undefined) return;
    landed.current = target;
    if (hit.entry.extra) setShowExtra(true);
    setOpen((s) => new Set(s).add(hit.key));
    setLanding(hit.key);
  }, [target, rows]);

  // 展開畫出來之後才捲。
  useEffect(() => {
    if (landing === null) return;
    const hit = Array.from(sectionRef.current?.querySelectorAll<HTMLElement>("[data-history-key]") ?? []).find((el) => el.dataset.historyKey === landing);
    hit?.scrollIntoView?.({ block: "center" });
    setLanding(null);
  }, [landing]);

  const backLink = (
    <a className={`${css.back} text-link`} href={back.href} data-history-back>
      {`‹ 回到${back.label}`}
    </a>
  );
  const title = <h2 className={css.title}>完整歷史</h2>;

  if (history.phase === "loading") {
    return (
      <section className={page} data-history="loading" {...hit}>
        {backLink}
        {title}
        <Busy><p className={css.empty} role="status">讀取中</p></Busy>
      </section>
    );
  }

  const failedAll = history.phase === "failed" || (history.response.entries.length === 0 && history.response.failed.length === HISTORY_SOURCES.length);
  if (failedAll) {
    const reason = history.phase === "failed" ? history.reason : (history.response.failed[0]?.reason ?? "");
    return (
      <section className={page} data-history="failed" {...hit}>
        {backLink}
        {title}
        <p className={css.warn} role="alert">{`讀不到：${reason}`}</p>
        <UnstyledButton className={css.chip} onClick={history.retry} style={{ alignSelf: "flex-start" }}>重試</UnstyledButton>
      </section>
    );
  }

  const { failed, runsDir } = history.response;
  const extras = rows.filter((r) => r.entry.extra).length;
  const shown = rows.filter(
    ({ entry }) => (showExtra || !entry.extra) && (filter === "all" || entry.source === filter || entry.also?.includes(filter)),
  );

  return (
    <section className={page} data-history="ready" ref={sectionRef} {...hit}>
      {backLink}
      <div className={css.head}>
        {title}
        <span className={css.meta} data-history-count>{`${rows.length - extras} 件事，舊的在上面`}</span>
      </div>
      <div className={css.toolbar}>
        <div className={css.chips} role="group" aria-label="來源">
          {ORDER.map((f) => (
            <UnstyledButton key={f} className={css.chip} aria-pressed={filter === f} data-history-filter={f} onClick={() => setFilter(f)}>
              {FILTER_NAME[f]}
            </UnstyledButton>
          ))}
        </div>
        <Checkbox
          className={css.extraToggle}
          size="xs"
          label={`連省略的也列出來（${extras}）`}
          checked={showExtra}
          onChange={(e) => setShowExtra(e.currentTarget.checked)}
          data-history-extra-toggle
        />
      </div>
      {failed.map((f) => (
        <p key={f.source} className={css.warn} role="alert" data-history-failed={f.source}>
          {`${SOURCE_NAME[f.source]}讀不到：${f.reason}`}
        </p>
      ))}
      {shown.length === 0 ? (
        <p className={css.empty} data-history-empty>{rows.length === 0 || filter === "all" ? "還沒有紀錄" : "這個來源沒有紀錄"}</p>
      ) : (
        groupByDay(shown).map((g) => (
          <div key={g.key} data-history-day={g.key}>
            <h3 className={css.day}>{g.label}</h3>
            <Box component="ul" className={css.list}>
              {g.items.map((r) => (
                <HistoryRow key={r.key} rowKey={r.key} number={number} entry={r.entry} open={open.has(r.key)} onToggle={toggle} mobile={mobile} {...(runsDir !== undefined ? { runsDir } : {})} />
              ))}
            </Box>
          </div>
        ))
      )}
    </section>
  );
}
