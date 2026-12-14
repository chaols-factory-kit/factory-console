// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Seg, Verdict, WeeklyQuestion, WeeklyResponse, WeeklyStep } from "../../../shared/model.ts";
import { fetchWeekly, weeklyUrl } from "./api.ts";
import { segClass, soClass, verdictColorClass } from "./format.ts";
import { useWeekly } from "./useWeekly.ts";
import { WeeklySection } from "./WeeklySection.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const roots: { root: Root; el: HTMLElement }[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) {
    act(() => r.root.unmount());
    r.el.remove();
  }
});

async function mount(node: unknown): Promise<{ el: HTMLElement; rerender: (n: unknown) => Promise<void> }> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  const wrap = (n: unknown) => createElement(MantineProvider, null, n as never);
  await act(async () => root.render(wrap(node)));
  return { el, rerender: (n) => act(async () => root.render(wrap(n))) };
}

const seg = (t: string, verdict?: Verdict, num?: true): Seg => ({ t, ...(verdict ? { verdict } : {}), ...(num ? { num } : {}) });

function step(key: string, over: Partial<WeeklyStep> = {}): WeeklyStep {
  return {
    key,
    seen: [seg("看到 "), seg("37%", "over", true)],
    standard: "5%",
    so: { verdict: "over", text: "超過" },
    trace: { kind: "tasks", label: "清單", rows: [{ task: 12, value: "1M" }] },
    ...over,
  };
}

function q(over: Partial<Extract<WeeklyQuestion, { ok: true }>> = {}): WeeklyQuestion {
  return {
    ok: true,
    conclusion: [seg("結論", "over")],
    verdict: "over",
    steps: [step("a"), step("b", { so: { verdict: "pass", text: "夠" } })],
    stopped_at: null,
    skipped_why: null,
    ...over,
  };
}

function resp(over: Partial<WeeklyResponse> = {}): WeeklyResponse {
  return {
    now: "2026-12-11T07:00:00Z",
    week: { from: "2026-12-04T07:00:00Z", to: "2026-12-11T07:00:00Z" },
    prev: { from: "2026-11-27T07:00:00Z", to: "2026-12-04T07:00:00Z" },
    upgrade: q(),
    better: q({ conclusion: [seg("變好", "better")], verdict: "better" }),
    focus: q({ conclusion: [seg("先看規格站", "watch")], verdict: "watch" }),
    ...over,
  };
}

async function mountSection(r: WeeklyResponse | null, repo = "o/r") {
  const fetcher = vi.fn(async () => r);
  const m = await mount(createElement(WeeklySection, { active: true, tick: 1, repo, fetcher }));
  return { ...m, fetcher };
}

describe("顏色對照", () => {
  it("只有 better 用藍", () => {
    const all: Verdict[] = ["pass", "over", "watch", "better", "worse", "unknown", "plain"];
    expect(all.filter((v) => verdictColorClass(v) === "wk-blue")).toEqual(["better"]);
  });
  it("pass 與 plain 是一般文字色", () => {
    expect(verdictColorClass("pass")).toBe("");
    expect(verdictColorClass("plain")).toBe("");
    expect(soClass("pass")).toBe("wk-j");
  });
  it("worse 與 over 同紅，unknown 灰，watch 黃", () => {
    expect(verdictColorClass("worse")).toBe("wk-red");
    expect(verdictColorClass("over")).toBe("wk-red");
    expect(verdictColorClass("unknown")).toBe("wk-gray");
    expect(verdictColorClass("watch")).toBe("wk-yellow");
  });
  it("沒有超過標準的數字沒有色 class，只有等寬", () => {
    expect(segClass({ num: true })).toBe("wk-num");
    expect(segClass({ num: true, verdict: "pass" })).toBe("wk-num");
  });
});

describe("api", () => {
  it("只放行 seed-weekly 的已知值", () => {
    expect(weeklyUrl("")).toBe("/api/usage/weekly");
    expect(weeklyUrl("?seed-weekly=thin,evil")).toBe("/api/usage/weekly?seed-weekly=thin");
    expect(weeklyUrl("?seed-weekly=evil")).toBe("/api/usage/weekly");
  });
  it("讀不到、讀不懂回 null", async () => {
    const bad = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    expect(await fetchWeekly({ fetch: bad, search: "" })).toBeNull();
    const down = (async () => {
      throw new Error("x");
    }) as unknown as typeof fetch;
    expect(await fetchWeekly({ fetch: down, search: "" })).toBeNull();
    const notOk = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await fetchWeekly({ fetch: notOk, search: "" })).toBeNull();
  });
  it("讀得到回原樣", async () => {
    const r = resp();
    const okf = (async () => new Response(JSON.stringify(r), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchWeekly({ fetch: okf, search: "" })).toEqual(r);
  });
});

describe("WeeklySection", () => {
  it("每一步兩行、有標題與 aria、只給建議", async () => {
    const { el } = await mountSection(resp());
    const sec = el.querySelector("section[aria-labelledby=wk-title]");
    expect(sec).not.toBeNull();
    expect(el.querySelector("#wk-title")?.textContent).toBe("每週結論");
    expect(el.textContent).toContain("只給建議，不改任何東西");
    const steps = el.querySelectorAll(".wk-step");
    expect(steps.length).toBe(6);
    for (const s of Array.from(steps)) {
      expect(s.querySelectorAll(".wk-l1").length).toBe(1);
      expect(s.querySelectorAll(".wk-l2").length).toBe(1);
    }
    expect(el.querySelectorAll("section.wk-q[aria-labelledby]").length).toBe(3);
  });

  it("stopped_at 之後不畫，並寫為什麼", async () => {
    const r = resp({
      upgrade: q({ steps: [step("a"), step("b"), step("c")], stopped_at: "a", skipped_why: "還差 1 天" }),
    });
    const { el } = await mountSection(r);
    const col = el.querySelector('[data-question="upgrade"]')!;
    expect(col.querySelectorAll(".wk-step").length).toBe(1);
    expect(col.textContent).toContain("還差 1 天");
  });

  it("一題 ok:false 只那一欄寫失敗", async () => {
    const { el } = await mountSection(resp({ upgrade: { ok: false } }));
    expect(el.querySelector('[data-question="upgrade"]')!.textContent).toContain("讀取失敗");
    expect(el.querySelector('[data-question="better"]')!.textContent).not.toContain("讀取失敗");
    expect(el.querySelector('[data-question="focus"]')!.textContent).not.toContain("讀取失敗");
  });

  it("整條讀不到且沒有上一次：三欄各寫失敗", async () => {
    const { el } = await mountSection(null);
    for (const k of ["upgrade", "better", "focus"]) {
      expect(el.querySelector(`[data-question="${k}"]`)!.textContent).toContain("讀取失敗");
    }
  });

  it("追查全部列出、沒有「另 N 筆」、框內捲動、任務連到 #/task/N", async () => {
    const rows = Array.from({ length: 150 }, (_, i) => ({ task: 1000 + i, value: "1M" }));
    const r = resp({ upgrade: q({ steps: [step("a", { trace: { kind: "tasks", label: "清單", rows } })] }) });
    const { el } = await mountSection(r);
    const btn = el.querySelector<HTMLButtonElement>('[data-question="upgrade"] .wk-lnk')!;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    await act(async () => btn.click());
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const panel = el.querySelector(".wk-trace")!;
    expect(panel.querySelectorAll(".wk-row").length).toBe(150);
    expect(panel.textContent).not.toMatch(/另\s*\d+\s*筆/);
    expect(panel.querySelector("a")!.getAttribute("href")).toBe("#/task/1000");
    expect(readFileSync(join(__dirname, "../../styles.css"), "utf8")).toMatch(/\.wk-trace\s*\{[^}]*overflow-y:\s*auto/);
  });

  it("commit 連到 GitHub 的 commit 頁；讀不到寫明", async () => {
    const trace = {
      kind: "changes" as const,
      label: "那週改了什麼",
      log: [{ date: "2026-12-08", title: "外迴圈" }],
      commits: [{ sha: "3d9e4382abcdef", at: "2026-12-09T01:00:00Z" }],
    };
    const r = resp({ better: q({ steps: [step("six", { trace })] }) });
    const { el } = await mountSection(r, "o/r");
    await act(async () => el.querySelector<HTMLButtonElement>('[data-question="better"] .wk-lnk')!.click());
    const a = el.querySelector<HTMLAnchorElement>('[data-question="better"] .wk-trace a')!;
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/commit/3d9e4382abcdef");
    expect(el.textContent).toContain("外迴圈");

    const r2 = resp({ better: q({ steps: [step("six", { trace: { ...trace, commits: null } })] }) });
    const m2 = await mountSection(r2);
    await act(async () => m2.el.querySelector<HTMLButtonElement>('[data-question="better"] .wk-lnk')!.click());
    expect(m2.el.textContent).toContain("commit 讀不到，只列帳本");
  });

  it("展開的追查重讀後沒收起", async () => {
    const fetcher = vi.fn(async () => resp());
    const node = (tick: number) => createElement(WeeklySection, { active: true, tick, repo: "o/r", fetcher });
    const { el, rerender } = await mount(node(1));
    await act(async () => el.querySelector<HTMLButtonElement>('[data-question="upgrade"] .wk-lnk')!.click());
    expect(el.querySelectorAll(".wk-trace").length).toBe(1);
    await rerender(node(2));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(el.querySelectorAll(".wk-trace").length).toBe(1);
  });

  it("沒有任何改狀態的按鈕：所有 button 都只是展開", async () => {
    const { el } = await mountSection(resp());
    const buttons = Array.from(el.querySelectorAll("button"));
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(b.getAttribute("aria-expanded")).not.toBeNull();
      expect(b.getAttribute("type")).toBe("button");
    }
    expect(el.querySelector("form, input, select, textarea")).toBeNull();
  });

  it("重讀失敗保留上一次並標示", async () => {
    let n = 0;
    const fetcher = vi.fn(async () => (n++ === 0 ? resp() : null));
    const node = (tick: number) => createElement(WeeklySection, { active: true, tick, repo: "o/r", fetcher });
    const { el, rerender } = await mount(node(1));
    expect(el.textContent).toContain("結論");
    await rerender(node(2));
    expect(el.textContent).toContain("結論");
    expect(el.textContent).toContain("重讀失敗");
  });

  it("active 為 false：第一次照讀（標記要等它），讀完之後 tick 變也不再讀", async () => {
    const fetcher = vi.fn(async () => resp());
    const node = (tick: number) => createElement(WeeklySection, { active: false, tick, repo: "o/r", fetcher });
    const { el, rerender } = await mount(node(1));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain("結論");
    await rerender(node(2));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("useWeekly", () => {
  it("沒有自己的計時器", () => {
    const src = readFileSync(join(__dirname, "useWeekly.ts"), "utf8");
    expect(src).not.toMatch(/setInterval|setTimeout/);
    expect(typeof useWeekly).toBe("function");
  });
});

describe("門檻不在畫面", () => {
  it("weekly 目錄沒有 5、10、20 的比較式", () => {
    const dir = __dirname;
    const files = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.tsx"));
    expect(files.length).toBeGreaterThan(0);
    const cmp = /(?:[<>]=?|[!=]==?)\s*(?:5|10|20)\b|\b(?:5|10|20)\s*(?:[<>]=?|[!=]==?)/;
    for (const f of files) {
      expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(cmp);
    }
  });
});
