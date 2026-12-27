import { STATION_KEYS, keyOfSegment, type StationKey } from "../../shared/task-stations.ts";
import type { StepKey } from "./steps.ts";

// 規格四份：網址片段對步驟。
const SPEC_DOC_STEPS = {
  requirements: "spec-requirements",
  ui: "spec-ui",
  design: "spec-design",
  tasks: "spec-tasks",
} as const;

// 網址 #/task/<編號>/<seg>[/<doc>] 的後面兩段轉步驟。認不得回 "unknown"。
// 舊網址 spec 與 intake 照舊。doc 只有 spec 認。
export function stepOfSegments(seg: string, doc?: string): StepKey | "unknown" {
  if (doc !== undefined) {
    if (seg !== "spec") return "unknown";
    return Object.hasOwn(SPEC_DOC_STEPS, doc) ? SPEC_DOC_STEPS[doc as keyof typeof SPEC_DOC_STEPS] : "unknown";
  }
  if (seg === "body") return "body";
  if (seg === "subtasks") return "subtasks";
  return keyOfSegment(seg) ?? "unknown";
}

// 步驟轉網址。不帶步驟就開現在的站。
export function stepHref(number: number, step?: StepKey): string {
  if (step === undefined) return `#/task/${number}`;
  if (step === "body") return `#/task/${number}/body`;
  if (step.startsWith("spec-")) return `#/task/${number}/spec/${step.slice(5)}`;
  return `#/task/${number}/${step}`;
}

// 一輪的執行紀錄網址。不帶 n 是最新一輪，清單讀到之後網址會換成 run/<n>。
export function runHref(number: number, n?: number): string {
  return n === undefined ? `#/task/${number}/run` : `#/task/${number}/run/${n}`;
}

// 網址 #/task/<編號>/run[/<k>] 的 run 段。不帶 k 是 "latest"；k 要是正整數；其他回 "unknown"。
// 不是 run 段回 null。
export function runOfSegments(seg: string, k?: string): number | "latest" | "unknown" | null {
  if (seg !== "run") return null;
  if (k === undefined) return "latest";
  return /^[1-9]\d{0,8}$/.test(k) ? Number(k) : "unknown";
}

// 歷史頁網址。
export function historyHref(number: number): string {
  return `#/task/${number}/history`;
}

// 手機歷史頁網址。
export function mobileHistoryHref(number: number): string {
  return `#/m/task/${number}/history`;
}

// 網址 #/task/<編號>/history 的 history 段。後面多帶一段就認不得（回 false，照認不得的站處理）。
export function historyOfSegments(seg: string, k?: string): boolean {
  return seg === "history" && k === undefined;
}

// 還沒接上新畫面之前，TaskPage 只認站：規格四份開規格站，內文開現在的站（null）。
export function pageStation(s: StepKey | "unknown" | null): StationKey | "unknown" | null {
  return s === "unknown" || s === null ? s : stationOfStep(s);
}

// 步驟屬於哪一站。內文不屬於任何站。
export function stationOfStep(step: StepKey): StationKey | null {
  if (step === "body") return null;
  if (step.startsWith("spec-")) return "spec";
  return (STATION_KEYS as readonly string[]).includes(step) ? (step as StationKey) : null;
}
