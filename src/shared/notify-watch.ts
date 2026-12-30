import type { Task } from "./model.ts";
import type { OuterStatus } from "./outer-loop.ts";

// GET /api/notify-watch 的回應。只有開著的任務；型別沿用 Task，通知判斷的函式不用改。
export interface NotifyWatchResponse {
  // 這份暫存讀的時間，ISO 字串。
  now: string;
  tasks: Task[];
  // 外迴圈的狀況。每一次請求重算，不進任務暫存。
  outer?: OuterStatus;
}

// ?only=outer：只問狀況。
export interface OuterOnlyResponse {
  now: string;
  outer: OuterStatus;
}
