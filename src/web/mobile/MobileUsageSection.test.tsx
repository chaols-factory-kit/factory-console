// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { QuotaLine, UsageResponse } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { UsageState } from "../usage/useUsage.ts";
import { MobileUsageSection } from "./MobileUsageSection.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const q = (used: number, limit = 5000, extra: Partial<Extract<QuotaLine, { state: "ok" }>> = {}): QuotaLine => ({
  state: "ok",
  remaining: limit - used,
  limit,
  reset_at: "2026-12-11T11:40:00Z",
  ...extra,
});

const base = (over: Partial<UsageResponse> = {}): UsageResponse => ({
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [], limit: 4 },
  quota: { rest: q(400), graphql: q(100) },
  claude: { ok: true, today: { cost: 145.4, tokens: 374_000_000 }, avg7: null },
  machine: { ok: true, cpu: { now: 37, avg: 37, minutes: 5 }, memory: { percent: 25, used_gb: 4, total_gb: 16 } },
  ...over,
});

async function show(state: UsageState): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileUsageSection state={state} />
      </Providers>,
    );
  });
  return host;
}

const ok = (u: UsageResponse): UsageState => ({ usage: u, stale: false });
const row = (h: HTMLElement, key: string): HTMLElement => h.querySelector<HTMLElement>(`[data-usage="${key}"]`)!;
const bar = (r: HTMLElement): Element | null => r.querySelector('[role="progressbar"]');

describe("MobileUsageSection", () => {
  it("六行依序；前五行有條，Claude 沒有；沒有按鈕與更新時間", async () => {
    const h = await show(ok(base()));
    const keys = [...h.querySelectorAll("[data-usage]")].map((e) => e.getAttribute("data-usage"));
    expect(keys).toEqual(["status", "workers", "rest", "graphql", "cpu", "memory", "claude"]);
    for (const k of ["workers", "rest", "graphql", "cpu", "memory"]) expect(bar(row(h, k)), k).not.toBeNull();
    expect(bar(row(h, "claude"))).toBeNull();
    expect(row(h, "claude").textContent).toContain("$145 · 374M tokens");
    expect(row(h, "claude").textContent).toContain("依 API 定價換算，非帳單");
    expect(row(h, "claude").textContent).toContain("token 含重讀");
    expect(h.querySelectorAll("button")).toHaveLength(0);
    expect(h.textContent).not.toContain("更新");
  });

  it("REST、GraphQL 小字寫重置時間", async () => {
    const h = await show(ok(base()));
    expect(row(h, "rest").textContent).toMatch(/重置 \d\d:\d\d/);
    expect(row(h, "graphql").textContent).toMatch(/重置 \d\d:\d\d/);
    expect(row(h, "graphql").textContent).not.toContain("資料截至");
  });

  it("用超過 4500 黃、用完紅", async () => {
    const h = await show(ok(base({ quota: { rest: q(4501), graphql: q(5000) } })));
    expect(row(h, "rest").getAttribute("data-tone")).toBe("warn");
    expect(row(h, "graphql").getAttribute("data-tone")).toBe("full");
  });

  it("GraphQL 過舊：警告色、寫過舊與資料截至", async () => {
    const h = await show(ok(base({ quota: { rest: q(0), graphql: q(3000, 5000, { as_of: "2026-12-11T11:12:00Z", stale: true }) } })));
    const g = row(h, "graphql");
    expect(g.getAttribute("data-tone")).toBe("stale");
    expect(g.textContent).toContain("過舊");
    expect(g.textContent).toMatch(/資料截至 \d\d:\d\d/);
  });

  it("單行讀取失敗，其他照常", async () => {
    const h = await show(ok(base({ quota: { rest: q(400), graphql: { state: "failed" } } })));
    const g = row(h, "graphql");
    expect(g.textContent).toContain("讀取失敗");
    expect(bar(g)).toBeNull();
    expect(row(h, "rest").textContent).toContain("0.4K / 5K");
  });

  it("整份失敗：標題旁讀取失敗，數字保留", async () => {
    const h = await show({ usage: base(), stale: true });
    expect(row(h, "status").textContent).toBe("讀取失敗");
    expect(row(h, "rest").textContent).toContain("0.4K / 5K");
  });

  it("從沒讀到：讀取中／讀取失敗，沒有列、沒有條", async () => {
    const a = await show({ usage: null, stale: false });
    expect(row(a, "status").textContent).toBe("");
    expect(row(a, "status").getAttribute("role")).toBe("status");
    expect(a.textContent).not.toContain("讀取中");
    expect(row(a, "status").querySelector(".skel")).not.toBeNull();
    expect(a.querySelectorAll('[role="progressbar"]')).toHaveLength(0);
    expect([...a.querySelectorAll(".m-usage-name")].map((e) => e.textContent)).toEqual(["工人", "REST", "GraphQL", "CPU", "記憶體", "Claude 今日"]);
    for (const k of ["workers", "rest", "graphql", "cpu", "memory"]) expect(row(a, k).querySelectorAll(".skel").length, k).toBe(2);
    expect(row(a, "claude").querySelectorAll(".skel").length).toBe(1);
    const b = await show({ usage: null, stale: true });
    expect(b.querySelector('[data-usage="status"]')!.textContent).toBe("讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
    expect(b.querySelectorAll('[role="progressbar"]')).toHaveLength(0);
  });

  it("parallel 不是正整數：工人行沒有條", async () => {
    for (const limit of [null, 0, -1, 1.5]) {
      const h = await show(ok(base({ workers: { ok: true, runs: [], limit } })));
      expect(bar(row(h, "workers")), String(limit)).toBeNull();
    }
  });

  it("樣式：每行至少 44px，數字等寬", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
    expect(css).toMatch(/\.m-usage-row\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-usage-row\s*\{[^}]*tabular-nums/);
  });
});
