// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContainersResult, ContainerView } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useContainers } from "./useContainers.ts";

const view = (name: string, state: ContainerView["state"] = "running"): ContainerView => ({
  name,
  skill: "fac-implement",
  station: "實作",
  state,
  started_at: null,
  elapsed_s: null,
  log: { status: "ok", lines: [], total: 0, total_exceeds: false },
});
const ok = (...cs: ContainerView[]): ContainersResult => ({ status: "ok", containers: cs });

let responses: (() => Promise<unknown>)[] = [];
let urls: string[] = [];
let fallback: ContainersResult = ok();

function reply(r: ContainersResult | Error): () => Promise<unknown> {
  return async () => {
    if (r instanceof Error) throw r;
    return { ok: true, status: 200, json: async () => r };
  };
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  responses = [];
  urls = [];
  fallback = ok();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const next = responses.shift();
      return next ? next() : { ok: true, status: 200, json: async () => fallback };
    }),
  );
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let latest: ReturnType<typeof useContainers> = { phase: "loading" };
function Probe({ n }: { n: number }): ReactNode {
  latest = useContainers(n);
  return null;
}
async function mount(n: number): Promise<(n: number) => Promise<void>> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Probe n={n} />);
  });
  return async (m) => {
    await act(async () => {
      root.render(<Probe n={m} />);
    });
  };
}
const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const names = (): string[] =>
  latest.phase === "loaded" && latest.result.status === "ok" ? latest.result.containers.map((c) => c.name) : [];

describe("useContainers：輪詢（R3.3、R3.4）", () => {
  it("第一次回應之前是 loading；請求只帶任務編號", async () => {
    let release: () => void = () => {};
    responses.push(
      () =>
        new Promise((res) => {
          release = () => res({ ok: true, status: 200, json: async () => ok() });
        }),
    );
    await mount(59);
    expect(latest.phase).toBe("loading");
    expect(urls).toEqual(["/api/tasks/59/containers"]);
    await act(async () => {
      release();
    });
    expect(latest.phase).toBe("loaded");
  });

  it("有跑中的：每 3 秒再讀", async () => {
    fallback = ok(view("a"));
    await mount(59);
    expect(urls).toHaveLength(1);
    await advance(2999);
    expect(urls).toHaveLength(1);
    await advance(1);
    expect(urls).toHaveLength(2);
    await advance(3000);
    expect(urls).toHaveLength(3);
  });

  it("沒有跑中的：每 10 秒再讀", async () => {
    fallback = ok();
    await mount(59);
    await advance(3000);
    expect(urls).toHaveLength(1);
    await advance(7000);
    expect(urls).toHaveLength(2);
    await advance(10000);
    expect(urls).toHaveLength(3);
  });

  it("只剩失敗的容器也是 10 秒", async () => {
    fallback = ok(view("a", "failed"));
    await mount(59);
    await advance(9999);
    expect(urls).toHaveLength(1);
    await advance(1);
    expect(urls).toHaveLength(2);
  });

  it("沒有容器時讀到新起來的跑中容器：畫面自己出現，之後改成 3 秒", async () => {
    responses.push(reply(ok()));
    fallback = ok(view("fac-new"));
    await mount(59);
    expect(names()).toEqual([]);
    await advance(10000);
    expect(names()).toEqual(["fac-new"]);
    await advance(3000);
    expect(urls).toHaveLength(3);
  });

  it("跑中的結束之後改回 10 秒", async () => {
    responses.push(reply(ok(view("a"))));
    fallback = ok();
    await mount(59);
    await advance(3000);
    expect(urls).toHaveLength(2);
    expect(names()).toEqual([]);
    await advance(3000);
    expect(urls).toHaveLength(2);
    await advance(7000);
    expect(urls).toHaveLength(3);
  });

  it("卸載後不再有請求，也沒有留下計時器", async () => {
    fallback = ok(view("a"));
    await mount(59);
    expect(urls).toHaveLength(1);
    expect(cleanupTestRoots()).toBe(0);
    await advance(30000);
    expect(urls).toHaveLength(1);
  });
});

describe("useContainers：分頁看不見就停（notify-split-read R4.3、R4.4）", () => {
  const setVisibility = (state: string): void => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  };
  const flip = async (state: string): Promise<void> => {
    setVisibility(state);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  afterEach(() => {
    delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  });

  it("看不見：讀完不排下一次，過多個間隔請求次數不增加", async () => {
    fallback = ok(view("a"));
    await mount(59);
    expect(urls).toHaveLength(1);
    await flip("hidden");
    await advance(60000);
    expect(urls).toHaveLength(1);
  });

  it("一開始就看不見：讀一次就停", async () => {
    setVisibility("hidden");
    fallback = ok(view("a"));
    await mount(59);
    expect(urls).toHaveLength(1);
    await advance(60000);
    expect(urls).toHaveLength(1);
  });

  it("變回看得見：立刻多讀一次，之後照 3 秒", async () => {
    fallback = ok(view("a"));
    await mount(59);
    await flip("hidden");
    await advance(60000);
    await flip("visible");
    expect(urls).toHaveLength(2);
    await advance(2999);
    expect(urls).toHaveLength(2);
    await advance(1);
    expect(urls).toHaveLength(3);
  });

  it("變回看得見之後沒有跑中的：照 10 秒", async () => {
    fallback = ok();
    await mount(59);
    await flip("hidden");
    await flip("visible");
    expect(urls).toHaveLength(2);
    await advance(9999);
    expect(urls).toHaveLength(2);
    await advance(1);
    expect(urls).toHaveLength(3);
  });

  it("切走時進行中的請求讀完，之後不排下一次", async () => {
    let release: () => void = () => {};
    responses.push(
      () =>
        new Promise((res) => {
          release = () => res({ ok: true, status: 200, json: async () => ok(view("a")) });
        }),
    );
    await mount(59);
    await flip("hidden");
    await act(async () => {
      release();
    });
    expect(names()).toEqual(["a"]);
    await advance(60000);
    expect(urls).toHaveLength(1);
  });

  it("切走又切回、請求還在進行：不重發", async () => {
    let release: () => void = () => {};
    responses.push(
      () =>
        new Promise((res) => {
          release = () => res({ ok: true, status: 200, json: async () => ok(view("a")) });
        }),
    );
    await mount(59);
    await flip("hidden");
    await flip("visible");
    expect(urls).toHaveLength(1);
    await act(async () => {
      release();
    });
    await advance(3000);
    expect(urls).toHaveLength(2);
  });

  it("展示版沒有這份資料：切回來也不再讀", async () => {
    responses.push(async () => ({ ok: false, status: 404, json: async () => ({ removed: "展示版不提供" }) }));
    await mount(59);
    expect(latest.phase).toBe("removed");
    const before = urls.length;
    await flip("hidden");
    await flip("visible");
    expect(urls).toHaveLength(before);
  });
});

describe("useContainers：失敗與換任務（R5.7、R5.8、R6.3）", () => {
  it("輪詢失敗：舊畫面還在，標出讀不到，沒有變成沒有容器", async () => {
    responses.push(reply(ok(view("a"))), reply(new Error("boom")));
    await mount(59);
    await advance(3000);
    expect(latest).toMatchObject({ phase: "loaded", stale: expect.stringContaining("boom") });
    expect(names()).toEqual(["a"]);
  });

  it("失敗之後讀到了：標記清掉", async () => {
    responses.push(reply(ok(view("a"))), reply(new Error("boom")));
    fallback = ok(view("a"));
    await mount(59);
    await advance(3000);
    await advance(10000);
    expect(latest).toMatchObject({ phase: "loaded", stale: null });
  });

  it("第一次就失敗：畫面是讀不到，不是沒有容器", async () => {
    responses.push(reply(new Error("boom")));
    await mount(59);
    expect(latest).toMatchObject({ phase: "loaded", result: { status: "unreadable" } });
  });

  it("HTTP 不是 2xx 當失敗", async () => {
    responses.push(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    await mount(59);
    expect(latest).toMatchObject({ phase: "loaded", result: { status: "unreadable", reason: expect.stringContaining("500") } });
  });

  it("換任務：舊任務晚到的回應不進畫面", async () => {
    let releaseOld: () => void = () => {};
    responses.push(
      () =>
        new Promise((res) => {
          releaseOld = () => res({ ok: true, status: 200, json: async () => ok(view("old")) });
        }),
    );
    fallback = ok(view("new"));
    const rerender = await mount(59);
    await rerender(60);
    expect(urls).toEqual(["/api/tasks/59/containers", "/api/tasks/60/containers"]);
    expect(names()).toEqual(["new"]);
    await act(async () => {
      releaseOld();
    });
    expect(names()).toEqual(["new"]);
  });

  it("換任務之後、新任務回應之前是 loading，不是舊任務的畫面", async () => {
    fallback = ok(view("old"));
    const rerender = await mount(59);
    expect(names()).toEqual(["old"]);
    responses.push(() => new Promise(() => {}));
    await rerender(60);
    expect(latest.phase).toBe("loading");
  });
});
