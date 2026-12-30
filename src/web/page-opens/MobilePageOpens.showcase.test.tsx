// @vitest-environment jsdom
// 展示版的手機沒有次數頁：「更多」沒有那一項，直接打網址畫「更多」，不讀次數（requirements.md 3.6）。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      matches: m ? 390 <= Number(m[1]) : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

describe("展示版", () => {
  it("直接打次數頁的網址畫「更多」，沒有入口，不讀次數", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, get: () => 390 });
    window.history.replaceState(null, "", "/#/m/page-opens");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      calls.push(path);
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      return new Response("沒有預備回應", { status: 404 });
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.querySelector('.m-more a[href="#/m/new-task"]')).not.toBeNull();
    });
    expect(host.textContent).not.toContain("每一頁被打開幾次");
    expect(host.querySelector('a[href="#/m/page-opens"]')).toBeNull();
    expect(calls).not.toContain("/api/usage/page-opens");
  });
});
