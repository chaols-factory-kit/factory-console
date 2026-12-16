import type { Decision, DecisionStation, Task } from "../../../shared/model.ts";

// 這一站的決定，新到舊。舊資料沒有 decisions 當 []。
export function decisionsFor(task: Task, station: DecisionStation): Decision[] {
  return (task.decisions ?? []).filter((d) => d.station === station).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
