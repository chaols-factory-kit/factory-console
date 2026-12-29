import { BOTH_REVIEW_STATES, isReviewStopping, reviewCellStops, reviewSeen } from "../../shared/review-stop.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { compareWaiting, type HandlingCtx, isQueueChecking, NO_HANDLING_CTX } from "../../shared/handling.ts";
import { compareSince, waitingTasks } from "../map/PipelineMap.tsx";

// 審查那一格要看的東西：設定，與每筆任務的主任務編號（沒有就 null）。
export interface ReviewGate {
  settings: GateSettings;
  parentOf: (number: number) => number | null;
}

const REVIEWED_STATES = ["fac-review-clean", "fac-review-flagged"];

// 待決定：原本的判法（place 是 waiting），再加審查那一格的規則。
// 實際生效的 review 是「停」：帶審查標籤而且沒有 reviewed_label 的算進來，已帶的拿掉（R8.1、8.3）。
// 是「自動」或讀不出來：照原來的判法（R8.4）。
export function waitingOnOwner(tasks: Task[], gate?: ReviewGate): Task[] {
  const base = waitingTasks(tasks);
  if (!gate || gate.settings.status !== "ok" || gate.settings.reviewed_label === "") return base;
  const { settings } = gate;
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  const parentOf = (t: Task): Task | undefined => {
    const parentNumber = gate.parentOf(t.number);
    return parentNumber === null ? undefined : byNumber.get(parentNumber);
  };
  const atReview = (t: Task): boolean => t.state === "open" && t.status_labels.some((l) => REVIEWED_STATES.includes(l));

  const kept = base.filter((t) => !(atReview(t) && reviewCellStops(t, settings, parentOf(t)) && reviewSeen(t, settings)));
  const inKept = new Set(kept.map((t) => t.number));
  // 加進來的在等廠主：place 照它改成 waiting，排序與畫面才跟其他待決定一致。
  const added = tasks
    // 重新派工已送出的在等派工，不加回來。
    .filter((t) => !inKept.has(t.number) && t.rerun_queued !== true && isReviewStopping(t, settings, parentOf(t), BOTH_REVIEW_STATES))
    .map((t): Task => (t.place && t.place.state !== "waiting" ? { ...t, place: { ...t.place, state: "waiting" } } : t));
  return [...kept, ...added].sort(compareSince);
}

export interface Neighbours {
  index: number | null;
  total: number;
  prev: Task | null;
  next: Task | null;
}

// 決定頁的清單。右欄清單與前後筆都用它，不另寫一份比較。
export function decisionQueue(tasks: Task[], gate?: ReviewGate): Task[] {
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  const ctx: HandlingCtx =
    gate === undefined
      ? NO_HANDLING_CTX
      : {
          settings: gate.settings,
          parent: (t) => {
            const p = gate.parentOf(t.number);
            return p === null ? null : (byNumber.get(p) ?? null);
          },
        };
  return waitingOnOwner(tasks, gate).sort(compareWaiting(ctx));
}

// 合併佇列還沒定的不當前後筆；目前這一筆自己沒定時 index 是 null，不畫。
export function neighbours(queue: Task[], number: number): Neighbours {
  const settled = queue.filter((t) => !isQueueChecking(t));
  const i = settled.findIndex((t) => t.number === number);
  if (i < 0) return { index: null, total: settled.length, prev: null, next: null };
  return { index: i, total: settled.length, prev: settled[i - 1] ?? null, next: settled[i + 1] ?? null };
}

// 等最久的那一筆。主導覽「等你決定」的目標。
export function oldestWaiting(tasks: Task[], gate?: ReviewGate): Task | null {
  return decisionQueue(tasks, gate)[0] ?? null;
}

// 主導覽「等你決定」的筆數標。0 不畫，超過 99 寫 99+。
export function navCount(n: number): string | null {
  if (n <= 0) return null;
  return n > 99 ? "99+" : String(n);
}
