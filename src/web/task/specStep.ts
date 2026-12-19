import type { SpecFeature } from "../../shared/model.ts";
import { GATES, approvableGate, gateStates, type Gate } from "../specs/ApprovalBar.tsx";
import type { StepKey } from "./steps.ts";

type DocStep = Extract<StepKey, `spec-${string}`>;

const STEP_OF_GATE: Record<Gate, DocStep> = {
  requirements: "spec-requirements",
  design: "spec-design",
  tasks: "spec-tasks",
};

// 正在寫的那一份：第一份還沒寫好的。讀不到規格或都寫好了是 null。
export function writingStep(feature: SpecFeature | null): DocStep | null {
  const s = feature === null ? null : gateStates(feature);
  if (s === null) return null;
  const g = GATES.find((x) => !s[x].generated);
  return g === undefined ? null : STEP_OF_GATE[g];
}

// 網址 #/task/<n>/spec 與跟隨走到規格時，開哪一份。
// 網址：等你核准的那一份，沒有就開需求。
// 跟隨：正在寫或等你核准的那一份，沒有就開需求。
export function specDocStep(feature: SpecFeature | null, mode: "url" | "follow"): DocStep {
  if (feature === null) return "spec-requirements";
  const gate = approvableGate(feature);
  if (gate !== null) return STEP_OF_GATE[gate];
  if (mode === "follow") return writingStep(feature) ?? "spec-requirements";
  return "spec-requirements";
}
