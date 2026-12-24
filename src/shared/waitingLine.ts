// 第三行的字。代號對字的表只放這一處，四個畫面都從這裡拿。表見 specs/waiting-reason-line/design.md 6.2。
import type { Handling } from "./handling.ts";
import type { Task } from "./model.ts";
import { isQueued } from "./queue.ts";
import { stoppedKind } from "./stoppedKind.ts";

const AUTO_LINES: { label: string; code: string; text: string }[] = [
  { label: "fac-review-flagged", code: "slots-full", text: "工人忙線" },
  { label: "fac-evidence", code: "ci-running", text: "CI 進行中" },
  { label: "fac-evidence", code: "mergeable-pending", text: "GitHub 檢查衝突中" },
  { label: "fac-evidence", code: "merged", text: "準備上線" },
  { label: "fac-evidence", code: "main-checkout-busy", text: "準備上線" },
  { label: "fac-evidence", code: "verify-rerun", text: "重跑驗證中" },
];

// held 的 cause 對字。只看 cause，不看 reason。表見 specs/held-short-line/design.md 6.2。
const HELD_LINES: Record<string, string> = {
  major: "重大，親自決定",
  mismatch: "兩次新版畫面不同，看差異",
  "mismatch-no-diff": "兩次新版畫面不同，看差異",
  "queue-kicked": "合併沒成功，看留言",
  "merge-failed": "合併沒成功，看留言",
  "ci-red": "退回過但沒修好，看留言",
  conflict: "退回過但沒修好，看留言",
  "risk-stale": "說明或證據不能用，要重跑",
  "evidence-stale": "說明或證據不能用，要重跑",
  "risk-no-level": "說明或證據不能用，要重跑",
};
const HELD_OTHER = "派工停下來了，看留言";

export function waitingLine(task: Task, handling: Handling): string | null {
  const note = task.waiting_note;
  if (isQueued({ pulls: task.pulls ?? [] })) return null;
  const labels = task.status_labels;
  // 停手之後 PR 已合併：查不到對照（含沒有等待檔）寫準備上線。見 specs/dispatch-stopped-merged/design.md 6.2。
  if (handling === "auto" && task.dispatch_stopped?.merged_at) {
    const hit = note === undefined ? undefined : AUTO_LINES.find((l) => labels.includes(l.label) && l.code === note.code);
    return hit?.text ?? "準備上線";
  }
  // 連續被砍掉：派工沒給專屬代號，靠 stoppedKind 認留言的固定片語。
  if (handling === "owner" && stoppedKind(task) === "cut") return "連續被砍掉，先看這台機器";
  if (note === undefined) return null;
  if (handling === "owner") {
    if (note.code === "worker-failed") return "工人失敗，看留言";
    if (note.code === "worker-stopped") return "工人停了，看最後的輸出";
    if (note.code === "advanced-stuck") return "標籤沒變，看執行紀錄";
    if (labels.includes("fac-evidence") && note.code === "pr-missing") return "PR 不見了，看要重做還是關掉";
    if (labels.includes("fac-evidence") && note.code === "held") {
      const cause = note.cause;
      return (cause !== undefined && Object.hasOwn(HELD_LINES, cause) ? HELD_LINES[cause] : undefined) ?? HELD_OTHER;
    }
    if (labels.includes("fac-needs-spec") && note.code === "held" && note.cause === "spec-hold") return "規格有問題要你回答";
    return null;
  }
  if (handling === "auto") {
    return AUTO_LINES.find((l) => labels.includes(l.label) && l.code === note.code)?.text ?? null;
  }
  return null;
}

// 滑鼠提示：有第三行，而且 reason 不是空字串，才回完整理由。
export function waitingTitle(task: Task, handling: Handling): string | undefined {
  if (waitingLine(task, handling) === null) return undefined;
  const reason = task.waiting_note?.reason;
  return reason === undefined || reason === "" ? undefined : reason;
}
