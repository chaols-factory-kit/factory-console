import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { Route } from "../route.ts";
import { Breadcrumb, MainNav } from "./NavBar.tsx";
import { navModel } from "./navModel.ts";

const routes: Route[] = [
  { page: "home" },
  { page: "done" },
  { page: "update-log" },
  { page: "update-log-item", number: 7, raw: "7" },
  { page: "spec", name: "alpha" },
  { page: "task", number: 7, raw: "7", station: null },
  { page: "task", number: 7, raw: "7", station: "spec" },
  { page: "task", number: null, raw: "abc", station: null },
];

const mainNav = (r: Route): string =>
  renderToStaticMarkup(
    <MantineProvider>
      <MainNav current={navModel(r).current} tasks={[]} />
    </MantineProvider>,
  );
const crumbs = (r: Route): string =>
  renderToStaticMarkup(
    <MantineProvider>
      <Breadcrumb crumbs={navModel(r).crumbs} />
    </MantineProvider>,
  );
const count = (s: string, re: RegExp): number => s.match(re)?.length ?? 0;

describe("MainNav", () => {
  it("主導覽恰好六個連結：產線、待決定、已完成、更新日誌、前情知識、用量，文字固定", () => {
    for (const r of routes) {
      const m = mainNav(r);
      expect(count(m, /<a /g)).toBe(6);
      expect(m).toMatch(/<a [^>]*href="#\/usage"[^>]*><span class="nav-label">用量<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/learn"[^>]*><span class="nav-label">前情知識<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/"[^>]*><span class="nav-label">產線<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/"[^>]*><span class="nav-label">待決定<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/done"[^>]*><span class="nav-label">已完成<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/update-log"[^>]*><span class="nav-label">更新日誌<\/span><\/a>/);
    }
  });

  it("任一路由下最多一個 aria-current=page", () => {
    for (const r of routes) expect(count(mainNav(r), /aria-current="page"/g)).toBeLessThanOrEqual(1);
  });

  it("產線頁亮產線、規格內頁與更新日誌亮更新日誌、已完成頁亮已完成", () => {
    expect(mainNav({ page: "home" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">產線/);
    expect(mainNav({ page: "spec", name: "a" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">更新日誌/);
    expect(mainNav({ page: "update-log" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">更新日誌/);
    expect(mainNav({ page: "done" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">已完成/);
  });

  it("task 路由下，看的任務不在等：主導覽裡沒有 aria-current", () => {
    expect(mainNav({ page: "task", number: 7, raw: "7", station: null })).not.toContain("aria-current");
  });

  const waiting = (number: number, since: string): Task =>
    ({
      number,
      title: `任務 ${number}`,
      state: "open",
      status_labels: [],
      kind_labels: [],
      severity: { level: null, labels: [], conflict: false },
      place: { box: "規格關卡", state: "waiting", since },
    }) as unknown as Task;
  const withTasks = (r: Route, tasks: Task[]): string =>
    renderToStaticMarkup(
      <MantineProvider>
        <MainNav current={navModel(r, tasks).current} tasks={tasks} />
      </MantineProvider>,
    );

  it("「待決定」連到等最久那一筆的任務頁，不帶站名", () => {
    const m = withTasks({ page: "home" }, [waiting(8, "2026-12-02T00:00:00Z"), waiting(5, "2026-12-01T00:00:00Z")]);
    expect(m).toMatch(/<a [^>]*href="#\/task\/5"[^>]*><span class="nav-label">待決定/);
  });

  it("沒有任務在等：「待決定」連 #/", () => {
    expect(withTasks({ page: "home" }, [])).toMatch(/<a [^>]*href="#\/"[^>]*><span class="nav-label">待決定/);
  });

  it("正在看的任務在等時，「待決定」亮起；不在等就不亮", () => {
    const tasks = [waiting(5, "2026-12-01T00:00:00Z"), { ...waiting(6, "2026-12-01T00:00:00Z"), place: null, state: "closed" } as unknown as Task];
    expect(withTasks({ page: "task", number: 5, raw: "5", station: null }, tasks)).toMatch(/aria-current="page"[^>]*><span class="nav-label">待決定/);
    expect(withTasks({ page: "task", number: 6, raw: "6", station: null }, tasks)).not.toContain("aria-current");
  });

  it("輸出裡沒有 button", () => {
    for (const r of routes) expect(mainNav(r)).not.toContain("<button");
  });
});

describe("Breadcrumb", () => {
  it("crumbs 為空時不畫麵包屑", () => {
    expect(crumbs({ page: "home" })).not.toContain("麵包屑");
    expect(crumbs({ page: "update-log" })).not.toContain("麵包屑");
  });

  it("麵包屑是有序清單，除最後一段都是連結", () => {
    const m = /<nav aria-label="麵包屑"[^>]*>.*?<\/nav>/s.exec(crumbs({ page: "spec", name: "alpha" }))?.[0] ?? "";
    expect(m).toContain("<ol");
    expect(count(m, /<li/g)).toBe(3);
    expect(count(m, /<a /g)).toBe(2);
    expect(m).not.toMatch(/<a [^>]*>alpha<\/a>/);
    expect(m).toContain("alpha");
  });

  it("styles.css 的導覽與麵包屑規則含 flex-wrap: wrap 與 overflow-wrap", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    for (const sel of [".main-nav", ".breadcrumb"]) {
      const block = new RegExp(`${sel.replace(".", "\\.")}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";
      expect(block, sel).toContain("flex-wrap: wrap");
    }
    expect(/\.breadcrumb[^{]*\{[^}]*overflow-wrap[^}]*\}/.test(css)).toBe(true);
    expect(/\.main-nav[^{]*\{[^}]*overflow-wrap[^}]*\}/.test(css)).toBe(true);
  });

  it("標示元素：絕對定位、約 200ms 的 transition、reduced-motion 底下 transition 為 none、量到後現在那一格底色透明", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    expect(css).toMatch(/--nav-slide-ms:\s*200ms/);
    const slide = /\.nav-slide\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(slide).toContain("position: absolute");
    expect(slide).toContain("var(--nav-slide-ms)");
    expect(slide).toContain("var(--nav-cur-bg)");
    expect(css).toMatch(/\.nav-slide\[data-instant\]\s*\{\s*transition:\s*opacity var\(--nav-slide-ms\) ease;/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.nav-slide,\s*\.nav-slide\[data-instant\]\s*\{\s*transition:\s*none;/);
    expect(css).toMatch(/\.main-nav\[data-slide="on"\] \.main-nav-item\.current:hover\s*\{\s*background:\s*transparent;/);
  });

  it("沒量到（靜態輸出）時沒有標示元素與 data-slide，現在那一格保留 current class", () => {
    const m = mainNav({ page: "home" });
    expect(m).not.toContain("nav-slide");
    expect(m).not.toContain("data-slide");
    expect(m).toMatch(/class="main-nav-item current"/);
  });
});
