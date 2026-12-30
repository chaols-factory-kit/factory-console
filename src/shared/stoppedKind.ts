// 任務停在哪一種：工人失敗、工人停了、標籤沒變、連續被砍掉。純函式，不讀任何來源。
// 判法見 specs/stopped-label-unchanged/design.md 6.1。
import { isDispatchComment } from "../web/actions/decision.ts";
import type { Comment, Task } from "./model.ts";

export type StoppedKind = "failed" | "stopped" | "stuck" | "cut";

const BY_CODE: Record<string, StoppedKind> = {
  "worker-failed": "failed",
  "worker-stopped": "stopped",
  "advanced-stuck": "stuck",
};

// 上面那三個代號：派工恢復之後也不會再派，要廠主出手。分辨站的 stoppedKind 不算，所以要另外問代號的用這一支。
export const isWorkerStopCode = (code: string | undefined): boolean => code !== undefined && Object.hasOwn(BY_CODE, code);

// 派工程式寫死的片語（dispatch.py 的 report，result 是 cut）。
// 派工沒給被砍掉專屬代號，所以這是唯一認留言字的地方。有了代號就換掉它。
const CUT_PHRASE = "跑到一半被砍掉";
const DISPATCH_PREFIX = "派工：";

// 最新一則派工貼的留言（站名註記是 dispatch）。時間讀不出來的排在最前面，同時間取後面那一則。
export function latestDispatchComment(task: Task): Comment | null {
  let best: Comment | null = null;
  let bestAt = Number.NEGATIVE_INFINITY;
  for (const s of task.line?.stations ?? []) {
    for (const c of s.comments ?? []) {
      if (typeof c.body !== "string" || !isDispatchComment(c.body)) continue;
      const t = Date.parse(c.at);
      const at = Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
      if (best === null || at >= bestAt) {
        best = c;
        bestAt = at;
      }
    }
  }
  return best;
}

// 站名註記那一行之後的第一個非空行。
export function dispatchFirstLine(body: string): string {
  const lines = body.split(/\r?\n/).slice(1);
  return (lines.find((l) => l.trim() !== "") ?? "").trim();
}

export function stoppedKind(task: Task): StoppedKind | null {
  if (task.state !== "open") return null;
  if (task.place?.box === "分辨" || task.place?.stopped_from === "分辨") return null;
  // 合併過、等上線或上線中：留著的失敗紀錄是舊的，不畫停下來。
  if (task.place?.ship === "waiting" || task.place?.ship === "running") return null;
  const code = task.waiting_note?.code;
  if (code !== undefined && Object.hasOwn(BY_CODE, code)) return BY_CODE[code] ?? null;
  const labels = task.status_labels;
  if (labels.length !== 1 || labels[0] !== "fac-needs-decision") return null;
  const latest = latestDispatchComment(task);
  if (latest === null) return null;
  const first = dispatchFirstLine(latest.body);
  return first.startsWith(DISPATCH_PREFIX) && first.includes(CUT_PHRASE) ? "cut" : null;
}
