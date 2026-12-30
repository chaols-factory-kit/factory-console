import { Box, Checkbox, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { HISTORY_SOURCES, type HistoryEntry, type HistorySource } from "../../../shared/history.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { formatTime } from "../../time.ts";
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

function groupByDay(entries: HistoryEntry[]): { key: string; label: string; items: HistoryEntry[] }[] {
  const groups: { key: string; label: string; items: HistoryEntry[] }[] = [];
  for (const e of entries) {
    const day = dayOf(e.at);
    const last = groups.at(-1);
    if (last !== undefined && last.key === day.key) last.items.push(e);
    else groups.push({ ...day, items: [e] });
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

// 歷史頁：標題、六個篩選、原始資料開關、依日期分組的列表。篩選與開關是頁內狀態，不進網址。
// mobile：手機歷史頁（specs/mobile-task-history）。排版的差別放在樣式表的 .mobile 底下。
export function HistoryPage({
  number,
  history,
  back,
  mobile = false,
}: {
  number: number;
  history: HistoryState & { retry: () => void };
  back: { href: string; label: string };
  mobile?: boolean;
}): ReactNode {
  const [filter, setFilter] = useState<Filter>("all");
  const [raw, setRaw] = useState(false);
  const page = mobile ? `${css.page} ${css.mobile}` : css.page;

  const backLink = (
    <a className={`${css.back} text-link`} href={back.href} data-history-back>
      {`‹ 回到${back.label}`}
    </a>
  );
  const title = <h2 className={css.title}>完整歷史</h2>;

  if (history.phase === "loading") {
    return (
      <section className={page} data-history="loading">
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
      <section className={page} data-history="failed">
        {backLink}
        {title}
        <p className={css.warn} role="alert">{`讀不到：${reason}`}</p>
        <UnstyledButton className={css.chip} onClick={history.retry} style={{ alignSelf: "flex-start" }}>重試</UnstyledButton>
      </section>
    );
  }

  const { entries, failed } = history.response;
  const shown = filter === "all" ? entries : entries.filter((e) => e.source === filter || e.also?.includes(filter));
  // 最早、最新。
  const times = entries.length === 0 ? null : ([formatTime((entries.at(-1) as HistoryEntry).at), formatTime((entries[0] as HistoryEntry).at)] as const);
  const range = times === null ? "" : `${times[0]} 到 ${times[1]}`;

  return (
    <section className={page} data-history="ready">
      {backLink}
      {title}
      {mobile ? (
        // 手機同樣的字，每一段包起來，才能各自不換行。
        <p className={css.meta}>
          <span>{`#${number}`}</span>
          {"　"}
          <span>{`${entries.length} 筆`}</span>
          {times === null ? null : (
            <>
              {"　"}
              <span>{times[0]}</span>
              {" 到 "}
              <span>{times[1]}</span>
            </>
          )}
        </p>
      ) : (
        <p className={css.meta}>{[`#${number}`, `${entries.length} 筆`, range].filter((s) => s !== "").join("　")}</p>
      )}
      <div className={css.toolbar}>
        <div className={css.chips} role="group" aria-label="來源">
          {ORDER.map((f) => (
            <UnstyledButton key={f} className={css.chip} aria-pressed={filter === f} data-history-filter={f} onClick={() => setFilter(f)}>
              {FILTER_NAME[f]}
            </UnstyledButton>
          ))}
        </div>
        <Checkbox
          className={css.rawToggle}
          label="原始資料"
          checked={raw}
          onChange={(e) => setRaw(e.currentTarget.checked)}
          data-history-raw-toggle
        />
      </div>
      {failed.map((f) => (
        <p key={f.source} className={css.warn} role="alert" data-history-failed={f.source}>
          {`${SOURCE_NAME[f.source]}讀不到：${f.reason}`}
        </p>
      ))}
      {entries.length === 0 ? (
        <p className={css.empty} data-history-empty>還沒有紀錄</p>
      ) : shown.length === 0 ? (
        <p className={css.empty} data-history-empty>這個來源沒有紀錄</p>
      ) : (
        groupByDay(shown).map((g) => (
          <div key={g.key} data-history-day={g.key}>
            <h3 className={css.day}>{g.label}</h3>
            <Box component="ul" className={css.list}>
              {g.items.map((e, i) => (
                <HistoryRow key={`${e.at}-${e.source}-${i}`} number={number} entry={e} raw={raw} mobile={mobile} {...(history.response.runsDir !== undefined ? { runsDir: history.response.runsDir } : {})} />
              ))}
            </Box>
          </div>
        ))
      )}
    </section>
  );
}
