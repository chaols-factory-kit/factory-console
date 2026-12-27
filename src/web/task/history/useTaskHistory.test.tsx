// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { type HistoryCounts, type HistoryState, useTaskHistory } from "./useTaskHistory.ts";

let urls: string[] = [];
const body = { entries: [{ at: "2026-12-01T00:00:00Z", source: "status", text: "x", raw: { event: "labeled" } }], failed: [] };

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => body })),
  );
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let latest: HistoryState = { phase: "loading" };
function Probe({ n, counts, enabled }: { n: number; counts: HistoryCounts; enabled?: boolean }): ReactNode {
  latest = useTaskHistory(n, counts, enabled);
  return null;
}
function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (n: number, counts: HistoryCounts, enabled?: boolean) => {
    await act(async () => {
      root.render(<Probe n={n} counts={{ ...counts }} {...(enabled === undefined ? {} : { enabled })} />);
    });
  };
  return { render };
}
const C = { labels: 3, pulls: 1, comments: 2 };

describe("useTaskHistory", () => {
  it("掛載讀一次", async () => {
    const { render } = mount();
    await render(7, C);
    expect(urls).toEqual(["/api/tasks/7/history"]);
    expect(latest.phase).toBe("loaded");
  });

  it("輪詢帶來沒有變化的任務（新物件、同樣的數量）不再讀", async () => {
    const { render } = mount();
    await render(7, C);
    await render(7, C);
    await render(7, C);
    expect(urls).toHaveLength(1);
  });

  it("標籤數、PR 數、留言數任一個變了再讀一次", async () => {
    const { render } = mount();
    await render(7, C);
    await render(7, { ...C, labels: 4 });
    expect(urls).toHaveLength(2);
    await render(7, { ...C, labels: 4, pulls: 2 });
    expect(urls).toHaveLength(3);
    await render(7, { ...C, labels: 4, pulls: 2, comments: 9 });
    expect(urls).toHaveLength(4);
  });

  it("請求預算：假時鐘走 60 秒，/history 不超過 1 次", async () => {
    const { render } = mount();
    await render(7, C);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(urls.length).toBeLessThanOrEqual(1);
  });

  it("換任務才再讀，而且換任務的當下不顯示上一筆的結果", async () => {
    const { render } = mount();
    await render(7, C);
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    await render(8, C);
    expect(latest.phase).toBe("loading");
  });

  it("enabled 是 false 不發請求，打開才讀；關掉再打開、數量沒變不重讀", async () => {
    const { render } = mount();
    await render(7, C, false);
    expect(urls).toHaveLength(0);
    expect(latest.phase).toBe("loading");
    await render(7, C, true);
    expect(urls).toHaveLength(1);
    await render(7, C, false);
    expect(latest.phase).toBe("loaded");
    await render(7, C, true);
    expect(urls).toHaveLength(1);
  });

  it("關著的時候數量變了不讀，打開才讀一次", async () => {
    const { render } = mount();
    await render(7, C);
    await render(7, { ...C, comments: 5 }, false);
    expect(urls).toHaveLength(1);
    await render(7, { ...C, comments: 5 }, true);
    expect(urls).toHaveLength(2);
  });

  it("讀到一半關掉，晚到的回應照樣收下", async () => {
    let done: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string) => (urls.push(url), new Promise((r) => (done = r)))));
    const { render } = mount();
    await render(7, C, true);
    await render(7, C, false);
    await act(async () => done({ ok: true, status: 200, json: async () => body }));
    expect(latest.phase).toBe("loaded");
    await render(7, C, true);
    expect(urls).toHaveLength(1);
  });

  it("讀不到：failed 帶原因", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 502, json: async () => ({}) })));
    const { render } = mount();
    await render(7, C);
    expect(latest).toMatchObject({ phase: "failed", reason: "HTTP 502" });
  });
});
