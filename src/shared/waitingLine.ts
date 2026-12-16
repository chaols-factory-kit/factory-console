// 第三行的字。代號對字的表只放這一處，四個畫面都從這裡拿。表見 specs/waiting-reason-line/design.md 6.2。
import type { Handling } from "./handling.ts";
import type { Task } from "./model.ts";
import { isQueued } from "./queue.ts";

const AUTO_LINES: { label: string; code: string; text: string }[] = [
  { label: "fac-review-flagged", code: "slots-full", text: "工人忙線" },
  { label: "fac-evidence", code: "ci-running", text: "CI 進行中" },
  { label: "fac-evidence", code: "mergeable-pending", text: "GitHub 檢查衝突中" },
  { label: "fac-evidence", code: "merged", text: "準備上線" },
  { label: "fac-evidence", code: "main-checkout-busy", text: "準備上線" },
];

export function waitingLine(task: Task, handling: Handling): string | null {
  const note = task.waiting_note;
  if (note === undefined) return null;
  if (isQueued({ pulls: task.pulls ?? [] })) return null;
  const labels = task.status_labels;
  if (handling === "owner") {
    if (note.code === "worker-failed") return "工人失敗，看留言";
    if (labels.includes("fac-evidence") && note.code === "pr-missing") return "PR 不見了，看要重做還是關掉";
    if (labels.includes("fac-evidence") && note.code === "held") return note.reason === "" ? null : note.reason;
    return null;
  }
  if (handling === "auto") {
    return AUTO_LINES.find((l) => labels.includes(l.label) && l.code === note.code)?.text ?? null;
  }
  return null;
}
