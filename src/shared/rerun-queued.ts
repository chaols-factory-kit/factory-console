// 重新派工已送出、派工還沒接走：任務身上有 gates.json 的 rerun_label。它在等派工，不在等廠主。
// 只從標籤判斷，重新整理、換手機看都一樣（specs/next-decision-all-sends/design.md 第 6 節 B）。純函式。
import type { GateSettings, Task } from "./model.ts";

function applies(task: Task, label: string): boolean {
  const place = task.place;
  if (task.state !== "open" || place === null) return false;
  if (!(task.gate_labels ?? []).includes(label)) return false;
  // 工人已經接走、等上線或上線中的不動。上線沒成功是停下來等廠主，照樣算。
  return place.state !== "running" && place.ship !== "waiting" && place.ship !== "running";
}

// 成立的改算待派工，box 不動。沒有一筆要改就回原本那一份清單。
export function applyRerunQueued(tasks: Task[], settings: GateSettings | null): Task[] {
  // 設定讀不到、或沒有名稱：當成沒有標籤。
  const label = settings?.rerun_label;
  if (!label) return tasks;
  let changed = false;
  const out = tasks.map((t): Task => {
    if (!applies(t, label) || t.place === null) return t;
    if (t.rerun_queued === true && t.place.state === "queued") return t;
    changed = true;
    return { ...t, rerun_queued: true, place: { ...t.place, state: "queued" } };
  });
  return changed ? out : tasks;
}
