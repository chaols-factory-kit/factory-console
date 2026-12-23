import type { Task, TaskLoadEvent, TaskNeighbor, TaskRelationsRead } from "../../shared/model.ts";
import { readEvents } from "../load/useLoad.ts";
import { taskLoadUrl } from "./useFullTask.ts";

export interface TaskOnce {
  task: Task;
  neighbors: TaskNeighbor[];
  relations: TaskRelationsRead;
}

// 動作成功之後，單筆重讀：讀 /api/tasks/:n/load 到 task 事件為止。
// 讀失敗、找不到、沒有 task 事件都回 null，不丟錯（動作本身已成功，下一次輪詢會補上）。
export async function readTaskOnce(number: number, signal?: AbortSignal): Promise<TaskOnce | null> {
  let got: TaskOnce | null = null;
  try {
    await readEvents<TaskLoadEvent>(
      fetch,
      taskLoadUrl(number, globalThis.location?.search ?? ""),
      (a) => {
        if (a.type === "task") got = { task: a.task, neighbors: a.neighbors, relations: a.relations };
      },
      signal,
    );
  } catch {
    return null;
  }
  return signal?.aborted === true ? null : got;
}
