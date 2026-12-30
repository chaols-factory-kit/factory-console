// 開頁紀錄的前端：網址對到哪一種頁、怎麼送。見 specs/page-opens/design.md 6.1。
import type { Device, PageKind } from "../../shared/page-opens.ts";
import type { Route } from "../route.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// id 是「哪一頁」的識別：同一個 id 不重記。只留在瀏覽器記憶體，不送出去。
export interface OpenedPage {
  kind: PageKind;
  id: string;
}

type Of<P extends Route["page"]> = Extract<Route, { page: P }>;
type Rule<P extends Route["page"]> = (route: Of<P>, isMobile: boolean) => OpenedPage | null;

const page = (kind: PageKind): OpenedPage => ({ kind, id: kind });
const one = (kind: PageKind, which: string): OpenedPage => ({ kind, id: `${kind}:${which}` });

// 照畫面實際畫的那一頁對：手機外殼畫不了的路由是待決定，電腦外殼遇到 m- 路由是產線。
const WAITING = page("waiting");
const LINE = page("line");
const phone = (mobile: OpenedPage, isMobile: boolean): OpenedPage => (isMobile ? mobile : LINE);
const desktop = (other: OpenedPage, isMobile: boolean): OpenedPage => (isMobile ? WAITING : other);
const decide = (r: { page: string }, which: string, isMobile: boolean): OpenedPage => phone(one("decide", `${r.page}:${which}`), isMobile);

// 一種路由一條。多一種路由而沒歸類，tsc 就紅。
const RULES: { [P in Route["page"]]: Rule<P> } = {
  task: (r, m) => desktop(one("task", r.raw), m),
  "m-task": (r, m) => phone(one("task", r.raw), m),
  home: (_r, m) => desktop(LINE, m),
  "m-home": (_r, m) => phone(WAITING, m),
  "m-line": () => LINE,
  "m-answer": (r, m) => decide(r, r.raw, m),
  "m-review": (r, m) => decide(r, r.raw, m),
  "m-verify": (r, m) => decide(r, r.raw, m),
  "m-wont-do": (r, m) => decide(r, r.raw, m),
  "m-spec": (r, m) => decide(r, r.name, m),
  done: (_r, m) => desktop(page("done"), m),
  "m-done": (_r, m) => phone(page("done"), m),
  "update-log": (_r, m) => desktop(page("update-log"), m),
  "m-specs": (_r, m) => phone(page("update-log"), m),
  "update-log-item": (r, m) => desktop(one("update-log-item", r.raw), m),
  "m-spec-view": (r, m) => phone(one("spec", r.name), m),
  usage: (_r, m) => desktop(page("usage"), m),
  learn: (_r, m) => desktop(page("learn"), m),
  "m-learn": (_r, m) => phone(page("learn"), m),
  "factory-log": (_r, m) => desktop(page("factory-log"), m),
  "m-factory-log": (_r, m) => phone(page("factory-log"), m),
  "outer-loop": (_r, m) => desktop(page("outer-loop"), m),
  "m-outer-loop": (_r, m) => phone(page("outer-loop"), m),
  "scaffold-diff": (_r, m) => desktop(page("scaffold-diff"), m),
  "m-scaffold-diff": (_r, m) => phone(page("scaffold-diff"), m),
  "m-more": (_r, m) => phone(page("more"), m),
  "m-new-task": (_r, m) => phone(page("new-task"), m),
  "m-dispatch": (_r, m) => phone(page("dispatch"), m),
  "m-page-opens": (_r, m) => phone(page("page-opens"), m),
  // 舊規格網址：電腦版馬上換到別頁，不記。
  spec: (_r, m) => (m ? WAITING : null),
};

// 回 null 是不記。
export function pageOfRoute(route: Route, isMobile: boolean): OpenedPage | null {
  return (RULES[route.page] as Rule<Route["page"]>)(route, isMobile);
}

// 記一次。記不成就算了，不重試、不顯示任何東西。展示版不送。
export function sendPageOpen(device: Device, kind: PageKind): void {
  if (SHOWCASE) return;
  try {
    void fetch("/api/page-open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device, page: kind }),
      // 換頁或關掉分頁時也讓它送完。
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 同上。
  }
}
