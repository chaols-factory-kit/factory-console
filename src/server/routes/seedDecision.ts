// 預覽情境 seed-decision：造「只剩不處理的親自決定」與「沒有下一筆」。
// 只有 seed 模式才讀。見 specs/next-decision/design.md 的 F。
// 做法：待決定隊列（親自決定）只留一筆「現在要決定的」，其餘親自決定的開著任務拿掉。
//   last         ：只留那一筆。決定它之後沒有下一筆。
//   only-wont-do ：留那一筆，加上帶 fac-wont-do 的親自決定。決定它之後只剩不處理。
// 「那一筆」是照待決定列表的順序（compareWaiting）排第一個、不帶 fac-wont-do 的親自決定。
import { compareWaiting, taskHandling, type HandlingCtx } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { BOTH_REVIEW_STATES, isReviewStopping, reviewCellStops, reviewSeen } from "../../shared/review-stop.ts";

export const SEED_DECISION_MODES = ["last", "only-wont-do"] as const;
export type SeedDecisionMode = (typeof SEED_DECISION_MODES)[number];

export function seedDecision(raw: string | undefined): SeedDecisionMode | undefined {
  return SEED_DECISION_MODES.find((m) => m === raw);
}

const isWontDo = (t: Task): boolean => t.status_labels.includes("fac-wont-do");

// 在待決定列表上的任務。判法同前端 decide/queue.ts 的 waitingOnOwner：place 是 waiting，
// 再加審查那一格會停的、拿掉已看過的。進行中的重大任務 taskHandling 也是 owner，但它不在列表上，不能算。
function onWaitingList(t: Task, ctx: HandlingCtx): boolean {
  if (t.state !== "open") return false;
  const parent = ctx.parent(t) ?? undefined;
  const atReview = t.status_labels.some((l) => BOTH_REVIEW_STATES.includes(l));
  if (t.place?.state === "waiting" && !(atReview && reviewCellStops(t, ctx.settings, parent) && reviewSeen(t, ctx.settings))) return true;
  return isReviewStopping(t, ctx.settings, parent, BOTH_REVIEW_STATES);
}

// 待決定列表上，親自決定的那些，照列表的順序。
export function ownerTasks(tasks: readonly Task[], ctx: HandlingCtx): Task[] {
  return tasks.filter((t) => onWaitingList(t, ctx) && taskHandling(t, ctx) === "owner").sort(compareWaiting(ctx));
}

export function filterDecision(tasks: Task[], mode: SeedDecisionMode | undefined, ctx: HandlingCtx): Task[] {
  if (mode === undefined) return tasks;
  const owners = ownerTasks(tasks, ctx);
  const current = owners.find((t) => !isWontDo(t));
  const drop = new Set<number>();
  for (const t of owners) {
    if (t === current) continue;
    if (mode === "only-wont-do" && isWontDo(t)) continue;
    drop.add(t.number);
  }
  return tasks.filter((t) => !drop.has(t.number));
}
