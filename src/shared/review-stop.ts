// 審查那一格會停，任務帶審查結果、還沒貼「看過了」：它在等廠主，不在待派工。
// 前後端同一份，純函式。不發請求、不讀 line.stations 與 line.edges。
import { effective, REVIEW_GATE } from "./effective.ts";
import type { GateSettings, Task } from "./model.ts";

type ParentLike = Pick<Task, "gate_labels"> | null | undefined;

export const REVIEW_CLEAN = "fac-review-clean";
export const REVIEW_FLAGGED = "fac-review-flagged";
// 預設只算 clean。決定頁兩種審查結果都算，傳 BOTH_REVIEW_STATES。
export const BOTH_REVIEW_STATES: readonly string[] = [REVIEW_CLEAN, REVIEW_FLAGGED];

// 設定讀得出來，而且有 reviewed_label。
function readable(settings: GateSettings | null | undefined): settings is GateSettings {
  return settings != null && settings.status === "ok" && settings.reviewed_label !== "";
}

// 這筆任務實際生效的審查那一格是「停」。設定讀不出來回 false。
export function reviewCellStops(task: Pick<Task, "gate_labels">, settings: GateSettings | null | undefined, parent?: ParentLike): boolean {
  if (!readable(settings)) return false;
  return effective(task, settings, parent).cells[REVIEW_GATE] === "stop";
}

// 已貼「看過了」。設定讀不出來回 false。
export function reviewSeen(task: Pick<Task, "gate_labels">, settings: GateSettings | null | undefined): boolean {
  if (!readable(settings)) return false;
  return (task.gate_labels ?? []).includes(settings.reviewed_label);
}

export function isReviewStopping(
  task: Pick<Task, "state" | "status_labels" | "gate_labels">,
  settings: GateSettings | null | undefined,
  parent?: ParentLike,
  states: readonly string[] = [REVIEW_CLEAN],
): boolean {
  if (task.state !== "open") return false;
  const on = task.status_labels;
  if (!on.some((l) => states.includes(l))) return false;
  if (!states.includes(REVIEW_FLAGGED) && on.includes(REVIEW_FLAGGED)) return false;
  if (!readable(settings)) return false;
  return reviewCellStops(task, settings, parent) && !reviewSeen(task, settings);
}

// 符合的改放審查關卡、待決定。其他原物件回傳（參照不變）。
export function applyReviewStop(
  tasks: Task[],
  settings: GateSettings | null | undefined,
  parentOf: (task: Task) => ParentLike,
): Task[] {
  if (tasks.length === 0) return tasks;
  return tasks.map((t) => {
    if (t.place === null || t.place.state === "running") return t;
    if (!isReviewStopping(t, settings, parentOf(t))) return t;
    if (t.place.box === "審查關卡" && t.place.state === "waiting") return t;
    return { ...t, place: { ...t.place, box: "審查關卡", state: "waiting" } };
  });
}
