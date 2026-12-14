// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReportBody, ReportMetric, ReportsResponse } from "../../../shared/model.ts";
import { UsagePage } from "../UsagePage.tsx";
import { fetchReport, fetchReports, reportsUrl, reportUrl, SEED_REPORTS_VALUES, type ReportsFetcher } from "./api.ts";
import { ReportsSection } from "./ReportsSection.tsx";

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

const NAMES = ["交付量", "人的時間", "token 時間", "判準落差"] as const;
function metrics(over: Partial<Record<(typeof NAMES)[number], ReportMetric>> = {}): ReportMetric[] {
  const base: Record<(typeof NAMES)[number], ReportMetric> = {
    交付量: { name: "交付量", readable: true, current: "163 筆", previous: "沒有（這是第一份）" },
    人的時間: { name: "人的時間", readable: true, current: "沒有來源", previous: "沒有" },
    "token 時間": { name: "token 時間", readable: true, current: "832 輪，約 5.92 億 token", previous: "沒有" },
    判準落差: { name: "判準落差", readable: true, current: "沒有來源", previous: "沒有" },
  };
  return NAMES.map((n) => over[n] ?? base[n]);
}

function resp(over: Record<string, unknown> = {}): ReportsResponse {
  return {
    ok: true,
    dates: ["2026-12-11", "2026-12-04", "2026-11-27"],
    next: { state: "ok", latest: "2026-12-11", every_days: 7, next: "2026-12-18", overdue_days: 0 },
    latest: { date: "2026-12-11", content: "# 最新\n第一行" },
    metrics: metrics(),
    ...over,
  } as ReportsResponse;
}

function fetcherOf(list: ReportsResponse | null | (() => ReportsResponse | null), one?: (d: string) => ReportBody | null): ReportsFetcher & {
  listFn: ReturnType<typeof vi.fn>;
  oneFn: ReturnType<typeof vi.fn>;
} {
  const listFn = vi.fn(() => Promise.resolve(typeof list === "function" ? list() : list));
  const oneFn = vi.fn((d: string) => Promise.resolve(one ? one(d) : { ok: true, date: d, content: `內容 ${d}` }));
  return { list: listFn as never, one: oneFn as never, listFn, oneFn };
}

const section = (f: ReportsFetcher, tick: unknown = 1) =>
  createElement(ReportsSection, { active: true, tick, fetcher: f });
const text = (el: HTMLElement) => el.textContent ?? "";
const btn = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement;

describe("api", () => {
  it("seed-reports 只放行六個值", () => {
    expect([...SEED_REPORTS_VALUES]).toEqual(["overdue", "one", "empty", "fail", "fail-file", "extreme"]);
    expect(reportsUrl("?seed-reports=overdue,bad,one")).toBe("/api/usage/reports?seed-reports=overdue,one");
    expect(reportsUrl("?seed-reports=bad")).toBe("/api/usage/reports");
    expect(reportsUrl("")).toBe("/api/usage/reports");
  });
  it("第二條的日期被編碼，seed-reports 也帶上", () => {
    expect(reportUrl("2026-12-04", "?seed-reports=fail-file")).toBe("/api/usage/reports/2026-12-04?seed-reports=fail-file");
    expect(reportUrl("../x", "")).toBe("/api/usage/reports/..%2Fx");
  });
  it("讀不到、讀不懂回 null", async () => {
    const bad = (async () => ({ ok: true, json: async () => ({ nope: 1 }) })) as unknown as typeof fetch;
    const boom = (async () => {
      throw new Error("x");
    }) as unknown as typeof fetch;
    const http500 = (async () => ({ ok: false, json: async () => ({}) })) as unknown as typeof fetch;
    expect(await fetchReports({ fetch: bad, search: "" })).toBeNull();
    expect(await fetchReports({ fetch: boom, search: "" })).toBeNull();
    expect(await fetchReports({ fetch: http500, search: "" })).toBeNull();
    expect(await fetchReport("2026-12-04", { fetch: bad, search: "" })).toBeNull();
  });
  it("讀得懂的原樣回", async () => {
    const good = (async () => ({ ok: true, json: async () => ({ ok: false }) })) as unknown as typeof fetch;
    expect(await fetchReports({ fetch: good, search: "" })).toEqual({ ok: false });
    const body = (async () => ({ ok: true, json: async () => ({ ok: true, date: "d", content: null }) })) as unknown as typeof fetch;
    expect(await fetchReport("d", { fetch: body, search: "" })).toEqual({ ok: true, date: "d", content: null });
  });
});

describe("三張卡", () => {
  it("各有標題，區標題是監控報告", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    expect(el.querySelector('section[aria-label="監控報告"]')).not.toBeNull();
    const t = text(el);
    expect(t).toContain("監控報告");
    expect(t).toContain("下一份報告");
    expect(t).toContain("四個量測指標");
    expect(t).toContain("報告內容");
  });
  it("準時寫準時，不寫逾期", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    expect(text(el)).toContain("2026-12-18");
    expect(text(el)).toContain("準時");
    expect(text(el)).not.toContain("逾期");
    expect(text(el)).toContain("每 7 天");
  });
  it("逾期寫逾期 N 天並有圓點", async () => {
    const next = { state: "ok", latest: "2026-12-03", every_days: 7, next: "2026-12-10", overdue_days: 4 };
    const { el } = await mount(section(fetcherOf(resp({ next }))));
    expect(text(el)).toContain("逾期 4 天");
    expect(text(el)).not.toContain("準時");
    expect(el.querySelector(".reports-dot")).not.toBeNull();
  });
  it("no-interval 與 none 各寫出字樣", async () => {
    const a = await mount(section(fetcherOf(resp({ next: { state: "no-interval", latest: "2026-12-11" } }))));
    expect(text(a.el)).toContain("間隔天數讀不到");
    expect(text(a.el)).toContain("2026-12-11");
    const b = await mount(section(fetcherOf(resp({ dates: [], next: { state: "none" }, latest: null, metrics: null }))));
    expect(text(b.el)).toContain("還沒有報告");
  });
  it("指標：readable false 寫讀不出來，沒有來源原樣，不出現 0", async () => {
    const m = metrics({ 交付量: { name: "交付量", readable: false } });
    const { el } = await mount(section(fetcherOf(resp({ metrics: m }))));
    const t = text(el);
    expect(t).toContain("讀不出來");
    expect(t).toContain("沒有來源");
    expect(t).toContain("上一段：沒有");
    expect(t).toContain("2026-12-11");
    const card = el.querySelector('[aria-label="四個量測指標"]') as HTMLElement;
    expect(card.textContent).not.toMatch(/(^|[^\d,.])0([^\d,.]|$)/);
  });
  it("指標四筆都在，順序固定", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    const t = (el.querySelector('[aria-label="四個量測指標"]') as HTMLElement).textContent ?? "";
    const idx = NAMES.map((n) => t.indexOf(n));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });
});

describe("全文只當純文字", () => {
  it("含 <b> 與像連結的字時 DOM 裡沒有 b、沒有 a", async () => {
    const content = "<b>粗</b> [連結](http://x.test) http://evil.test <script>alert(1)</script>";
    const { el } = await mount(section(fetcherOf(resp({ latest: { date: "2026-12-11", content } }))));
    const pre = el.querySelector("pre") as HTMLElement;
    expect(pre.textContent).toBe(content);
    expect(el.querySelector("b")).toBeNull();
    expect(el.querySelector("a")).toBeNull();
    expect(el.querySelector("script")).toBeNull();
  });
  it("容器可用鍵盤聚焦，有名字", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    const pre = el.querySelector("pre") as HTMLElement;
    expect(pre.getAttribute("tabindex")).toBe("0");
    expect(pre.getAttribute("aria-label")).toBeTruthy();
  });
  it("原始碼沒有 dangerouslySetInnerHTML", () => {
    for (const f of ["ReportsSection", "NextReportCard", "MetricsCard", "ReportContentCard"]) {
      expect(readFileSync(`src/web/usage/reports/${f}.tsx`, "utf8")).not.toContain("dangerouslySetInnerHTML");
    }
  });
});

describe("日期切換", () => {
  it("每個日期一顆鈕，預設最新一份 aria-pressed", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    expect(btn(el, "2026-12-11").getAttribute("aria-pressed")).toBe("true");
    expect(btn(el, "2026-12-04").getAttribute("aria-pressed")).toBe("false");
    expect(btn(el, "2026-11-27").getAttribute("aria-pressed")).toBe("false");
  });
  it("選最新一份不讀第二條；點另一個日期才讀", async () => {
    const f = fetcherOf(resp());
    const { el } = await mount(section(f));
    expect(f.oneFn).not.toHaveBeenCalled();
    await act(async () => btn(el, "2026-12-04").click());
    expect(f.oneFn).toHaveBeenCalledTimes(1);
    expect(f.oneFn.mock.calls[0]?.[0]).toBe("2026-12-04");
    expect(el.querySelector("pre")?.textContent).toBe("內容 2026-12-04");
    expect(btn(el, "2026-12-04").getAttribute("aria-pressed")).toBe("true");
    expect(btn(el, "2026-12-11").getAttribute("aria-pressed")).toBe("false");
  });
  it("點回最新一份顯示 latest 的全文", async () => {
    const f = fetcherOf(resp());
    const { el } = await mount(section(f));
    await act(async () => btn(el, "2026-12-04").click());
    await act(async () => btn(el, "2026-12-11").click());
    expect(el.querySelector("pre")?.textContent).toBe("# 最新\n第一行");
  });
  it("點到讀不到的那一份，寫這一份報告讀取失敗，指標不受影響", async () => {
    const f = fetcherOf(resp(), (d) => ({ ok: true, date: d, content: null }));
    const { el } = await mount(section(f));
    await act(async () => btn(el, "2026-11-27").click());
    expect(text(el)).toContain("這一份報告讀取失敗");
    expect(el.querySelector("pre")).toBeNull();
    expect(text(el)).toContain("163 筆");
  });
  it("最新一份讀不到也寫這一份報告讀取失敗", async () => {
    const r = resp({ latest: { date: "2026-12-11", content: null }, metrics: metrics().map((m) => ({ name: m.name, readable: false })) });
    const { el } = await mount(section(fetcherOf(r)));
    expect(text(el)).toContain("這一份報告讀取失敗");
    expect(text(el)).toContain("讀不出來");
  });
  it("重讀後選的日期還在就留著，每一輪多讀第二條", async () => {
    const f = fetcherOf(resp());
    const { el, rerender } = await mount(section(f, 1));
    await act(async () => btn(el, "2026-12-04").click());
    f.oneFn.mockClear();
    await rerender(section(f, 2));
    expect(btn(el, "2026-12-04").getAttribute("aria-pressed")).toBe("true");
    expect(f.oneFn).toHaveBeenCalledTimes(1);
  });
  it("重讀後選的日期不在了，回到最新一份", async () => {
    let cur = resp();
    const f = fetcherOf(() => cur);
    const { el, rerender } = await mount(section(f, 1));
    await act(async () => btn(el, "2026-11-27").click());
    cur = resp({ dates: ["2026-12-11", "2026-12-04"] });
    await rerender(section(f, 2));
    expect(btn(el, "2026-11-27")).toBeUndefined();
    expect(btn(el, "2026-12-11").getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector("pre")?.textContent).toBe("# 最新\n第一行");
  });
  it("切換鈕容器限高可捲，鈕本身 type=button", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    const group = el.querySelector('[role="group"]') as HTMLElement;
    expect(group.getAttribute("aria-label")).toBe("看哪一份報告");
    expect(group.className).toContain("reports-seg");
    for (const b of group.querySelectorAll("button")) expect(b.getAttribute("type")).toBe("button");
  });
});

describe("失敗", () => {
  it("沒讀到過又失敗：這一區寫監控報告讀取失敗", async () => {
    const { el } = await mount(section(fetcherOf(null)));
    expect(text(el)).toContain("監控報告讀取失敗");
  });
  it("ok:false 也是讀取失敗，三張卡不出現", async () => {
    const { el } = await mount(section(fetcherOf({ ok: false })));
    expect(text(el)).toContain("監控報告讀取失敗");
    expect(text(el)).not.toContain("下一份報告");
  });
  it("重讀失敗保留舊內容並寫出失敗", async () => {
    let cur: ReportsResponse | null = resp();
    const f = fetcherOf(() => cur);
    const { el, rerender } = await mount(section(f, 1));
    cur = null;
    await rerender(section(f, 2));
    expect(text(el)).toContain("重讀失敗，顯示的是上一次的結果");
    expect(text(el)).toContain("2026-12-18");
    expect(el.querySelector("pre")?.textContent).toBe("# 最新\n第一行");
  });
  it("重讀成功後失敗提示消失", async () => {
    let cur: ReportsResponse | null = resp();
    const f = fetcherOf(() => cur);
    const { el, rerender } = await mount(section(f, 1));
    cur = null;
    await rerender(section(f, 2));
    cur = resp();
    await rerender(section(f, 3));
    expect(text(el)).not.toContain("重讀失敗");
  });
  it("active 為假：第一次照讀（標記要等它），讀完之後 tick 變也不再讀", async () => {
    const f = fetcherOf(resp());
    const node = (tick: number) => createElement(ReportsSection, { active: false, tick, fetcher: f });
    const { rerender } = await mount(node(1));
    expect(f.listFn).toHaveBeenCalledTimes(1);
    await rerender(node(2));
    expect(f.listFn).toHaveBeenCalledTimes(1);
  });
  it("tick 沒變不重讀", async () => {
    const f = fetcherOf(resp());
    const { rerender } = await mount(section(f, 1));
    await rerender(section(f, 1));
    expect(f.listFn).toHaveBeenCalledTimes(1);
  });
  it("沒有按鈕會送出事件：只有日期切換鈕", async () => {
    const { el } = await mount(section(fetcherOf(resp())));
    const labels = [...el.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toEqual(["2026-12-11", "2026-12-04", "2026-11-27"]);
    expect(el.querySelector("form")).toBeNull();
  });
});

describe("UsagePage 掛上這一區", () => {
  const nullWhere = (() => Promise.resolve(null)) as never;

  it("這一區失敗時第三區照常", async () => {
    const { el } = await mount(
      createElement(UsagePage, {
        tasks: [],
        active: true,
        tick: 1,
        whereFetcher: nullWhere,
        reportsFetcher: fetcherOf(null),
      }),
    );
    expect(text(el)).toContain("動作紀錄讀取失敗");
    expect(text(el)).toContain("監控報告讀取失敗");
  });
  it("掛在用在哪裡後面", async () => {
    const { el } = await mount(
      createElement(UsagePage, {
        tasks: [],
        active: true,
        tick: 1,
        whereFetcher: nullWhere,
        reportsFetcher: fetcherOf(resp()),
      }),
    );
    const w = el.querySelector('section[aria-label="用在哪裡"]') as HTMLElement;
    const r = el.querySelector('section[aria-label="監控報告"]') as HTMLElement;
    expect(w).not.toBeNull();
    expect(r).not.toBeNull();
    expect(w.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
