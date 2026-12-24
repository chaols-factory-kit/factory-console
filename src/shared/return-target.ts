// 退回去哪一個標籤。伺服器與前端共用這一份。
// 審查與驗證的退回回 fac-ready（工人重做）；其他回上一個狀態標籤，沒有就是 null。
const BACK_TO_READY = new Set(["fac-review-clean", "fac-review-flagged", "fac-evidence"]);

export function returnTarget(current: string, previous: string | null): string | null {
  if (BACK_TO_READY.has(current)) return "fac-ready";
  return previous;
}
