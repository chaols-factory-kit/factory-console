// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ReadyRegistry, useIsReady } from "../ready/ReadyRegistry.tsx";
import { useUpdatingReady, type UpdatingReadyState } from "./useUpdatingReady.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const roots: { root: Root; el: HTMLElement }[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const r of roots.splice(0)) {
    act(() => r.root.unmount());
    r.el.remove();
  }
  vi.useRealTimers();
});

let seen = false;
function Probe({ s, capMs }: { s: UpdatingReadyState; capMs?: number }): ReactNode {
  useUpdatingReady("x", s, capMs);
  return null;
}
function Shell({ s, capMs }: { s: UpdatingReadyState; capMs?: number }): ReactNode {
  return createElement(ReadyRegistry, { routeKey: "r", children: [createElement(Probe, { key: "p", s, capMs }), createElement(Reader, { key: "r" })] });
}
function Reader(): ReactNode {
  seen = useIsReady();
  return null;
}

async function mount(s: UpdatingReadyState, capMs?: number): Promise<(s: UpdatingReadyState) => Promise<void>> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => root.render(createElement(Shell, { s, capMs })));
  return (n) => act(async () => root.render(createElement(Shell, { s: n, capMs })));
}

const S = (o: Partial<UpdatingReadyState>): UpdatingReadyState => ({ hasData: true, stale: false, updating: false, ...o });

describe("useUpdatingReady", () => {
  it("更新中不標，新資料回來才標", async () => {
    const set = await mount(S({ updating: true }));
    expect(seen).toBe(false);
    await set(S({ updating: false }));
    expect(seen).toBe(true);
  });

  it("更新中滿 10 秒標，updating 仍為真", async () => {
    await mount(S({ updating: true }));
    await act(async () => vi.advanceTimersByTime(9_999));
    expect(seen).toBe(false);
    await act(async () => vi.advanceTimersByTime(1));
    expect(seen).toBe(true);
  });

  it("標了不收回：完成後再更新中不變回未完成", async () => {
    const set = await mount(S({}));
    expect(seen).toBe(true);
    await set(S({ updating: true }));
    expect(seen).toBe(true);
  });

  it("讀失敗標，沒有資料也標", async () => {
    await mount(S({ hasData: false, stale: true }));
    expect(seen).toBe(true);
  });

  it("沒有資料也沒失敗：不標", async () => {
    await mount(S({ hasData: false }));
    await act(async () => vi.advanceTimersByTime(20_000));
    expect(seen).toBe(false);
  });

  it("更新中結束就清計時器：之後不會被上限標", async () => {
    const set = await mount(S({ updating: true }), 1000);
    expect(vi.getTimerCount()).toBe(1);
    await set(S({ hasData: false, updating: false }));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("卸載時清計時器", async () => {
    await mount(S({ updating: true }));
    expect(vi.getTimerCount()).toBe(1);
    for (const r of roots.splice(0)) {
      act(() => r.root.unmount());
      r.el.remove();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it("請求預算：計時器自己不引發任何請求", async () => {
    const fetcher = vi.fn();
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(fetcher);
    await mount(S({ updating: true }));
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(fetcher).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
