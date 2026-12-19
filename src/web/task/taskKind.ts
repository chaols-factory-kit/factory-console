import type { Task } from "../../shared/model.ts";
import { keyOfStation, type StationKey } from "../../shared/task-stations.ts";

// 任務種類。左欄依它決定列哪些步驟（specs/task-middle-column/design.md 6.1）。純函式。

export type TaskKind = "parent" | "child" | "simple" | "unknown";

export function visitedStations(task: Task): Set<StationKey> {
  const out = new Set<StationKey>();
  for (const s of task.line?.stations ?? []) {
    const k = keyOfStation(s.station);
    if (k !== null && s.visited) out.add(k);
  }
  return out;
}

// relationLoaded：子任務與主任務的關係讀到了沒有。沒讀到時，不是主任務的就不知道是不是子任務。
export function taskKind(task: Task, parent: Task | null, kids: Task[], relationLoaded = true): TaskKind {
  if (parent !== null) return "child";
  const labels = task.status_labels ?? [];
  const visited = visitedStations(task);
  if (kids.length > 0 || labels.includes("fac-needs-spec") || visited.has("spec")) return "parent";
  if (!relationLoaded) return "unknown";
  if (visited.has("implement") || labels.includes("fac-ready")) return "simple";
  return "unknown";
}
