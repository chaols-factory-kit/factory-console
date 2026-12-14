import type { Task } from "../../shared/model.ts";

// 待決定：開著，而且 place.state 是 waiting。決定頁的佇列、導覽數字、待決定區都用這個條件。
export function isWaitingTask(task: Task): boolean {
  return task.state === "open" && task.place?.state === "waiting";
}

// 卡片點下去的去向：待決定的到決定頁，其他到任務頁。
export function taskHref(task: Task): string {
  return isWaitingTask(task) ? `#/decide/${task.number}` : `#/task/${task.number}`;
}
