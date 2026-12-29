// 「待決定」與「新到」的判斷。純函式：不讀時鐘、不碰網路、不存。
import { type Handling, type HandlingCtx, NO_HANDLING_CTX, taskHandling } from "./handling.ts";
import type { Task } from "./model.ts";

export type GateName = "規格關卡" | "審查關卡" | "驗證關卡" | "待補充" | "待裁決" | "工廠外迴圈";

export interface PendingGate {
  number: number;
  title: string;
  gate: GateName;
  key: string; // `${number}:${gate}`，不含 handling
  handling: Exclude<Handling, "parked">; // 待開工不進通知。只有三個關卡可能是 auto；待補充、待裁決一律 owner
}

// 回這筆任務落在哪幾格，順序照 design.md 6.1 的表由上到下。
function gatesOf(task: Task): GateName[] {
  // 外迴圈任務只看要不要廠主做事，不看狀態標籤。
  if (task.outer !== undefined) return task.outer.waiting === null ? [] : ["工廠外迴圈"];
  const labels = task.status_labels;
  const out: GateName[] = [];
  if (labels.includes("fac-needs-spec")) out.push("規格關卡");
  if (labels.includes("fac-in-pr") && (labels.includes("fac-review-clean") || labels.includes("fac-review-flagged"))) {
    out.push("審查關卡");
  }
  // 合併過、等上線或上線中的：廠主已經按過合併，不是關卡。上線沒成功的照舊。
  const ship = task.place?.ship;
  if (labels.includes("fac-evidence") && ship !== "waiting" && ship !== "running") out.push("驗證關卡");
  if (labels.includes("fac-needs-info")) out.push("待補充");
  if (labels.includes("fac-needs-decision")) out.push("待裁決");
  return out;
}

// 任務編號由小到大，同編號照表由上到下。
// ctx 沒給（或設定讀不到）就全部是要介入。
export function pendingGates(tasks: readonly Task[], ctx: HandlingCtx = NO_HANDLING_CTX): PendingGate[] {
  const out: PendingGate[] = [];
  for (const t of [...tasks].sort((a, b) => a.number - b.number)) {
    if (t.state !== "open") continue;
    const gates = gatesOf(t);
    if (gates.length === 0) continue;
    const h = taskHandling(t, ctx);
    // 待開工不通知，也不進 known；之後判成別種，下一次讀取才算新到。
    if (h === "parked") continue;
    for (const gate of gates) {
      out.push({
        number: t.number,
        title: t.title,
        gate,
        key: `${t.number}:${gate}`,
        handling: h === "auto" && gate !== "待補充" && gate !== "待裁決" ? "auto" : "owner",
      });
    }
  }
  return out;
}

// 不改 known。加進集合是呼叫端的事。
export function arrivals(pending: readonly PendingGate[], known: ReadonlySet<string>): PendingGate[] {
  return pending.filter((p) => !known.has(p.key));
}
