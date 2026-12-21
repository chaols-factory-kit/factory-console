import type { SpecFeature, Task } from "../../shared/model.ts";
import { stationStates } from "../../shared/task-stations.ts";
import { GATES, approvableGate, gateStates, type Gate } from "../specs/ApprovalBar.tsx";
import type { StepKey } from "./steps.ts";

type DocStep = Extract<StepKey, `spec-${string}`>;

const STEP_OF_GATE: Record<Gate, DocStep> = {
  requirements: "spec-requirements",
  design: "spec-design",
  tasks: "spec-tasks",
};

// 規格站現在在跑或待派工。左欄與重讀共用這一個判斷。
export function specStationActive(task: Task): boolean {
  if (stationStates(task, null).current !== "spec") return false;
  const state = task.place?.state;
  return state === "running" || state === "queued";
}

// 正在寫的那一份：第一份還沒寫好的。都寫好了是 null。
// 讀不到規格：規格站在跑（傳 task）就是需求，否則 null。
export function writingStep(feature: SpecFeature | null, task?: Task): DocStep | null {
  if (feature === null) return task !== undefined && specStationActive(task) ? "spec-requirements" : null;
  const s = gateStates(feature);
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
