import type { Decision, Task } from "../../shared/model.ts";

// 一筆決定在 task.decisions 的位置：d-<n>。用位置不用時間，同一刻兩筆也不會撞。
export function decisionKey(task: Task, d: Decision): string {
  return `d-${(task.decisions ?? []).indexOf(d)}`;
}
