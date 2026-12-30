// @vitest-environment jsdom
// 用量頁「每週結論」下面的那一區。見 specs/page-opens/design.md 6.3。
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PageOpensResponse } from "../../shared/page-opens.ts";
import { fullTime } from "../usage/weekly/format.ts";
import { WeeklySection } from "../usage/weekly/WeeklySection.tsx";
import { PAGE_OPENS_NOTE } from "./model.ts";
import css from "./PageOpens.module.css";
import { PageOpensSection } from "./PageOpensSection.tsx";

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(node: unknown): Promise<{ el: HTMLElement; rerender: (n: unknown) => Promise<void> }> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  const render = (n: unknown) => act(async () => root.render(createElement(MantineProvider, null, n as never)));
  await render(node);
  return { el, rerender: async (n) => void (await render(n)) };
}

type Counts = Extract<PageOpensResponse, { ok: true }>["counts"];
const resp = (counts: Counts, since: string | null = null): PageOpensResponse => ({
  ok: true,
  from: "2026-12-22T13:20:00Z",
  to: "2026-12-29T13:20:00Z",
  since,
  counts,
});
const SOME: Counts = { task: { desktop: 203, mobile: 97 }, line: { desktop: 142, mobile: 8 }, learn: { desktop: 2, mobile: 0 } };
const ALL: Counts = Object.fromEntries(
  ["task", "line", "waiting", "decide", "done", "more", "update-log", "update-log-item", "spec", "usage", "learn", "new-task", "dispatch", "factory-log", "outer-loop", "scaffold-diff", "page-opens"].map(
    (k) => [k, { desktop: 1, mobile: 1 }],
  ),
);

// 依序給回應，最後一個一直重複。
function sequence(...results: (PageOpensResponse | null)[]) {
  let calls = 0;
  return vi.fn(() => Promise.resolve(results[Math.min(calls++, results.length - 1)] ?? null));
}
const section = (fetcher: unknown, tick = 1) => createElement(PageOpensSection, { active: true, tick, fetcher: fetcher as never });

const block = (el: HTMLElement) => el.querySelector<HTMLElement>('[aria-labelledby="po-title"]');
// 只讀那一區的字：MantineProvider 插的樣式字不算。
const text = (el: HTMLElement) => block(el)?.textContent ?? "";
const button = (el: HTMLElement) => el.querySelector<HTMLButtonElement>("button");
const rows = (el: HTMLElement) => [...el.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
const click = (el: HTMLElement) => act(async () => button(el)!.click());

describe("PageOpensSection：收起與展開", () => {
  it("預設收起：小標、結論、沒打開過的頁、「看全部 17 種」、說明；沒有表", async () => {
    const { el } = await mount(section(sequence(resp(SOME))));
    expect(el.querySelector("section")!.getAttribute("aria-labelledby")).toBe("po-title");
    expect(el.querySelector("#po-title")!.textContent).toBe("每一頁被打開幾次");
    expect(text(el)).toContain("15 種頁這週沒有打開過");
    expect(text(el)).toContain("跑派工（手機）");
    expect(button(el)!.textContent).toBe("看全部 17 種");
    expect(button(el)!.getAttribute("type")).toBe("button");
    expect(button(el)!.getAttribute("aria-expanded")).toBe("false");
    expect(text(el)).toContain(PAGE_OPENS_NOTE);
    expect(el.querySelector("table")).toBeNull();
  });

  it("按「看全部 17 種」出現 17 列、字變「收起」；再按收起。說明兩種都在", async () => {
    const { el } = await mount(section(sequence(resp(SOME))));
    await click(el);
    expect(rows(el)).toHaveLength(17);
    expect(button(el)!.textContent).toBe("收起");
    expect(button(el)!.getAttribute("aria-expanded")).toBe("true");
    expect(text(el)).toContain(PAGE_OPENS_NOTE);
    await click(el);
    expect(el.querySelector("table")).toBeNull();
    expect(button(el)!.textContent).toBe("看全部 17 種");
  });

  it("欄位依序是頁名、長條、電腦、手機；多的在上面；0 寫 0，沒有那一邊寫淡色的 —", async () => {
    const { el } = await mount(section(sequence(resp(SOME))));
    await click(el);
    expect([...el.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["頁", "", "電腦", "手機"]);
    expect(rows(el)[0]).toEqual(["任務頁", "", "203", "97"]);
    expect(rows(el)[1]).toEqual(["產線", "", "142", "8"]);
    expect(rows(el)[2]).toEqual(["前情知識", "", "2", "0"]);
    const waiting = [...el.querySelectorAll("tbody tr")].find((tr) => tr.firstElementChild!.textContent === "待決定")!;
    const cells = waiting.querySelectorAll("td");
    expect(cells[2]!.textContent).toBe("—");
    expect(cells[2]!.classList).toContain(css.none);
    expect(cells[3]!.textContent).toBe("0");
    expect(cells[3]!.classList).not.toContain(css.none);
  });

  it("長條照兩邊的和，最大的那一列是滿的", async () => {
    const { el } = await mount(section(sequence(resp(SOME))));
    await click(el);
    const widths = [...el.querySelectorAll<HTMLElement>(`tbody .${css.bar} > i`)].map((i) => parseFloat(i.style.width));
    expect(widths).toHaveLength(17);
    // 兩邊和是 300、150、2。
    expect(widths.slice(0, 2)).toEqual([100, 50]);
    expect(widths[2]).toBeCloseTo((2 / 300) * 100, 4);
    expect(widths.slice(3)).toEqual(Array(14).fill(0));
  });

  it("重讀更新次數，展開的狀態還在", async () => {
    const fetcher = sequence(resp(SOME), resp({ ...SOME, task: { desktop: 204, mobile: 97 } }));
    const { el, rerender } = await mount(section(fetcher, 1));
    await click(el);
    await rerender(section(fetcher, 2));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(rows(el)[0]).toEqual(["任務頁", "", "204", "97"]);
    expect(button(el)!.textContent).toBe("收起");
  });
});

describe("PageOpensSection：各種狀態", () => {
  it("第一次還沒讀到：小標與占位條", async () => {
    const { el } = await mount(section(vi.fn(() => new Promise(() => {}))));
    expect(text(el)).toBe("每一頁被打開幾次");
    expect(el.querySelector('[role="status"][aria-label="讀取中"] .skel')).not.toBeNull();
  });

  it.each([
    ["讀不到", null],
    ["回應是讀取失敗", { ok: false } as PageOpensResponse],
  ])("%s：只有小標與「次數讀取失敗」", async (_name, result) => {
    const { el } = await mount(section(sequence(result)));
    expect(text(el)).toBe("每一頁被打開幾次次數讀取失敗");
    expect(button(el)).toBeNull();
    expect(el.querySelector(".skel")).toBeNull();
  });

  it("重讀失敗：原本的內容，加一行重讀失敗", async () => {
    const fetcher = sequence(resp(SOME), null);
    const { el, rerender } = await mount(section(fetcher, 1));
    expect(text(el)).not.toContain("重讀失敗");
    await rerender(section(fetcher, 2));
    expect(text(el)).toContain("15 種頁這週沒有打開過");
    expect(text(el)).toContain("重讀失敗，顯示的是上一次的結果");
  });

  it.each([
    ["沒有紀錄", null],
    ["沒有紀錄而且不滿 7 天", "2026-12-27T01:20:00Z"],
  ])("%s：小標、「還沒有紀錄」、說明；不畫結論、表與按鈕", async (_name, since) => {
    const { el } = await mount(section(sequence(resp({}, since))));
    expect(text(el)).toBe(`每一頁被打開幾次還沒有紀錄${PAGE_OPENS_NOTE}`);
    expect(button(el)).toBeNull();
    expect(el.querySelector("table")).toBeNull();
  });

  it("紀錄不滿 7 天：原本的內容，加一行從什麼時候開始記", async () => {
    const since = "2026-12-27T01:20:00Z";
    const { el } = await mount(section(sequence(resp(SOME, since))));
    expect(text(el)).toContain("15 種頁這週沒有打開過");
    expect(text(el)).toContain(`${fullTime(since)} 開始記，還不滿 7 天`);
  });

  it("每一種頁都打開過：結論換一句，不列頁名", async () => {
    const { el } = await mount(section(sequence(resp(ALL))));
    expect(text(el)).toBe(`每一頁被打開幾次每一種頁這週都打開過看全部 17 種${PAGE_OPENS_NOTE}`);
  });

  it("tick 不變，60 秒只打 1 次", async () => {
    vi.useFakeTimers();
    const fetcher = sequence(resp(SOME));
    const { rerender } = await mount(section(fetcher, 1));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    await rerender(section(fetcher, 1));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("放在每週結論裡", () => {
  const weeklyOk = vi.fn(async () => ({
    now: "2026-12-29T13:20:00Z",
    week: { from: "2026-12-22T13:20:00Z", to: "2026-12-29T13:20:00Z" },
    prev: { from: "2026-12-15T13:20:00Z", to: "2026-12-22T13:20:00Z" },
    upgrade: { ok: false as const },
    better: { ok: false as const },
    focus: { ok: false as const },
  }));
  const weekly = (fetcher: unknown) => createElement(WeeklySection, { active: true, tick: 1, repo: "o/r", fetcher: fetcher as never });
  const stub = (answer: () => Response) => {
    const fetchMock = vi.fn(async (_input: unknown) => answer());
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const all = (el: HTMLElement) => el.textContent ?? "";

  it("在三題之後、圖例之前", async () => {
    const fetchMock = stub(() => Response.json(resp(SOME)));
    const { el } = await mount(weekly(weeklyOk));
    await vi.waitFor(() => expect(text(el)).toContain("15 種頁這週沒有打開過"));
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["/api/usage/page-opens"]);
    expect(el.querySelector(".wk-cols")!.nextElementSibling).toBe(block(el));
    expect(block(el)!.nextElementSibling!.className).toContain("wk-legend");
  });

  it("這一區讀失敗，三題照常", async () => {
    stub(() => new Response("壞了", { status: 500 }));
    const { el } = await mount(weekly(weeklyOk));
    await vi.waitFor(() => expect(text(el)).toContain("次數讀取失敗"));
    expect(el.querySelectorAll("[data-question]")).toHaveLength(3);
    expect(all(el)).not.toContain("每週結論讀取失敗");
  });

  it("每週結論讀失敗，這一區照自己的狀態畫", async () => {
    stub(() => Response.json(resp(SOME)));
    const { el } = await mount(weekly(vi.fn(async () => null)));
    await vi.waitFor(() => expect(text(el)).toContain("15 種頁這週沒有打開過"));
    expect(all(el)).toContain("每週結論讀取失敗");
  });
});
