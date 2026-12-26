import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { Text } from "../../Text.tsx";
import { formatClock, splitFeedback } from "./callCost.ts";
import css from "./SaidRow.module.css";

// 「工人說」那一列：工人中途停下來說的一次話，插在動作之間（specs/task-run-log-3）。
// 開始時間、「工人說」、第一行，沒有花多久與費用。點開才看全文。電腦與手機同一個元件。

export interface SaidRowData {
  // 在 record.said 裡的位置。只用來記「哪幾列點開了」。
  index: number;
  at_ms: number | null;
  // 它前面有幾個動作。
  after_calls: number;
  // 去掉「工廠回饋」之後的全文。
  body: string;
}

// 列得出來的那幾次：去掉「工廠回饋」之後是空的不列。
export function saidRowsOf(record: RunRecord | null): SaidRowData[] {
  return (record?.said ?? []).flatMap((s, index) => {
    const body = splitFeedback(s.text);
    return body.trim() === "" ? [] : [{ index, at_ms: s.at_ms, after_calls: s.after_calls, body }];
  });
}

export function SaidRow({ row, open, onToggle }: { row: SaidRowData; open: boolean; onToggle: () => void }): ReactNode {
  const first = row.body.split("\n").find((line) => line.trim() !== "")?.trim() ?? "";
  return (
    <li className={`run-said ${css.said}`}>
      <UnstyledButton className={`run-call-head ${css.head}`} aria-expanded={open} onClick={onToggle}>
        <span className="run-call-time run-num">{formatClock(row.at_ms)}</span>
        <span className={`run-call-verb ${css.verb}`}>工人說</span>
        <span className="run-call-target">{first}</span>
      </UnstyledButton>
      {open ? (
        <div className="run-call-body">
          <Text>{row.body}</Text>
        </div>
      ) : null}
    </li>
  );
}
