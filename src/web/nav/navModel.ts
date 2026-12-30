import type { Route } from "../route.ts";

export type NavKey = "home" | "done" | "specs" | "learn" | "usage";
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
const OUTER_LOOP: Crumb = { label: "工廠外迴圈", href: "#/outer-loop" };

// 任務頁的麵包屑一律只有：產線 / #編號。
function taskCrumbs(route: Extract<Route, { page: "task" }>): Crumb[] {
  return [HOME, { label: `#${route.number ?? route.raw}`, href: null }];
}

// 名稱與編號原字照 Route 給的，不編碼、不截斷。換行靠樣式。
// 第二個參數不再用了（麵包屑不看任務在哪一框）。留著是為了不動呼叫端。
export function navModel(route: Route, _tasks: readonly unknown[] = []): NavView {
  switch (route.page) {
    case "home":
    case "m-home":
    case "m-spec":
    case "m-answer":
    case "m-review":
    case "m-verify":
    case "m-wont-do":
    case "m-task":
      return { current: "home", crumbs: [] };
    case "m-line":
      return { current: "home", crumbs: [] };
    case "m-done":
      return { current: "done", crumbs: [] };
    case "m-specs":
    case "m-spec-view":
      return { current: "specs", crumbs: [] };
    case "m-more":
    case "m-new-task":
    case "m-dispatch":
    case "m-page-opens":
      return { current: null, crumbs: [] };
    case "update-log":
      return { current: "specs", crumbs: [] };
    case "update-log-item":
      return { current: "specs", crumbs: [HOME, UPDATE_LOG, { label: `#${route.number ?? route.raw}`, href: null }] };
    case "spec":
      return { current: "specs", crumbs: [HOME, UPDATE_LOG, { label: route.name, href: null }] };
    case "factory-log":
      return { current: "specs", crumbs: [HOME, OUTER_LOOP, { label: "外迴圈紀錄", href: null }] };
    // 手機的麵包屑由頁面自己畫。
    case "m-factory-log":
      return { current: "specs", crumbs: [] };
    case "scaffold-diff":
      return { current: "specs", crumbs: [HOME, OUTER_LOOP, { label: "與腳手架差異", href: null }] };
    case "m-scaffold-diff":
      return { current: "specs", crumbs: [] };
    case "outer-loop":
      return { current: "home", crumbs: [HOME, { label: "工廠外迴圈", href: null }] };
    case "m-outer-loop":
      return { current: "home", crumbs: [] };
    case "done":
      return { current: "done", crumbs: [] };
    case "learn":
    case "m-learn":
      return { current: "learn", crumbs: [] };
    case "usage":
      return { current: "usage", crumbs: [] };
    case "task": {
      // 任務頁一律亮「產線」，不管從哪裡進來，也不管那一筆在不在等。
      return { current: "home", crumbs: taskCrumbs(route) };
    }
  }
}
