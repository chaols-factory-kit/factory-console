import { List, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../icons/Icon.tsx";
import { Blocked, Failed } from "../../icons/index.ts";
import type { RunCall, RunRecord, RunStep } from "../../../shared/run-record.ts";
import { describeCall, summaryLine } from "./callText.ts";

// 動作清單。一行一個動作：編號、動詞、目標、狀態。點列展開完整內容。
// 失敗與被擋分開：失敗用紅底與紅字，被擋用另一種圖示與字，兩者都有文字，不只靠顏色。
// 內容一律當純文字。

export const RUN_CALLS_LIMIT = 12;

interface Row {
  n: number;
  call: RunCall;
}

function StatusMark({ call }: { call: RunCall }): ReactNode {
  if (call.status === "failed") {
    return (
      <span className="run-call-mark">
        <Icon of={Failed} size={14} /> 失敗
      </span>
    );
  }
  if (call.status === "blocked") {
    return (
      <span className="run-call-mark">
        <Icon of={Blocked} size={14} /> 被擋
      </span>
    );
  }
  if (call.status === "pending") {
    return (
      <span className="run-call-mark">
        <span className="run-call-spin" aria-hidden="true" /> 進行中
      </span>
    );
  }
  return null;
}

function CallRow({
  row,
  open,
  onToggle,
  rowRef,
}: {
  row: Row;
  open: boolean;
  onToggle: () => void;
  rowRef: ((el: HTMLLIElement | null) => void) | undefined;
}): ReactNode {
  const { call, n } = row;
  const { verb, target } = describeCall(call);
  return (
    <li className="run-call" data-status={call.status} ref={rowRef}>
      <UnstyledButton className="run-call-head" aria-expanded={open} onClick={onToggle}>
        <span className="run-call-n run-num">{n}</span>
        <span className="run-call-verb">{verb}</span>
        <span className="run-call-target">{target}</span>
        <StatusMark call={call} />
      </UnstyledButton>
      {open ? (
        <div className="run-call-body">
          {call.input === "" ? null : <pre className="run-call-input">{call.input}</pre>}
          {call.error === null ? null : (
            <pre className="run-call-error">{call.error.kind === "text" ? call.error.text : "沒有存錯誤訊息"}</pre>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function RunCalls({ steps, record = null }: { steps: RunStep[]; record?: RunRecord | null }): ReactNode {
  const rows: Row[] = steps.flatMap((s) => s.calls).map((call, i) => ({ n: i + 1, call }));
  // 展開的列：沒動過的失敗列預設展開，所以存「被使用者翻過的」。
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [jumps, setJumps] = useState(0);
  const firstFailedRef = useRef<HTMLLIElement | null>(null);

  const failed = rows.filter((r) => r.call.status === "failed");
  const running = record?.alive === "running";

  // 點失敗數之後，攤開的列畫出來了才捲。
  useEffect(() => {
    if (jumps > 0) firstFailedRef.current?.scrollIntoView({ block: "center" });
  }, [jumps]);

  const isOpen = (r: Row): boolean => (r.call.status === "failed") !== flipped.has(r.n);
  const toggle = (r: Row): void => {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(r.n)) next.delete(r.n);
      else next.add(r.n);
      return next;
    });
  };

  const hidden = showAll ? 0 : Math.max(0, rows.length - RUN_CALLS_LIMIT);
  const visible = hidden > 0 ? rows.slice(hidden) : rows;
  const firstFailedN = failed[0]?.n ?? null;

  const jumpToFailed = (): void => {
    setShowAll(true);
    setFlipped(openAllExcept(rows));
    setJumps((j) => j + 1);
  };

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
      ) : (
        <>
          {hidden > 0 ? (
            <UnstyledButton className="run-more" onClick={() => setShowAll(true)}>
              {`看前面 ${hidden} 個動作`}
            </UnstyledButton>
          ) : null}
          <List type="ordered" listStyleType="none" className="run-call-list">
            {visible.map((r) => (
              <CallRow
                key={r.n}
                row={r}
                open={isOpen(r)}
                onToggle={() => toggle(r)}
                rowRef={r.n === firstFailedN ? (el) => (firstFailedRef.current = el) : undefined}
              />
            ))}
          </List>
        </>
      )}
    </section>
  );
}

// 全部展開。flipped 存的是跟預設（失敗展開）不同的列，所以非失敗的列都要翻。
function openAllExcept(rows: Row[]): ReadonlySet<number> {
  return new Set(rows.filter((r) => r.call.status !== "failed").map((r) => r.n));
}
