// @vitest-environment jsdom
// 用量「每週」「在哪」兩區第一次讀走串流：只在自己那一區畫讀取畫面。
// 見 specs/loading-screen-slow-pages/design.md 6.4。
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageLoadEvent, WeeklyResponse, WhereResponse } from "../../shared/model.ts";
import { WeeklySection } from "./weekly/WeeklySection.tsx";
import { WhereSection } from "./where/WhereSection.tsx";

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

const WEEKLY: WeeklyResponse = {
  now: "2026-12-11T12:00:00.000Z",
  week: { from: "2026-12-04T12:00:00.000Z", to: "2026-12-11T12:00:00.000Z" },
  prev: { from: "2026-11-27T12:00:00.000Z", to: "2026-12-04T12:00:00.000Z" },
  upgrade: { ok: false },
  better: { ok: false },
  focus: { ok: false },
};
const WHERE: WhereResponse = {
  ok: true,
  range: "7d",
  ratio: 2,
  total: { rounds: 0, tokens: null, cost: null, tokens_missing: 0, cost_missing: 0 },
  stations: [],
  unknown_rounds: 0,
  tasks: [],
  heavy: [],
  monitor: { state: "none" },
};

// 一條可以手動送事件的串流。
function pipe(): { send: (e: PageLoadEvent<unknown>) => void; res: Response } {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (ctl = c) });
  return { send: (e) => ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`)), res: new Response(body) };
}

const roots: { root: Root; el: HTMLElement }[] = [];
let calls: string[];
let stream: ReturnType<typeof pipe>;

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  stream = pipe();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/load")) return stream.res;
      if (url.startsWith("/api/usage/weekly")) return Response.json(WEEKLY);
      if (url.startsWith("/api/usage/where")) return Response.json(WHERE);
      return new Response("{}", { status: 404 });
    }),
  );
});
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
const tick = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const screen = (el: HTMLElement) => el.querySelector(".loading-screen.compact");
const placeholder = (el: HTMLElement) => el.querySelector('[role="status"][aria-label="讀取中"] .skel');
const loadCalls = () => calls.filter((c) => c.includes("/load"));
// 三題自己的請求。每週結論裡的「每一頁被打開幾次」另外讀它自己的那一條。
const ownCalls = () => calls.filter((c) => c !== "/api/usage/page-opens");

const weekly = (tick: number, fetcher?: never) =>
  createElement(WeeklySection, { active: true, tick, repo: "o/r", ...(fetcher ? { fetcher } : {}) });
const where = (tick: number, fetcher?: never) =>
  createElement(WhereSection, { active: true, tick, tasks: [], ...(fetcher ? { fetcher } : {}) });

describe("WeeklySection 第一次讀", () => {
  it("1 秒內畫現有占位；超過 1 秒只在三欄的位置畫讀取畫面，標題與說明列照常", async () => {
    const { el } = await mount(weekly(1));
    await tick(10);
    expect(loadCalls()).toEqual(["/api/usage/weekly/load"]);
    expect(calls).not.toContain("/api/usage/weekly");
    expect(screen(el)).toBeNull();
    expect(placeholder(el)).not.toBeNull();

    stream.send({ type: "run", key: "traces" });
    await tick(1100);
    expect(screen(el)).not.toBeNull();
    expect(el.textContent).toContain("每週結論");
    expect(el.textContent).toContain("只給建議，不改任何東西");
    expect(el.querySelector(".wk-cols")).toBeNull();
  });

  it("讀完換成內容，讀取畫面不見", async () => {
    const { el } = await mount(weekly(1));
    await tick(1100);
    stream.send({ type: "result", body: WEEKLY });
    await tick(10);
    expect(screen(el)).toBeNull();
    expect(el.querySelector(".wk-cols")).not.toBeNull();
    expect(el.textContent).toContain("過去 7 天");
  });

  it("失敗：寫「讀取失敗」那一行與原文", async () => {
    const { el } = await mount(weekly(1));
    stream.send({ type: "fail", key: "traces", reason: "預覽模擬的讀取失敗" });
    await tick(10);
    expect(screen(el)).toBeNull();
    expect(el.textContent).toContain("每週結論讀取失敗");
    expect(el.textContent).toContain("預覽模擬的讀取失敗");
  });

  it("tick 變了的重讀走原路由，不回讀取畫面，也不再打 /load", async () => {
    const { el, rerender } = await mount(weekly(1));
    stream.send({ type: "result", body: WEEKLY });
    await tick(10);
    await rerender(weekly(2));
    await tick(10);
    expect(ownCalls()).toEqual(["/api/usage/weekly/load", "/api/usage/weekly"]);
    expect(screen(el)).toBeNull();
    expect(el.querySelector(".wk-cols")).not.toBeNull();
  });

  it("給了 fetcher 就不走串流", async () => {
    const fetcher = vi.fn(async () => WEEKLY) as never;
    const { el } = await mount(weekly(1, fetcher));
    await tick(1100);
    expect(ownCalls()).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain("過去 7 天");
  });
});

describe("WhereSection 第一次讀", () => {
  it("1 秒內畫現有占位；超過 1 秒讀取畫面放在 body 的位置，標題列與時間範圍按鈕照常", async () => {
    const { el } = await mount(where(1));
    await tick(10);
    expect(loadCalls()).toEqual(["/api/usage/where/load?range=7d"]);
    expect(screen(el)).toBeNull();
    expect(placeholder(el)).not.toBeNull();

    await tick(1100);
    expect(screen(el)).not.toBeNull();
    expect(el.textContent).toContain("用在哪裡");
    expect(el.querySelectorAll(".where-seg button")).toHaveLength(3);
  });

  it("讀完換成內容", async () => {
    const { el } = await mount(where(1));
    await tick(1100);
    stream.send({ type: "result", body: WHERE });
    await tick(10);
    expect(screen(el)).toBeNull();
    expect(el.textContent).toContain("這段時間沒有動作紀錄");
  });

  it("失敗：寫「動作紀錄讀取失敗」與原文", async () => {
    const { el } = await mount(where(1));
    stream.send({ type: "fail", key: "traces", reason: "預覽模擬的讀取失敗" });
    await tick(10);
    expect(el.textContent).toContain("動作紀錄讀取失敗");
    expect(el.textContent).toContain("預覽模擬的讀取失敗");
  });

  it("切時間範圍與 tick 的重讀走原路由，不回讀取畫面", async () => {
    const { el, rerender } = await mount(where(1));
    stream.send({ type: "result", body: WHERE });
    await tick(10);
    const btn = [...el.querySelectorAll<HTMLButtonElement>(".where-seg button")].find((b) => b.textContent === "24 小時");
    await act(async () => btn!.click());
    await tick(10);
    await rerender(where(2));
    await tick(10);
    expect(loadCalls()).toHaveLength(1);
    expect(calls.some((c) => c.startsWith("/api/usage/where?range=24h"))).toBe(true);
    expect(screen(el)).toBeNull();
  });

  it("給了 fetcher 就不走串流", async () => {
    const fetcher = vi.fn(async () => WHERE) as never;
    await mount(where(1, fetcher));
    await tick(1100);
    expect(calls).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
