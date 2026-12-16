// 廠主回答待裁決之後，任務回到哪一站。伺服器與前端共用這一份。
export function decisionTarget(previousState: string | null): string {
  if (previousState === "fac-ready") return "fac-ready";
  if (previousState === "fac-needs-spec") return "fac-needs-spec";
  return "fac-triage";
}
