import type { PollResponse, Task } from "../../shared/model.ts";
import { mergeSlim } from "./mergeSlim.ts";

// 瘦的任務換回手上舊版的 line、body、label_events（規則同 mergeSlim）；完整版照新的用。
function swapIn(t: Task, known: Map<number, Task>): Task {
  if (t.slim !== true) return t;
  const old = known.get(t.number);
  return mergeSlim([t], old === undefined ? new Map() : new Map([[t.number, old]]))[0]!;
}

// 請求帶的 open：手上算開著的編號。
export function openNumbers(known: ReadonlyMap<number, Task>): number[] {
  const out: number[] = [];
  for (const [n, t] of known) if (t.state === "open") out.push(n);
  return out;
}

// 把這一輪的回應合進手上那一份（design 6.2）。回傳新的清單，known 會被改成同一份。
// 開著的以這一輪為準；沒提到的（已關的、讀取失敗的）原樣留著；
// gone 的 closed 換回舊版內容、狀態用 gone 的；deleted、moved 拿掉。
export function mergePoll(body: Pick<PollResponse, "tasks" | "gone">, known: Map<number, Task>): Task[] {
  for (const t of body.tasks) known.set(t.number, swapIn(t, known));
  for (const g of body.gone ?? []) {
    if (g.result === "closed") {
      if (g.task !== undefined) known.set(g.number, swapIn(g.task, known));
    } else {
      known.delete(g.number);
    }
  }
  return [...known.values()];
}
