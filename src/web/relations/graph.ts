import type { Task } from "../../shared/model.ts";
import { listable } from "../../shared/outer-loop.ts";

type TaskLite = Pick<Task, "number" | "title" | "state"> & Pick<Partial<Task>, "outer" | "place">;

const byNumber = (a: number, b: number): number => a - b;

// 擋住者裡在清單而且還開著的，由小到大。
export function openBlockers(blockedBy: number[], tasks: TaskLite[]): number[] {
  const open = new Set(tasks.filter((t) => t.state === "open" && listable(t)).map((t) => t.number));
  return [...new Set(blockedBy)].filter((n) => open.has(n)).sort(byNumber);
}
