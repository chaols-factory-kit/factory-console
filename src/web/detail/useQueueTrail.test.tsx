// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueTrail } from "../../shared/queue.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useQueueTrail } from "./useQueueTrail.ts";

let urls: string[] = [];
let reply: () => Promise<unknown> = async () => ({ ok: true, status: 200, json: async () => ({ status: "ok", events: [], enqueued: 0, removed: 0 }) });

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  reply = async () => ({ ok: true, status: 200, json: async () => ({ status: "ok", events: [], enqueued: 0, removed: 0 }) });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return reply();
    }),
  );
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let latest: ReturnType<typeof useQueueTrail> = { phase: "loading" };
function Probe({ n }: { n: number }): ReactNode {
  latest = useQueueTrail(n);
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

describe("useQueueTrail", () => {
  it("開的時候讀一次，過再久也不輪詢", async () => {
    await mount(7);
    expect(urls).toEqual(["/api/tasks/7/queue"]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(urls).toHaveLength(1);
    expect(latest.phase).toBe("loaded");
  });

  it("網路錯：變成 unreadable 與原因，不丟錯", async () => {
    reply = async () => {
      throw new Error("斷線");
    };
    await mount(7);
    expect(latest).toEqual({ phase: "loaded", trail: { status: "unreadable", reason: "斷線" } });
  });

  it("HTTP 錯與讀不懂的回應都是 unreadable", async () => {
    reply = async () => ({ ok: false, status: 502, json: async () => ({}) });
    await mount(7);
    expect(latest).toEqual({ phase: "loaded", trail: { status: "unreadable", reason: "HTTP 502" } });
    reply = async () => ({ ok: true, status: 200, json: async () => ({ hello: 1 }) });
    await mount(8);
    expect((latest as { trail: QueueTrail }).trail).toEqual({ status: "unreadable", reason: "回應讀不懂" });
  });

  it("換任務重讀一次；新的那一筆沒回來之前是 loading", async () => {
    const rerender = await mount(7);
    let release: () => void = () => {};
    reply = () => new Promise((r) => (release = () => r({ ok: true, status: 200, json: async () => ({ status: "ok", events: [], enqueued: 0, removed: 0 }) })));
    await rerender(8);
    expect(latest.phase).toBe("loading");
    expect(urls).toEqual(["/api/tasks/7/queue", "/api/tasks/8/queue"]);
    await act(async () => {
      release();
    });
    expect(latest.phase).toBe("loaded");
  });
});
