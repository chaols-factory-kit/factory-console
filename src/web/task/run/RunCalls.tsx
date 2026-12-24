import { List, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunRecord, RunStep } from "../../../shared/run-record.ts";
import { CallFilter, buildFilterItems, FILTER_ALL, FILTER_FAILED } from "./CallFilter.tsx";
import { CallRow, type CallRowData } from "./CallRow.tsx";
import { rowCosts, tokenLine } from "./callCost.ts";
import { describeCall, summaryLine } from "./callText.ts";

// 動作清單。預設縮成一條「展開動作」，點開由舊到新全部列出，上下各一條「收起動作」。
// 動作超過 FILTER_MIN 個才有篩選。縮著時，跑著或失敗的那一輪留一列，看得出停在哪。
// 失敗與被擋分開：失敗用紅底與紅字，被擋用另一種圖示與字，兩者都有文字，不只靠顏色。
// 內容一律當純文字。

const FILTER_MIN = 12;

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
  // 展開的列：沒動過的失敗列預設展開，所以存「被使用者翻過的」。
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState(FILTER_ALL);
  const [jumps, setJumps] = useState(0);
  const firstFailedRef = useRef<HTMLLIElement | null>(null);

  const failed = rows.filter((r) => r.call.status === "failed");
  const firstFailed = failed[0]?.index ?? null;

  // 點失敗數之後，攤開的列畫出來了才捲。
  useEffect(() => {
    if (jumps > 0) firstFailedRef.current?.scrollIntoView({ block: "center" });
  }, [jumps]);

  const isOpen = (r: CallRowData): boolean => (r.call.status === "failed") !== flipped.has(r.index);
  const toggle = (r: CallRowData): void => {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(r.index)) next.delete(r.index);
      else next.add(r.index);
      return next;
    });
  };

  const jumpToFailed = (): void => {
    setExpanded(true);
    setFilter(rows.length > FILTER_MIN ? FILTER_FAILED : FILTER_ALL);
    setJumps((j) => j + 1);
  };

  const showFilter = expanded && rows.length > FILTER_MIN;
  const items = showFilter ? buildFilterItems(rows.map((r) => describeCall(r.call).verb), failed.length) : [];
  const selected = items.some((i) => i.key === filter) ? filter : FILTER_ALL;
  const visible = !showFilter || selected === FILTER_ALL
    ? rows
    : rows.filter((r) =>
        selected === FILTER_FAILED ? r.call.status === "failed" : `verb:${describeCall(r.call).verb}` === selected,
      );

  const renderRow = (r: CallRowData): ReactNode => (
    <CallRow
      key={r.index}
      row={r}
      open={isOpen(r)}
      onToggle={() => toggle(r)}
      rowRef={r.index === firstFailed ? (el) => (firstFailedRef.current = el) : undefined}
    />
  );

  const fold = (cls: string): ReactNode => (
    <UnstyledButton className={`run-fold ${cls}`} aria-expanded={true} onClick={() => setExpanded(false)}>
      收起動作
    </UnstyledButton>
  );

  const peek = expanded ? null : peekRow(rows, running, failedRun);
  const parts = record === null ? [] : summaryLine(record, rows.length, failed.length);

  return (
    <section className="run-calls" aria-label="動作清單">
      {record !== null && record.outcome !== null && record.summary !== null && record.summary !== "" ? (
        <div className="run-last-said">
          <div className="run-last-said-label">工人最後說</div>
          <p className="run-summary-text">{record.summary}</p>
        </div>
      ) : null}
      {record === null ? null : (
        <p className="run-overview-line">
          {parts.map((p, i) => (
            <span key={i}>
              {i > 0 ? " · " : null}
              {/^\d+ 個失敗$/.test(p) ? (
                <UnstyledButton className="run-failed-count" onClick={jumpToFailed}>
                  {p}
                </UnstyledButton>
              ) : (
                p
              )}
            </span>
          ))}
        </p>
      )}
      {rows.length === 0 ? (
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
            {visible.map(renderRow)}
          </List>
          {fold("end")}
        </>
      ) : (
        <>
          <UnstyledButton className="run-fold" aria-expanded={false} onClick={() => setExpanded(true)}>
            展開動作
          </UnstyledButton>
          {peek === null ? null : (
            <List type="ordered" listStyleType="none" className="run-call-list run-call-peek">
              {renderRow(peek)}
            </List>
          )}
        </>
      )}
    </section>
  );
}
