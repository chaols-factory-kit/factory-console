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
      <MainNav current={navModel(r).current} />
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
  it("主導覽恰好五個連結，依序：產線、已完成、更新日誌、外迴圈、用量，文字固定，沒有待決定", () => {
    for (const r of routes) {
      const m = mainNav(r);
      expect(count(m, /<a /g)).toBe(5);
      expect([...m.matchAll(/<span class="nav-label">([^<]*)<\/span>/g)].map((x) => x[1])).toEqual(["產線", "已完成", "更新日誌", "外迴圈", "用量"]);
      // outer-loop-entry 1.1：導覽的「外迴圈」先進紀錄頁。
      expect(m).toMatch(/<a [^>]*href="#\/outer-loop-log"[^>]*><span class="nav-label">外迴圈<\/span><\/a>/);
      expect(m).not.toContain("<svg");
      expect(m).not.toContain("待決定");
      expect(m).not.toContain("nav-count");
      expect(m).toMatch(/<a [^>]*href="#\/usage"[^>]*><span class="nav-label">用量<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/"[^>]*><span class="nav-label">產線<\/span><\/a>/);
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

  it("外迴圈、外迴圈紀錄、與腳手架差異三頁只亮外迴圈", () => {
    for (const page of ["outer-loop", "factory-log", "scaffold-diff"] as const) {
      const m = mainNav({ page });
      expect(count(m, /aria-current="page"/g), page).toBe(1);
      expect(m, page).toMatch(/aria-current="page"[^>]*><span class="nav-label">外迴圈/);
    }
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
        <MainNav current={navModel(r, tasks).current} />
      </MantineProvider>,
    );

  it("任務頁一律亮「產線」：在等的、沒在等的、關掉的、找不到的都一樣", () => {
    const tasks = [waiting(5, "2026-12-01T00:00:00Z"), { ...waiting(6, "2026-12-01T00:00:00Z"), place: null, state: "closed" } as unknown as Task];
    for (const n of [5, 6, 99]) {
      const m = withTasks({ page: "task", number: n, raw: String(n), station: null }, tasks);
      expect(count(m, /aria-current="page"/g)).toBe(1);
      expect(m).toMatch(/aria-current="page"[^>]*><span class="nav-label">產線/);
    }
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
