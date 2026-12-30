import type { LoadKey } from "../../shared/model.ts";
import type { Route } from "../route.ts";

// 更新日誌自己讀 /api/update-log 時，讀取畫面列的那幾項：它背後讀的三份來源（任務、PR、規格檔案）。
export const UPDATE_LOG_LOAD_KEYS: LoadKey[] = ["tasks", "pulls", "specs"];

// 任務頁自己讀 /api/tasks/:number/load 時，讀取畫面列的那五項。
export const TASK_LOAD_KEYS: LoadKey[] = ["tasks", "pulls", "specs", "timeline", "relations"];

// 這一頁要哪幾類讀完才能畫。純函式，不讀任何狀態。見 specs/console-loading-lazy/design.md 6.2。
export function neededKeys(route: Route): LoadKey[] {
  switch (route.page) {
    case "home":
    case "m-home":
    case "m-spec":
    case "m-answer":
    case "m-review":
    case "m-verify":
    case "m-wont-do":
    case "m-task":
    case "learn":
    case "usage":
    case "m-learn":
    case "m-line":
    case "m-done":
    case "m-specs":
    case "m-spec-view":
    case "m-more":
    case "m-new-task":
    case "m-dispatch":
    case "m-page-opens":
    case "factory-log":
    case "m-factory-log":
    case "outer-loop":
    case "m-outer-loop":
    case "scaffold-diff":
    case "m-scaffold-diff":
      return [];
    case "update-log":
    case "update-log-item":
    case "spec":
      return ["specs"];
    case "done":
      return ["relations"];
    case "task":
      return ["specs", "traces", "relations"];
  }
}
