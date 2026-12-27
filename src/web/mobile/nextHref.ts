import type { Task } from "../../shared/model.ts";
import { resolve } from "./MobileHome.tsx";

// 手機的「決定下一筆」去哪：跟首頁卡片同一個決定頁。
// 規格關卡要靠規格清單才知道網址，這裡不為它多讀一次：開手機任務頁，上面有「去決定」。
export function mobileNextHref(task: Task): string {
  const r = resolve(task, []);
  return r.kind === "other" ? `#/m/task/${task.number}` : r.href;
}
