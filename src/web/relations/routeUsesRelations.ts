import type { Route } from "../route.ts";
import type { RelationsNotice } from "./RelationsNoticeContext.ts";
import type { RelationsState } from "./useRelations.ts";

// 這一頁用不用關係：首頁（桌機的產線與待決定）、任務頁、已完成頁，
// 手機的待決定、產線、任務、答覆、已完成、規格頁。
export function routeUsesRelations(route: Route): boolean {
  switch (route.page) {
    case "home":
    case "task":
    case "done":
    case "m-home":
    case "m-line":
    case "m-task":
    case "m-answer":
    case "m-wont-do":
    case "m-done":
    case "m-spec":
      return true;
    default:
      return false;
  }
}

// 外框提示列要畫哪一種。額度暫停時 failed 照舊成立。
export function computeRelationsNotice(route: Route, relations: RelationsState, hookFailed: boolean): RelationsNotice {
  if (!routeUsesRelations(route)) return null;
  if (relations.phase === "loaded" && relations.status === "no-credential") return null;
  if (relations.phase === "loading") return "loading";
  if (relations.phase === "failed" || (relations.phase === "loaded" && relations.refreshFailed === true) || hookFailed) return "failed";
  return null;
}
