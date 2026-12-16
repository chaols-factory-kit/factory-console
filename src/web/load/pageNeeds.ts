import type { LoadKey } from "../../shared/model.ts";
import type { Route } from "../route.ts";

// 這一頁要哪幾類讀完才能畫。純函式，不讀任何狀態。見 specs/console-loading-lazy/design.md 6.2。
export function neededKeys(route: Route): LoadKey[] {
  switch (route.page) {
    case "home":
    case "m-home":
    case "m-spec":
    case "m-answer":
    case "learn":
    case "usage":
    case "m-learn":
    case "m-line":
    case "m-done":
    case "m-specs":
    case "m-spec-view":
    case "m-more":
      return [];
    case "update-log":
    case "update-log-item":
    case "spec":
      return ["specs"];
    case "done":
      return ["relations"];
    case "task":
    case "decide":
      return ["specs", "traces", "relations"];
  }
}
