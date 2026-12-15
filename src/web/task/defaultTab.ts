import type { Task } from "../../shared/model.ts";

export type TabId = "decide" | "trace" | "task";

// 打開任務頁時選中哪一個分頁。只在掛載與換任務時算一次（requirements 2）。
// 路由是 decide 一律「決定」；不是的話，在待決定清單裡開「決定」，其餘（沒在等、已關）開「經過」。
export function defaultTab(task: Task, queue: Task[], fromDecide: boolean): TabId {
  if (fromDecide) return "decide";
  return queue.some((t) => t.number === task.number) ? "decide" : "trace";
}
