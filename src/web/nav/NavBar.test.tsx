import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Route } from "../route.ts";
import { Breadcrumb, MainNav } from "./NavBar.tsx";
import { navModel } from "./navModel.ts";

const routes: Route[] = [
  { page: "home" },
  { page: "done" },
  { page: "update-log" },
  { page: "update-log-item", number: 7, raw: "7" },
  { page: "spec", name: "alpha" },
  { page: "task", number: 7, raw: "7" },
  { page: "task", number: null, raw: "abc" },
  { page: "decide", number: 7, raw: "7" },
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
      expect(m).toMatch(/<a [^>]*href="#\/decide"[^>]*><span class="nav-label">待決定<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/done"[^>]*><span class="nav-label">已完成<\/span><\/a>/);
      expect(m).toMatch(/<a [^>]*href="#\/update-log"[^>]*><span class="nav-label">更新日誌<\/span><\/a>/);
    }
  });

  it("任一路由下最多一個 aria-current=page", () => {
    for (const r of routes) expect(count(mainNav(r), /aria-current="page"/g)).toBeLessThanOrEqual(1);
  });

  it("產線頁亮產線、規格內頁與更新日誌亮更新日誌、決定頁亮待決定、已完成頁亮已完成", () => {
    expect(mainNav({ page: "home" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">產線/);
    expect(mainNav({ page: "spec", name: "a" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">更新日誌/);
    expect(mainNav({ page: "update-log" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">更新日誌/);
    expect(mainNav({ page: "decide", number: 1, raw: "1" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">待決定/);
    expect(mainNav({ page: "done" })).toMatch(/aria-current="page"[^>]*><span class="nav-label">已完成/);
  });

  it("task 路由下主導覽裡沒有 aria-current", () => {
    expect(mainNav({ page: "task", number: 7, raw: "7" })).not.toContain("aria-current");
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
});
