import type { Task } from "./model.ts";

// GET /api/notify-watch 的回應。只有開著的任務；型別沿用 Task，通知判斷的函式不用改。
export interface NotifyWatchResponse {
  // 這份暫存讀的時間，ISO 字串。
  now: string;
  tasks: Task[];
}
