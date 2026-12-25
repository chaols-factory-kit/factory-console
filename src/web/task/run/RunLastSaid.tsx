import type { ReactNode } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { Text } from "../../Text.tsx";
import { splitFeedback } from "./callCost.ts";

// 工人最後說。畫在動作下面，Markdown 排好版，沒有左邊的線。
// 跑著（outcome 是 null）、summary 空、或去掉「工廠回饋」之後空，都不畫。
export function RunLastSaid({ record }: { record: RunRecord | null }): ReactNode {
  if (record === null || record.outcome === null || !record.summary) return null;
  const body = splitFeedback(record.summary);
  if (body.trim() === "") return null;
  return (
    <div className="run-last-said">
      <div className="run-last-said-label">工人最後說</div>
      <Text>{body}</Text>
    </div>
  );
}
