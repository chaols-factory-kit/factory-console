import type { Task } from "../../shared/model.ts";
import type { Route } from "../route.ts";

export type NavKey = "home" | "decide" | "done" | "specs" | "learn" | "usage";
// href 是 null 的是最後一段，畫純文字。
export interface Crumb {
  label: string;
  href: string | null;
}
export interface NavView {
  current: NavKey | null;
  crumbs: Crumb[];
}

const HOME: Crumb = { label: "產線", href: "#/" };
const UPDATE_LOG: Crumb = { label: "更新日誌", href: "#/update-log" };

// 任務頁與決定頁的麵包屑：產線 / 框 / #編號。任務已關掉、找不到、沒有 place，就省略框那一段。
function taskCrumbs(route: Extract<Route, { page: "task" | "decide" }>, tasks: Task[]): Crumb[] {
  const label = `#${route.number ?? route.raw}`;
  const task = route.number === null ? undefined : tasks.find((t) => t.number === route.number);
  const box = task?.state === "open" ? task.place?.box : undefined;
  const last: Crumb =
    route.page === "decide" && task !== undefined && box !== undefined
      ? { label: `${label} · 看任務詳細`, href: `#/task/${route.number}` }
      : { label, href: null };
  return box === undefined ? [HOME, last] : [HOME, { label: box, href: "#/" }, last];
}

// 名稱與編號原字照 Route 給的，不編碼、不截斷。換行靠樣式。
export function navModel(route: Route, tasks: Task[] = []): NavView {
  switch (route.page) {
    case "home":
    case "m-home":
    case "m-spec":
    case "m-answer":
      return { current: "home", crumbs: [] };
    case "m-line":
      return { current: "home", crumbs: [] };
    case "m-done":
      return { current: "done", crumbs: [] };
    case "m-specs":
    case "m-spec-view":
      return { current: "specs", crumbs: [] };
    case "m-more":
      return { current: null, crumbs: [] };
    case "update-log":
      return { current: "specs", crumbs: [] };
    case "update-log-item":
      return { current: "specs", crumbs: [HOME, UPDATE_LOG, { label: `#${route.number ?? route.raw}`, href: null }] };
    case "spec":
      return { current: "specs", crumbs: [HOME, UPDATE_LOG, { label: route.name, href: null }] };
    case "done":
      return { current: "done", crumbs: [] };
    case "learn":
    case "m-learn":
      return { current: "learn", crumbs: [] };
    case "usage":
      return { current: "usage", crumbs: [] };
    case "decide":
      return { current: "decide", crumbs: taskCrumbs(route, tasks) };
    case "task":
      return { current: null, crumbs: taskCrumbs(route, tasks) };
  }
}
