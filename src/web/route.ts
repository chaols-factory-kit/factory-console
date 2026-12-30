import { parsePosition, RUN_KEY_RE, type RunAt } from "../shared/run-position.ts";
import { historyOfSegments, runOfSegments, stepOfSegments } from "./task/stepHref.ts";
import type { StepKey } from "./task/steps.ts";

// task 的 number 是 null：編號不是正整數。raw 是網址裡原本的字，畫面寫「找不到 #<raw>」。
// task 的 station：null 沒帶站名，"unknown" 帶了但認不得。
export type Route =
  | { page: "home" }
  | { page: "update-log" }
  | { page: "update-log-item"; number: number | null; raw: string }
  | { page: "spec"; name: string }
  // run：網址有 run 段才有。"latest" 是 run 沒帶 k；沒有 run 段就沒有這個欄位（舊網址的解析結果不變）。
  // at：帶位置的網址（…/at/<key>/<位置>）才有。
  | { page: "task"; number: number | null; raw: string; station: StepKey | "unknown" | null; run?: number | "latest"; history?: true; at?: RunAt }
  | { page: "done" }
  | { page: "usage" }
  // 外迴圈紀錄。
  | { page: "factory-log" }
  | { page: "m-factory-log" }
  // 工廠外迴圈。
  | { page: "outer-loop" }
  | { page: "m-outer-loop" }
  // 與腳手架差異。
  | { page: "scaffold-diff" }
  | { page: "m-scaffold-diff" }
  | { page: "learn"; lesson: string | null }
  | { page: "m-learn"; lesson: string | null }
  | { page: "m-home" }
  | { page: "m-line" }
  | { page: "m-done" }
  | { page: "m-specs" }
  | { page: "m-spec-view"; name: string }
  | { page: "m-more" }
  | { page: "m-new-task" }
  | { page: "m-dispatch" }
  // 手機的「每一頁被打開幾次」。
  | { page: "m-page-opens" }
  | { page: "m-spec"; name: string }
  | { page: "m-answer"; number: number | null; raw: string }
  | { page: "m-review"; number: number | null; raw: string }
  | { page: "m-verify"; number: number | null; raw: string }
  // 手機的不處理決定頁（#/m/wont-do/<編號>）。
  | { page: "m-wont-do"; number: number | null; raw: string }
  // history：手機的歷史頁（#/m/task/<編號>/history）才有。
  | { page: "m-task"; number: number | null; raw: string; history?: true; at?: RunAt };

function decoded(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

function taskNumber(raw: string): number | null {
  return /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
}

// at 後面的兩段。寫法或段數不對回 null。
function runAtOf(rest: string): RunAt | null {
  const [key, seg, ...more] = rest.replace(/\/$/, "").split("/");
  if (key === undefined || seg === undefined || more.length > 0 || !RUN_KEY_RE.test(key)) return null;
  const pos = parsePosition(seg);
  return pos === null ? null : { key, pos };
}

// 手機與電腦版的帶位置網址在另一種寬度停在同一個位置：換路由，網址不改寫。不帶位置的原封不動。
export function routeForViewport(route: Route, mobile: boolean): Route {
  if (route.page === "task" && route.at !== undefined && mobile) return { page: "m-task", number: route.number, raw: route.raw, at: route.at };
  if (route.page === "m-task" && route.at !== undefined && !mobile) return { page: "task", number: route.number, raw: route.raw, station: null, at: route.at };
  return route;
}

// 前情知識頁。課名壞的百分比編碼回 null，頁面照開。
function learnLesson(part: string | undefined): string | null {
  return part === undefined ? null : decoded(part);
}

// 手機的路由。壞的百分比編碼回手機首頁；壞的編號帶 null 與原字，同 task。
function parseMobile(hash: string): Route | null {
  if (/^#\/m\/?$/.test(hash)) return { page: "m-home" };
  const l = /^#\/m\/learn(?:\/([^/]+))?\/?$/.exec(hash);
  if (l) return { page: "m-learn", lesson: learnLesson(l[1]) };
  if (/^#\/m\/line\/?$/.test(hash)) return { page: "m-line" };
  if (/^#\/m\/done\/?$/.test(hash)) return { page: "m-done" };
  if (/^#\/m\/more\/?$/.test(hash)) return { page: "m-more" };
  if (/^#\/m\/outer-loop-log\/?$/.test(hash)) return { page: "m-factory-log" };
  if (/^#\/m\/outer-loop\/?$/.test(hash)) return { page: "m-outer-loop" };
  if (/^#\/m\/scaffold-diff\/?$/.test(hash)) return { page: "m-scaffold-diff" };
  if (/^#\/m\/new-task\/?$/.test(hash)) return { page: "m-new-task" };
  if (/^#\/m\/dispatch\/?$/.test(hash)) return { page: "m-dispatch" };
  if (/^#\/m\/page-opens\/?$/.test(hash)) return { page: "m-page-opens" };
  if (/^#\/m\/specs\/?$/.test(hash)) return { page: "m-specs" };
  // 整段比對：spec（決定頁）與 specs（唯讀內頁）只差一個 s，不能互相誤判。
  const v = /^#\/m\/specs\/([^/]+)\/?$/.exec(hash);
  if (v) {
    const name = decoded(v[1] as string);
    return name === null ? { page: "m-home" } : { page: "m-spec-view", name };
  }
  const s = /^#\/m\/spec\/([^/]+)\/?$/.exec(hash);
  if (s) {
    const name = decoded(s[1] as string);
    return name === null ? { page: "m-home" } : { page: "m-spec", name };
  }
  const a = /^#\/m\/answer\/([^/]*)\/?$/.exec(hash);
  if (a) {
    const raw = decoded(a[1] as string) ?? (a[1] as string);
    return { page: "m-answer", number: /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null, raw };
  }
  const g = /^#\/m\/(review|verify)\/([^/]*)\/?$/.exec(hash);
  if (g) {
    const raw = decoded(g[2] as string) ?? (g[2] as string);
    return { page: g[1] === "review" ? "m-review" : "m-verify", number: taskNumber(raw), raw };
  }
  const w = /^#\/m\/wont-do\/([^/]*)\/?$/.exec(hash);
  if (w) {
    const raw = decoded(w[1] as string) ?? (w[1] as string);
    return { page: "m-wont-do", number: taskNumber(raw), raw };
  }
  // 帶位置的網址。認不得的 at 段不在這裡接，落到最後的手機首頁。
  const ma = /^#\/m\/task\/([^/]*)\/at\/(.*)$/.exec(hash);
  if (ma) {
    const at = runAtOf(ma[2] as string);
    const raw = decoded(ma[1] as string) ?? (ma[1] as string);
    if (at !== null) return { page: "m-task", number: taskNumber(raw), raw, at };
  }
  // 整段比對：task（任務頁）與 tasks 只差一個 s，不能互相誤判。
  // history 段後面多帶一段就認不得，落到手機首頁。
  const mt = /^#\/m\/task\/([^/]*)(\/history)?\/?$/.exec(hash);
  if (mt) {
    const raw = decoded(mt[1] as string) ?? (mt[1] as string);
    return { page: "m-task", number: taskNumber(raw), raw, ...(mt[2] === undefined ? {} : { history: true as const }) };
  }
  if (/^#\/m\//.test(hash)) return { page: "m-home" };
  return null;
}

// 路由放在 hash 裡。伺服器只有一個頁面，不需要新增伺服器路由。
export function parseRoute(rawHash: string): Route {
  // 任務頁網址可以帶 ?focus=…（失敗連結用）。路由只看前半。
  const hash = /^#\/(?:m\/)?task\//.test(rawHash) ? (rawHash.split("?")[0] as string) : rawHash;
  const mobile = parseMobile(hash);
  if (mobile) return mobile;
  if (/^#\/done\/?$/.test(hash)) return { page: "done" };
  if (/^#\/usage\/?$/.test(hash)) return { page: "usage" };
  if (/^#\/outer-loop-log\/?$/.test(hash)) return { page: "factory-log" };
  if (/^#\/outer-loop\/?$/.test(hash)) return { page: "outer-loop" };
  if (/^#\/scaffold-diff\/?$/.test(hash)) return { page: "scaffold-diff" };
  const learn = /^#\/learn(?:\/([^/]+))?\/?$/.exec(hash);
  if (learn) return { page: "learn", lesson: learnLesson(learn[1]) };
  // 帶位置的網址：#/task/<編號>/at/<key>/<位置>。認不得的 at 段跟認不得的站同一條路。
  const a = /^#\/task\/([^/]*)\/at(?:\/(.*))?$/.exec(hash);
  if (a) {
    const raw = decoded(a[1] as string) ?? (a[1] as string);
    const number = taskNumber(raw);
    const at = runAtOf(a[2] ?? "");
    return at === null ? { page: "task", number, raw, station: "unknown" } : { page: "task", number, raw, station: null, at };
  }
  // #/task/<編號>[/<站>]。沒帶站名是 null；帶了認不得是 "unknown"。舊的決定頁網址不解析，落到首頁。
  // 規格四份多一段：#/task/<編號>/spec/<份>。
  const t = /^#\/task\/([^/]*)(?:\/([^/]+)(?:\/([^/]+))?)?\/?$/.exec(hash);
  // run 段：#/task/<編號>/run[/<k>]。k 不是正整數當成認不得，跟認不得的站同一條路。
  const run = t && t[2] !== undefined ? runOfSegments(t[2], t[3]) : null;
  if (t && run !== null) {
    const raw = decoded(t[1] as string) ?? (t[1] as string);
    const number = taskNumber(raw);
    return run === "unknown"
      ? { page: "task", number, raw, station: "unknown" }
      : { page: "task", number, raw, station: null, run };
  }
  if (t && t[2] !== undefined && historyOfSegments(t[2], t[3])) {
    const raw = decoded(t[1] as string) ?? (t[1] as string);
    return { page: "task", number: taskNumber(raw), raw, station: null, history: true };
  }
  const station = t && t[2] !== undefined ? stepOfSegments(t[2], t[3]) : null;
  // 第三段只有規格四份認；多一段而認不得，照舊落到首頁。
  if (t && !(t[3] !== undefined && station === "unknown")) {
    const raw = decoded(t[1] as string) ?? (t[1] as string);
    return { page: "task", number: taskNumber(raw), raw, station };
  }
  // 更新日誌。篩選與搜尋放在 ? 後面的查詢參數，路由只看前半。#/specs 是舊網址，導向更新日誌。
  const path = hash.split("?")[0] as string;
  if (/^#\/(?:update-log|specs)\/?$/.test(path)) return { page: "update-log" };
  const u = /^#\/update-log\/([^/]*)\/?$/.exec(path);
  if (u) {
    const raw = decoded(u[1] as string) ?? (u[1] as string);
    return { page: "update-log-item", number: taskNumber(raw), raw };
  }
  const m = /^#\/specs(?:\/([^/]+))?\/?$/.exec(hash);
  if (!m || m[1] === undefined) return { page: "home" };
  try {
    return { page: "spec", name: decodeURIComponent(m[1]) };
  } catch {
    return { page: "home" };
  }
}
