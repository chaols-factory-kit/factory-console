// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachinesResponse } from "../../shared/machines.ts";
import { fetchMachines, machinesUrl } from "./api.ts";
import { MachinesProvider, useMachinesContext } from "./MachinesContext.tsx";
import { useMachines } from "./useMachines.ts";

const data = (running: number): MachinesResponse => ({
  machines: [
    { key: "main", label: "主機", state: "ok", slots: 4, running, last_seen: null, stale: false, cpu: null, memory: null },
  ],
  tasks: [],
});

describe("machinesUrl", () => {
  it("只帶小寫字母與連字號的 seed-machines", () => {
    expect(machinesUrl("?seed-machines=three-lost")).toBe("/api/machines?seed-machines=three-lost");
    expect(machinesUrl("?seed-machines=TWO")).toBe("/api/machines");
    expect(machinesUrl("?seed-machines=../x")).toBe("/api/machines");
    expect(machinesUrl("?seed-machines=two%26a%3D1")).toBe("/api/machines");
    expect(machinesUrl("")).toBe("/api/machines");
  });
});

describe("fetchMachines", () => {
  const res = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body }) as Response) as typeof fetch;

  it("讀得到回內容", async () => {
    expect(await fetchMachines({ fetch: res(data(2)), search: "" })).toEqual(data(2));
  });

  it("失敗、讀不懂回 null", async () => {
    expect(await fetchMachines({ fetch: res(data(2), false), search: "" })).toBeNull();
    expect(await fetchMachines({ fetch: res({ removed: "x" }), search: "" })).toBeNull();
    expect(await fetchMachines({ fetch: res({ machines: [] }), search: "" })).toBeNull();
    expect(await fetchMachines({ fetch: res(null), search: "" })).toBeNull();
    expect(await fetchMachines({ fetch: (async () => Promise.reject(new Error("x"))) as typeof fetch, search: "" })).toBeNull();
  });
});

describe("useMachines", () => {
  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  let root: Root | undefined;
  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.useRealTimers();
  });

  function mount(replies: (MachinesResponse | null)[]) {
    let state: MachinesResponse | null = null;
    let seen: MachinesResponse | null = null;
    let renders = 0;
    const fetcher = vi.fn(async () => replies[Math.min(fetcher.mock.calls.length - 1, replies.length - 1)] ?? null);
    function Child() {
      seen = useMachinesContext();
      return null;
    }
    function Probe({ tick, active }: { tick: number; active: boolean }) {
      state = useMachines(tick, active, fetcher as typeof fetchMachines);
      renders += 1;
      return (
        <MachinesProvider value={state}>
          <Child />
        </MachinesProvider>
      );
    }
    root = createRoot(document.createElement("div"));
    const render = async (tick: number, active = true) => {
      await act(async () => {
        root?.render(<Probe tick={tick} active={active} />);
      });
    };
    return { render, fetcher, get: () => state, context: () => seen, renders: () => renders };
  }

  it("tick 不變不重讀，變一次讀一次，沒有自己的計時器", async () => {
    vi.useFakeTimers();
    const m = mount([data(1), data(2)]);
    await m.render(0);
    await m.render(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(m.fetcher).toHaveBeenCalledTimes(1);
    await m.render(1);
    expect(m.fetcher).toHaveBeenCalledTimes(2);
    expect(m.get()).toEqual(data(2));
    expect(m.context()).toEqual(data(2));
  });

  it("還沒 active 不讀", async () => {
    const m = mount([data(1)]);
    await m.render(0, false);
    expect(m.fetcher).not.toHaveBeenCalled();
    expect(m.get()).toBeNull();
  });

  it("讀失敗保留上一次的結果", async () => {
    const m = mount([data(1), null]);
    await m.render(0);
    await m.render(1);
    expect(m.get()).toEqual(data(1));
  });

  it("從沒讀到過是 null", async () => {
    const m = mount([null]);
    await m.render(0);
    await m.render(1);
    expect(m.get()).toBeNull();
  });

  it("內容沒變就不多畫一次", async () => {
    const m = mount([data(1), data(1)]);
    await m.render(0);
    const before = m.renders();
    await m.render(1);
    expect(m.renders()).toBe(before + 1);
  });
});
