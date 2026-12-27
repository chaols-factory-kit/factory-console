import { List, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunRecord, RunStep } from "../../../shared/run-record.ts";
import { CallFilter, buildFilterItems, FILTER_ALL, FILTER_FAILED, FILTER_SAID } from "./CallFilter.tsx";
import { CallRow, type CallRowData } from "./CallRow.tsx";
import { rowCosts, tokenLine } from "./callCost.ts";
import { describeCall, summaryLine } from "./callText.ts";
import { RunLastSaid } from "./RunLastSaid.tsx";
import { SaidRow, saidRowsOf, type SaidRowData } from "./SaidRow.tsx";

// 動作清單。預設縮成一條「展開動作」，點開由舊到新全部列出，上下各一條「收起動作」。
// 工人中途說的話照發生的順序插在動作之間。列（動作加說的話）超過 FILTER_MIN 個才有篩選。
// 縮著時，跑著或失敗的那一輪留一列動作，看得出停在哪。
// 失敗與被擋分開：失敗用紅底與紅字，被擋用另一種圖示與字，兩者都有文字，不只靠顏色。
// 動作的內容一律當純文字；說的話排 Markdown。

const FILTER_MIN = 12;

type Item = { kind: "call"; row: CallRowData } | { kind: "said"; row: SaidRowData };

// 這一輪的清單有沒有東西可列。只有說的話而沒有動作也算。
export function hasRunRows(record: RunRecord): boolean {
  return record.steps.some((s) => s.calls.length > 0) || saidRowsOf(record).length > 0;
}

// 照 after_calls 插。那是檔案裡的順序，不拿時間排，讀不到時間也排得對。
function merge(calls: CallRowData[], said: SaidRowData[]): Item[] {
  const out: Item[] = [];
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
  // 展開的列：沒動過的失敗列預設展開，所以存「被使用者翻過的」。
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set());
  // 說的話預設收合，存點開的那幾列。
  const [openSaid, setOpenSaid] = useState<ReadonlySet<number>>(new Set());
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

  const toggleSaid = (index: number): void => {
    setOpenSaid((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const jumpToFailed = (): void => {
    setExpanded(true);
    setFilter(total > FILTER_MIN ? FILTER_FAILED : FILTER_ALL);
    setJumps((j) => j + 1);
  };

  const showFilter = expanded && total > FILTER_MIN;
  const items = showFilter ? buildFilterItems(rows.map((r) => describeCall(r.call).verb), failed.length, said.length) : [];
  const selected = items.some((i) => i.key === filter) ? filter : FILTER_ALL;
  const all = merge(rows, said);
  // 選失敗或某一種動詞時，說的話不列。
  const visible = !showFilter || selected === FILTER_ALL
    ? all
    : all.filter((it) => {
        if (it.kind === "said") return selected === FILTER_SAID;
        return selected === FILTER_FAILED ? it.row.call.status === "failed" : `verb:${describeCall(it.row.call).verb}` === selected;
      });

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
            {visible.map((it) =>
              it.kind === "call" ? (
                renderRow(it.row)
              ) : (
                <SaidRow key={`said-${it.row.index}`} row={it.row} open={openSaid.has(it.row.index)} onToggle={() => toggleSaid(it.row.index)} />
              ),
            )}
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
      <RunLastSaid record={record} />
    </section>
  );
}
