import type { PullRequest, Task } from "../../shared/model.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";

// 手機審查與驗證兩個畫面共用的判斷。判斷只寫這一份。
export { stepBackOf } from "../actions/StepBack.tsx";

export interface Cell {
  level: SeverityLevel;
  name: string;
  scope: string;
  reversibility: string;
}

// 沒分級（含沒有標籤與互相矛盾）回 null。
export function cellOf(task: Task): Cell | null {
  const level = task.severity.level;
  if (level === null) return null;
  const { name, scope, reversibility } = SEVERITY[level];
  return { level, name, scope, reversibility };
}

// 難撤銷 × 大範圍與沒分級：要在手機上把 diff 一個檔案一個檔案讀完才能放行。
export function needsDiffRead(task: Task): boolean {
  const cell = cellOf(task);
  return cell === null || cell.level === "major";
}

// 難撤銷 × 小範圍：要有人認帳。
export function needsAccountable(task: Task): boolean {
  return cellOf(task)?.level === "important";
}

// 合併確認要勾「我認帳」：難撤銷 × 小範圍，加上要讀 diff 的那兩種。
export function needsAck(task: Task): boolean {
  return needsAccountable(task) || needsDiffRead(task);
}

const CI_TEXT: Record<PullRequest["ci"], string> = {
  success: "成功",
  failure: "失敗",
  pending: "等待中",
  none: "沒有 CI",
};

export function ciText(pull: Pick<PullRequest, "ci">): string {
  return CI_TEXT[pull.ci];
}
