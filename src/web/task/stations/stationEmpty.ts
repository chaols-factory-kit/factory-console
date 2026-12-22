import type { Task } from "../../../shared/model.ts";
import { stationRunning } from "./stationRunning.ts";

// 這一站沒有任何內容可畫：不在跑，而且沒有 PR（審查站：而且不是難撤銷 × 大範圍，那一格有「逐行讀 diff」）。
// 與 Implement、Review、Verify 各自的 `empty` 同一個判斷（#2406）；改那三處要一起改這裡。
// （specs/station-run-keep Requirement 2 第 9 條）
export function stationEmpty(task: Task, key: "implement" | "review" | "verify"): boolean {
  if (stationRunning(task, key) || task.pulls.length !== 0) return false;
  return key !== "review" || task.severity.level !== "major";
}
