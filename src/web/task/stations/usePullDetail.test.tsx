// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { type PullDetailCache, type PullDetailState, usePullDetail } from "./usePullDetail.ts";

let urls: string[] = [];
const okBody = { pulls: [{ number: 1, status: "ok", body: "x", files: [], change_request: null }] };
let reply: () => Promise<unknown> = async () => ({ ok: true, status: 200, json: async () => okBody });

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  reply = async () => ({ ok: true, status: 200, json: async () => okBody });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(url), reply())));
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let latest: PullDetailState = { phase: "loading" };
function Probe({ n, cache }: { n: number; cache?: PullDetailCache }): ReactNode {
  latest = usePullDetail(n, cache);
  return null;
}
function mount(n: number, cache?: PullDetailCache) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (m: number) => {
    await act(async () => {
      root.render(<Probe n={m} {...(cache ? { cache } : {})} />);
    });
  };
  return { render, root, ready: render(n) };
}

describe("usePullDetail", () => {
  it("掛上讀一次，過再久也不輪詢", async () => {
    await mount(7).ready;
    expect(urls).toEqual(["/api/tasks/7/pull-detail"]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(urls).toHaveLength(1);
    expect(latest.phase).toBe("loaded");
  });

  it("網路錯與 HTTP 錯變成 failed 與原因", async () => {
    reply = async () => {
      throw new Error("斷線");
    };
    await mount(7).ready;
    expect(latest).toEqual({ phase: "failed", reason: "斷線" });
    reply = async () => ({ ok: false, status: 502, json: async () => ({}) });
    await mount(8).ready;
    expect(latest).toEqual({ phase: "failed", reason: "HTTP 502" });
    reply = async () => ({ ok: true, status: 200, json: async () => ({ hello: 1 }) });
    await mount(9).ready;
    expect(latest).toEqual({ phase: "failed", reason: "回應讀不懂" });
  });

  it("換任務才重讀；新的那一筆沒回來之前是 loading", async () => {
    const m = mount(7);
    await m.ready;
    let release: () => void = () => {};
    reply = () => new Promise((r) => (release = () => r({ ok: true, status: 200, json: async () => okBody })));
    await m.render(8);
    expect(latest.phase).toBe("loading");
    expect(urls).toEqual(["/api/tasks/7/pull-detail", "/api/tasks/8/pull-detail"]);
    await act(async () => {
      release();
    });
    expect(latest.phase).toBe("loaded");
    await m.render(8);
    expect(urls).toHaveLength(2);
  });

  it("卸載後晚到的回應丟掉，不寫進 cache", async () => {
    const cache: PullDetailCache = { current: null };
    let release: () => void = () => {};
    reply = () => new Promise((r) => (release = () => r({ ok: true, status: 200, json: async () => okBody })));
    const m = mount(7, cache);
    await m.ready;
    await act(async () => {
      m.root.unmount();
    });
    await act(async () => {
      release();
    });
    expect(cache.current).toBeNull();
  });

  it("帶 cache 重掛不重讀", async () => {
    const cache: PullDetailCache = { current: null };
    const first = mount(7, cache);
    await first.ready;
    await act(async () => {
      first.root.unmount();
    });
    await mount(7, cache).ready;
    expect(urls).toHaveLength(1);
    expect(latest.phase).toBe("loaded");
  });
});
