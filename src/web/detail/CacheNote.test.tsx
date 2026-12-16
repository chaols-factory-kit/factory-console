// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { CacheNote } from "./CacheNote.tsx";
import { LegacyTaskPage as TaskPage } from "../task/LegacyTaskPage.tsx";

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

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const NOW = "2026-01-01T01:00:00Z";

function task(number: number, cachedAt?: string): Task {
  return {
    number,
    title: `範例：${number}`,
    body: "內文還在",
    state: "open",
    status_labels: [],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [], edges: [] },
    label_events: [],
    place: null,
    pulls: [],
    ...(cachedAt ? { cached_at: cachedAt } : {}),
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

const button = (host: HTMLElement): HTMLButtonElement | null =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === "更新") ?? null;

describe("CacheNote", () => {
  it("(a) cached_at 有值時有經過分鐘數與按鈕", async () => {
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} onReloaded={() => {}} />);
    expect(host.textContent).toContain("12 分鐘前更新");
    expect(host.textContent).not.toContain("快取．");
    expect(button(host)).not.toBeNull();
  });

  it("(a) 沒有 cached_at 時兩樣都不在", async () => {
    const host = await mount(<CacheNote task={task(5)} now={NOW} onReloaded={() => {}} />);
    expect(host.textContent).not.toContain("分鐘前更新");
    expect(button(host)).toBeNull();
  });

  it("(b)(c) 按下去只送一次那一筆的 refresh，204 之後重讀那一筆", async () => {
    const calls: { url: string; method: string }[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET" });
      if (init?.method === "POST") return new Response(null, { status: 204 });
      return new Response(JSON.stringify(task(5)), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const reloaded: Task[] = [];
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} onReloaded={(t) => reloaded.push(t)} />);
    await act(async () => {
      button(host)?.click();
    });
    expect(calls).toEqual([
      { url: "/api/tasks/5/refresh", method: "POST" },
      { url: "/api/tasks/5", method: "GET" },
    ]);
    expect(reloaded.map((t) => t.number)).toEqual([5]);
  });

  it("(d) refresh 回非 2xx 時顯示失敗與原文，標示還在，沒有重讀", async () => {
    const fetchMock = vi.fn(async () => new Response("讀取失敗：GitHub 掛了", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const reloaded: Task[] = [];
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} onReloaded={(t) => reloaded.push(t)} />);
    await act(async () => {
      button(host)?.click();
    });
    expect(host.textContent).toContain("失敗");
    expect(host.textContent).toContain("讀取失敗：GitHub 掛了");
    expect(host.textContent).toContain("12 分鐘前更新");
    expect(button(host)).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reloaded).toEqual([]);
  });

  it("重讀失敗時也顯示失敗與原文，標示還在", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? new Response(null, { status: 204 }) : new Response("壞了", { status: 502 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} onReloaded={() => {}} />);
    await act(async () => {
      button(host)?.click();
    });
    expect(host.textContent).toContain("壞了");
    expect(host.textContent).toContain("12 分鐘前更新");
  });
});

describe("任務頁的快取標示", () => {
  it("重讀成功後換成新的那一筆，標示消失；失敗時內文還在", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ ...task(5), body: "新內文" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const host = await mount(<TaskPage number={5} raw="5" tasks={[task(5, "2026-01-01T00:48:00Z"), task(6)]} now={NOW} initialTab="task" />);
    expect(host.textContent).toContain("12 分鐘前更新");
    expect(host.textContent).toContain("內文還在");
    await act(async () => {
      button(host)?.click();
    });
    expect(host.textContent).not.toContain("分鐘前更新");
    expect(button(host)).toBeNull();
    expect(host.textContent).toContain("新內文");
  });
});
