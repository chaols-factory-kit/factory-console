import type { Task } from "../../shared/model.ts";

// 待決定：開著，而且 place.state 是 waiting。決定頁的佇列、導覽數字、待決定區都用這個條件。
export function isWaitingTask(task: Task): boolean {
  return task.state === "open" && task.place?.state === "waiting";
}

// 「工廠外迴圈」頁的網址。
export const outerHref = (mobile: boolean): string => (mobile ? "#/m/outer-loop" : "#/outer-loop");

// 卡片點下去的去向：任務頁，不帶站名（任務頁自己開現在的站）。外迴圈任務沒有任務頁，去外迴圈頁。
export function taskHref(task: Task): string {
  return task.outer === undefined ? `#/task/${task.number}` : outerHref(false);
}
