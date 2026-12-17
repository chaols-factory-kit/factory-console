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

// 難撤銷 × 大範圍與沒分級：要逐行讀 diff，手機上不給按鈕。
export function handsOffToDesktop(task: Task): boolean {
  const cell = cellOf(task);
  return cell === null || cell.level === "major";
}

// 難撤銷 × 小範圍：要有人認帳。
export function needsAccountable(task: Task): boolean {
  return cellOf(task)?.level === "important";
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
