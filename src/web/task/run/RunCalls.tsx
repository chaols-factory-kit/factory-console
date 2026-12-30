import { List, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunRecord, RunStep } from "../../../shared/run-record.ts";
import { CallFilter, buildFilterItems, FILTER_ALL, FILTER_FAILED, FILTER_LATER, FILTER_SAID } from "./CallFilter.tsx";
import { CallRow, type CallRowData } from "./CallRow.tsx";
import { rowCosts, tokenLine } from "./callCost.ts";
import { describeCall, summaryLine } from "./callText.ts";
import { GapRow } from "./GapRow.tsx";
import gapCss from "./GapRow.module.css";
import { insertGaps, timesLine } from "./gapRows.ts";
import { laterOf } from "./laterPass.ts";
import { RunLastSaid } from "./RunLastSaid.tsx";
import { SaidRow, saidRowsOf, type SaidRowData } from "./SaidRow.tsx";

// 動作清單。預設縮成一條「展開動作」，點開由舊到新全部列出，上下各一條「收起動作」。
// 工人中途說的話照發生的順序插在動作之間。列（動作加說的話）超過 FILTER_MIN 個才有篩選。
// 縮著時，跑著或失敗的那一輪留一列動作，看得出停在哪。
// 失敗與被擋分開：失敗用紅底與紅字，被擋用另一種圖示與字，兩者都有文字，不只靠顏色。
// 沒過、後來過了的用綠底，不算失敗。點開的時間可以跳到對應的那一列（specs/run-log-later-passed）。
// 動作之間的空檔另外一行、總覽下面三個總計、還在跑時最下面一行轉圈；空檔不算進任何數量（specs/run-log-gaps）。
// 動作的內容一律當純文字；說的話排 Markdown。

const FILTER_MIN = 12;
// 跳到的那一列框多久。定位畫面共用。
export const FRAME_MS = 1500;

export type Merged<T> = { kind: "call"; row: T } | { kind: "said"; row: SaidRowData };

// 這一輪的清單有沒有東西可列。只有說的話而沒有動作也算。
export function hasRunRows(record: RunRecord): boolean {
  return record.steps.some((s) => s.calls.length > 0) || saidRowsOf(record).length > 0;
}

// 動作與說的話合併。照 after_calls 插。那是檔案裡的順序，不拿時間排，讀不到時間也排得對。定位畫面共用。
export function mergeSaid<T>(calls: T[], said: SaidRowData[]): Merged<T>[] {
  const out: Merged<T>[] = [];
  let k = 0;
  const takeSaid = (upTo: number): void => {
    for (; k < said.length && said[k]!.after_calls <= upTo; k++) out.push({ kind: "said", row: said[k]! });
  };
  calls.forEach((row, i) => {
    takeSaid(i);
    out.push({ kind: "call", row });
  });
  takeSaid(Number.POSITIVE_INFINITY);
  return out;
}

function flatten(steps: RunStep[], running: boolean): CallRowData[] {
  // 還在跑的那一輪不寫費用。
  const costs = running ? [] : rowCosts(steps);
  const out: CallRowData[] = [];
  for (const s of steps) {
    for (const call of s.calls) {
      const index = out.length;
      out.push({
        index,
        call,
        cost: costs[index] ?? null,
        tokenLine: tokenLine(running ? { ...s, cost_usd: null } : s, s.calls.length),
      });
    }
  }
  return out;
}

// 縮著時留的那一列。
function peekRow(rows: CallRowData[], running: boolean, failedRun: boolean): CallRowData | null {
  const last = rows[rows.length - 1];
  if (last === undefined) return null;
  if (running) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i]!.call.status === "pending") return rows[i]!;
    }
    return last;
  }
  return failedRun ? last : null;
}

export function RunCalls({ steps, record = null }: { steps: RunStep[]; record?: RunRecord | null }): ReactNode {
  const running = record?.alive === "running";
  const failedRun = record?.outcome === "failure";
  const rows = flatten(steps, running);
  const said = saidRowsOf(record);
  const total = rows.length + said.length;
  // 使用者自己選的開或關。沒選過的照預設：到最後都沒過的攤開，其他收著。
  // 不存「翻過」：一列從紅變綠時預設會變，翻過的會反過來。
  const [chosen, setChosen] = useState<ReadonlyMap<number, boolean>>(new Map());
  // 說的話預設收合，存點開的那幾列。
  const [openSaid, setOpenSaid] = useState<ReadonlySet<number>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState(FILTER_ALL);
  // 要捲到哪一列。每點一次是一個新物件，同一列再點一次照樣捲。
  const [goal, setGoal] = useState<{ index: number; frame: boolean } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  const later = laterOf(rows.map((r) => r.call));
  const failed = rows.filter((r) => later[r.index]!.kind === "failed");
  const passedLater = rows.filter((r) => later[r.index]!.kind === "later");

  // 展開、換篩選之後，那一列畫出來了才捲。
  useEffect(() => {
    if (goal === null) return;
    sectionRef.current?.querySelector(`[data-row="${goal.index}"]`)?.scrollIntoView({ block: "center" });
    if (!goal.frame) return;
    const timer = window.setTimeout(() => setGoal(null), FRAME_MS);
    return () => window.clearTimeout(timer);
  }, [goal]);

  const isOpen = (r: CallRowData): boolean => chosen.get(r.index) ?? later[r.index]!.kind === "failed";
  const toggle = (r: CallRowData): void => {
    setChosen(new Map(chosen).set(r.index, !isOpen(r)));
  };

  const toggleSaid = (index: number): void => {
    setOpenSaid((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  // 點總覽的數字：展開，有篩選就只列那一種，捲到第一個。
  const jumpToFirst = (key: string, first: CallRowData | undefined): void => {
    if (first === undefined) return;
    setExpanded(true);
    setFilter(total > FILTER_MIN ? key : FILTER_ALL);
    setGoal({ index: first.index, frame: false });
  };

  // 點一列裡的時間：展開，切回「全部」，捲到那一列並框起來。
  const jumpToRow = (index: number): void => {
    setExpanded(true);
    setFilter(FILTER_ALL);
    setGoal({ index, frame: true });
  };

  const showFilter = expanded && total > FILTER_MIN;
  const items = showFilter ? buildFilterItems(rows.map((r) => describeCall(r.call).verb), failed.length, said.length, passedLater.length) : [];
  const selected = items.some((i) => i.key === filter) ? filter : FILTER_ALL;
  const all = mergeSaid(rows, said);
  // 選失敗、後來過了或某一種動詞時，說的話不列。
  const visible = !showFilter || selected === FILTER_ALL
    ? all
    : all.filter((it) => {
        if (it.kind === "said") return selected === FILTER_SAID;
        if (selected === FILTER_FAILED || selected === FILTER_LATER) return later[it.row.index]!.kind === selected;
        return `verb:${describeCall(it.row.call).verb}` === selected;
      });

  const renderRow = (r: CallRowData): ReactNode => {
    const { kind, passedAt, failedBefore } = later[r.index]!;
    const links = (passedAt === null ? failedBefore : [passedAt]).map((i) => ({ index: i, at_ms: rows[i]!.call.started_at_ms }));
    return (
      <CallRow
        key={r.index}
        row={r}
        kind={kind}
        links={links}
        open={isOpen(r)}
        framed={goal !== null && goal.frame && goal.index === r.index}
        onToggle={() => toggle(r)}
        onJump={jumpToRow}
      />
    );
  };

  const fold = (cls: string): ReactNode => (
    <UnstyledButton className={`run-fold ${cls}`} aria-expanded={true} onClick={() => setExpanded(false)}>
      收起動作
    </UnstyledButton>
  );

  // 空檔與轉圈只在「全部」時寫。
  const lines = selected === FILTER_ALL ? insertGaps(visible, record?.gaps ?? []) : visible;
  const idle = selected === FILTER_ALL && record?.idle ? <GapRow kind={record.idle} duration_ms={null} /> : null;
  const times = total === 0 ? null : (record?.times ?? null);

  const peek = expanded ? null : peekRow(rows, running, failedRun);
  const parts = record === null ? [] : summaryLine(record, rows.length, failed.length, passedLater.length);

  const part = (p: string): ReactNode => {
    if (/^\d+ 個失敗$/.test(p)) {
      return (
        <UnstyledButton className="run-failed-count" onClick={() => jumpToFirst(FILTER_FAILED, failed[0])}>
          {p}
        </UnstyledButton>
      );
    }
    if (/^\d+ 個後來過了$/.test(p)) {
      return (
        <UnstyledButton className="run-later-count" onClick={() => jumpToFirst(FILTER_LATER, passedLater[0])}>
          {p}
        </UnstyledButton>
      );
    }
    return p;
  };

  return (
    <section className="run-calls" aria-label="動作清單" ref={sectionRef}>
      {record === null ? null : (
        <p className="run-overview-line">
          {parts.map((p, i) => (
            <span key={i}>
              {i > 0 ? " · " : null}
              {part(p)}
            </span>
          ))}
        </p>
      )}
      {times === null ? null : (
        <p className={gapCss.times} data-part="times">
          {timesLine(times)}
        </p>
      )}
      {total === 0 ? (
        running ? (
          <p className="run-empty run-starting">
            <span className="run-call-spin" aria-hidden="true" /> 工人起來了，還沒有動作
          </p>
        ) : (
          <p className="run-empty">這一輪沒有存動作</p>
        )
      ) : expanded ? (
        <>
          {fold("top")}
          {showFilter ? <CallFilter items={items} selected={selected} onSelect={setFilter} /> : null}
          <List type="ordered" listStyleType="none" className="run-call-list">
            {lines.map((it) => {
              if (it.kind === "call") return renderRow(it.row);
              if (it.kind === "gap") {
                const { kind, duration_ms, after_calls, said_before } = it.gap;
                return <GapRow key={`gap-${kind}-${after_calls}-${said_before}`} kind={kind} duration_ms={duration_ms} />;
              }
              return <SaidRow key={`said-${it.row.index}`} row={it.row} open={openSaid.has(it.row.index)} onToggle={() => toggleSaid(it.row.index)} />;
            })}
            {idle}
          </List>
          {fold("end")}
        </>
      ) : (
        <>
          <UnstyledButton className="run-fold" aria-expanded={false} onClick={() => setExpanded(true)}>
            展開動作
          </UnstyledButton>
          {peek === null && idle === null ? null : (
            <List type="ordered" listStyleType="none" className="run-call-list run-call-peek">
              {peek === null ? null : renderRow(peek)}
              {idle}
            </List>
          )}
        </>
      )}
      <RunLastSaid record={record} />
    </section>
  );
}
