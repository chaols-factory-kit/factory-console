import type { Task } from "../../../shared/model.ts";
import { stationStates } from "../../../shared/task-stations.ts";

// 這一站現在正在跑嗎：現在站是 key，而且 place.state 是 running。
// 待派工（queued）還沒有那一輪可讀，所以不算。（specs/station-running-log/design.md 6.1）
export function stationRunning(task: Task, key: "implement" | "review" | "verify"): boolean {
  // 舊的測試資料沒有 place 這一欄（undefined），也當作沒在跑。
  if (task.place === null || task.place === undefined) return false;
  return task.place.state === "running" && stationStates(task, null).current === key;
}
