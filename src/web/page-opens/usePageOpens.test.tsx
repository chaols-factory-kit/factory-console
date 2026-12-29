// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageOpensResponse } from "../../shared/page-opens.ts";
import { fetchPageOpens, pageOpensUrl, usePageOpens, type PageOpensState } from "./usePageOpens.ts";

const ok = (n: number): PageOpensResponse => ({ ok: true, from: "a", to: "b", since: null, counts: { task: { desktop: n, mobile: 0 } } });
const FAIL: PageOpensResponse = { ok: false };

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(results: (PageOpensResponse | null)[] = [ok(1)]) {
  let calls = 0;
  const fetcher = vi.fn(() => Promise.resolve(results[Math.min(calls++, results.length - 1)] ?? null));
  let latest: PageOpensState | null = null;
  function Probe({ active, tick }: { active: boolean; tick: number }) {
    latest = usePageOpens(active, tick, fetcher);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const render = (tick: number, active = true) => act(async () => root.render(createElement(Probe, { active, tick })));
  return { fetcher, render, latest: () => latest! };
}

describe("usePageOpens：請求預算", () => {
  it("打開讀一次；tick 不變，60 秒只打 1 次", async () => {
    const t = setup();
    await t.render(1);
    await act(async () => void vi.advanceTimersByTime(60_000));
    await t.render(1);
    expect(t.fetcher).toHaveBeenCalledTimes(1);
    expect(t.latest()).toEqual({ data: ok(1), stale: false });
  });

  it("tick 變 N 次，最多打 N+1 次", async () => {
    const t = setup();
    for (const tick of [1, 2, 3, 4]) await t.render(tick);
    expect(t.fetcher).toHaveBeenCalledTimes(4);
  });

  it("沒開著（active 為假）：第一次照讀，之後 tick 變了不重讀", async () => {
    const t = setup();
    await t.render(1, false);
    await t.render(2, false);
    await t.render(3, false);
    expect(t.fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("usePageOpens：失敗", () => {
  it("還沒讀到是 null", async () => {
    const t = setup();
    t.fetcher.mockReturnValue(new Promise(() => {}));
    await t.render(1);
    expect(t.latest()).toEqual({ data: null, stale: false });
  });

  it.each([
    ["打不到", null],
    ["回 ok: false", FAIL],
  ])("重讀%s：保留上一次的數字並標出失敗，之後讀到就拿掉", async (_name, bad) => {
    const t = setup([ok(1), bad, ok(2)]);
    await t.render(1);
    await t.render(2);
    expect(t.latest()).toEqual({ data: ok(1), stale: true });
    await t.render(3);
    expect(t.latest()).toEqual({ data: ok(2), stale: false });
  });

  it.each([
    ["打不到", null],
    ["回 ok: false", FAIL],
  ])("第一次就%s：是讀取失敗，不是重讀失敗；之後讀得到就照常", async (_name, bad) => {
    const t = setup([bad, bad, ok(3)]);
    await t.render(1);
    expect(t.latest()).toEqual({ data: FAIL, stale: false });
    await t.render(2);
    expect(t.latest()).toEqual({ data: FAIL, stale: false });
    await t.render(3);
    expect(t.latest()).toEqual({ data: ok(3), stale: false });
  });
});

describe("fetchPageOpens", () => {
  const respond = (body: unknown, status = 200) => vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

  it("只放行四個預覽值", () => {
    expect(pageOpensUrl("")).toBe("/api/usage/page-opens");
    for (const v of ["all", "none", "partial", "fail"]) {
      expect(pageOpensUrl(`?seed-page-opens=${v}`)).toBe(`/api/usage/page-opens?seed-page-opens=${v}`);
    }
    expect(pageOpensUrl("?seed-page-opens=default&x=1")).toBe("/api/usage/page-opens");
    expect(pageOpensUrl("?seed-page-opens=all%26y%3D1")).toBe("/api/usage/page-opens");
  });

  it("打組好的網址，讀得懂才回", async () => {
    const f = respond(ok(1));
    expect(await fetchPageOpens({ fetch: f as never, search: "?seed-page-opens=all" })).toEqual(ok(1));
    expect(f).toHaveBeenCalledWith("/api/usage/page-opens?seed-page-opens=all", undefined);
    expect(await fetchPageOpens({ fetch: respond(FAIL) as never, search: "" })).toEqual(FAIL);
  });

  it.each([
    ["不是 200", respond(ok(1), 500)],
    ["形狀不對", respond({ ok: true })],
    ["丟錯", vi.fn(() => Promise.reject(new Error("x")))],
  ])("%s：回 null", async (_name, f) => {
    expect(await fetchPageOpens({ fetch: f as never, search: "" })).toBeNull();
  });
});
