import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { neighbours } from "./queue.ts";

// 上一筆、下一筆、第幾筆 / 共幾筆。只是連結，不打 API。
// 第一筆沒有上一筆、最後一筆沒有下一筆：元素不畫，不是 disabled。
export function Pager({ queue, number }: { queue: Task[]; number: number }): ReactNode {
  const n = neighbours(queue, number);
  if (n.index === null) return null;
  return (
    <nav className="decide-pager" aria-label="決定清單的前後">
      {n.prev === null ? null : <a href={`#/task/${n.prev.number}`}>上一筆 #{n.prev.number}</a>}
      <span className="decide-pager-count">
        {n.index + 1} / {n.total}
      </span>
      {n.next === null ? null : <a href={`#/task/${n.next.number}`}>下一筆 #{n.next.number}</a>}
    </nav>
  );
}
