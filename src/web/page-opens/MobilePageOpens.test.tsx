// @vitest-environment jsdom
// 手機的次數頁。見 specs/page-opens/design.md 6.4、requirements.md 的 Requirement 6、7。
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PageOpensResponse } from "../../shared/page-opens.ts";
import { fullTime } from "../usage/weekly/format.ts";
import { MobilePageOpens } from "./MobilePageOpens.tsx";
import { PAGE_OPENS_NOTE } from "./model.ts";
import css from "./PageOpens.module.css";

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
});

type Counts = Extract<PageOpensResponse, { ok: true }>["counts"];
const resp = (counts: Counts, since: string | null = null): PageOpensResponse => ({
  ok: true,
  from: "2026-12-22T13:20:00Z",
  to: "2026-12-29T13:20:00Z",
  since,
  counts,
});
const SOME: Counts = { task: { desktop: 203, mobile: 97 }, line: { desktop: 142, mobile: 8 }, learn: { desktop: 2, mobile: 0 } };

async function mount(result: PageOpensResponse | null | Promise<never>) {
  const fetcher = vi.fn(() => Promise.resolve(result));
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  const render = () => act(async () => root.render(createElement(MantineProvider, null, createElement(MobilePageOpens, { fetcher }))));
  await render();
  return { el, fetcher, rerender: render };
}

const page = (el: HTMLElement) => el.querySelector<HTMLElement>("section")!;
const text = (el: HTMLElement) => page(el).textContent ?? "";
const rows = (el: HTMLElement) => [...el.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));

describe("MobilePageOpens", () => {
  it("依序：標題、過去 7 天、結論、整張表、說明", async () => {
    const { el } = await mount(resp(SOME));
    expect(el.querySelector("h2")!.textContent).toBe("每一頁被打開幾次");
    expect(page(el).getAttribute("aria-labelledby")).toBe(el.querySelector("h2")!.id);
    const all = text(el);
    const at = ["每一頁被打開幾次", "過去 7 天", "14 種頁這週沒有打開過", "任務頁", PAGE_OPENS_NOTE].map((s) => all.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("表直接攤開 16 列：沒有長條、沒有收起鈕、沒有另列沒打開過的頁名", async () => {
    const { el } = await mount(resp(SOME));
    expect([...el.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["頁", "電腦", "手機"]);
    expect(rows(el)).toHaveLength(16);
    expect(rows(el)[0]).toEqual(["任務頁", "203", "97"]);
    expect(rows(el)[2]).toEqual(["前情知識", "2", "0"]);
    expect(el.querySelector(`.${css.bar}`)).toBeNull();
    expect(el.querySelector("button")).toBeNull();
    expect(text(el)).not.toContain("跑派工（手機）");
  });

  it("第一次還沒讀到：標題、過去 7 天、占位條", async () => {
    const { el } = await mount(new Promise<never>(() => {}));
    expect(text(el)).toBe("每一頁被打開幾次過去 7 天");
    expect(el.querySelector('[role="status"][aria-label="讀取中"] .skel')).not.toBeNull();
  });

  it.each([
    ["讀不到", null],
    ["回應是讀取失敗", { ok: false } as PageOpensResponse],
  ])("%s：寫「次數讀取失敗」，不畫 0 次或「還沒有紀錄」", async (_name, result) => {
    const { el } = await mount(result);
    expect(text(el)).toBe("每一頁被打開幾次過去 7 天次數讀取失敗");
    expect(el.querySelector("table")).toBeNull();
  });

  it("沒有紀錄：「還沒有紀錄」與說明，不畫結論與表", async () => {
    const { el } = await mount(resp({}));
    expect(text(el)).toBe(`每一頁被打開幾次過去 7 天還沒有紀錄${PAGE_OPENS_NOTE}`);
    expect(el.querySelector("table")).toBeNull();
  });

  it("紀錄不滿 7 天：原本的內容，加一行從什麼時候開始記", async () => {
    const since = "2026-12-27T01:20:00Z";
    const { el } = await mount(resp(SOME, since));
    expect(rows(el)).toHaveLength(16);
    expect(text(el)).toContain(`${fullTime(since)} 開始記，還不滿 7 天`);
  });

  it("打開時讀一次，不重讀", async () => {
    vi.useFakeTimers();
    const { fetcher, rerender } = await mount(resp(SOME));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    await rerender();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
