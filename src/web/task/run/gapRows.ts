import type { RunGap, RunTimes } from "../../../shared/run-record.ts";

// 空檔那幾行插在哪、總計那一行寫什麼（specs/run-log-gaps）。純函式。

export type GapItem = { kind: "gap"; gap: RunGap };

// 清單原本的一列：動作或「工人說」，各自有序號。
type Item = { kind: "call" | "said"; row: { index: number } };

// 空檔排在序號小於 after_calls 的動作、與 said 序號小於 said_before 的「工人說」之後，其他東西之前。
// gaps 已經照位置排好。
export function insertGaps<T extends Item>(items: T[], gaps: RunGap[]): (T | GapItem)[] {
  const out: (T | GapItem)[] = [];
  let k = 0;
  for (const item of items) {
    for (; k < gaps.length; k++) {
      const gap = gaps[k]!;
      if (item.row.index < (item.kind === "call" ? gap.after_calls : gap.said_before)) break;
      out.push({ kind: "gap", gap });
    }
    out.push(item);
  }
  for (const gap of gaps.slice(k)) out.push({ kind: "gap", gap });
  return out;
}

// 四捨五入成秒後不到 60 寫秒，滿 60 寫整數分鐘。
function total(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.round(seconds / 60)}m`;
}

export function timesLine(times: RunTimes): string {
  const parts = times.wait_ms === null ? [] : [`等背景 ${total(times.wait_ms)}`];
  parts.push(`動作 ${total(times.action_ms)}`, `準備 ${total(times.prep_ms)}`);
  return parts.join(" · ");
}
