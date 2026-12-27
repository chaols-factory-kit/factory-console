// 下一筆要決定的：從已排好的待決定清單挑，純函式。判法見 specs/next-decision/design.md 6 的 A。
import { isQueueChecking, taskHandling, type HandlingCtx } from "./handling.ts";
import type { Task } from "./model.ts";

export interface NextDecision {
  next: Task | null;
  // 篩完的筆數，含 next 那一筆。
  remaining: number;
}

// queue 已照 compareWaiting 排好，順序照用，不再排序。
// 只留親自決定；帶 fac-wont-do 的、合併佇列還沒定的、編號在 skip 裡的去掉。handling.ts 的 ALWAYS_OWNER 不動。
export function pickNext(queue: readonly Task[], ctx: HandlingCtx, skip: ReadonlySet<number>): NextDecision {
  const left = queue.filter(
    (t) => !skip.has(t.number) && !isQueueChecking(t) && !t.status_labels.includes("fac-wont-do") && taskHandling(t, ctx) === "owner",
  );
  return { next: left[0] ?? null, remaining: left.length };
}
