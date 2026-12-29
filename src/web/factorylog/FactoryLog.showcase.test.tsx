// @vitest-environment jsdom
// 展示版不收外迴圈紀錄：沒有入口，直接打網址畫更新日誌，不讀帳本。outer-loop-log 6.5。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { resetViewState } from "../updatelog/viewState.ts";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

let width = 1280;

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
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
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
  resetViewState();
});

const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

describe("展示版", () => {
  it.each([
    ["電腦", 1280, "#/outer-loop-log"],
    ["手機", 390, "#/m/outer-loop-log"],
  ])("%s：直接打網址畫更新日誌，沒有入口，不讀帳本", async (_name, w, hash) => {
    width = w;
    Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
    window.history.replaceState(null, "", `/${hash}`);
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      calls.push(path);
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      if (path === "/api/update-log") return new Response(JSON.stringify({ items: [], built_at: info.now, refreshing: false, refresh_error: null }));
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
      expect(host.textContent).toContain("還沒有更新");
    });
    expect(host.textContent).not.toContain("外迴圈紀錄");
    expect(host.querySelector('a[href$="outer-loop-log"]')).toBeNull();
    expect(calls).not.toContain("/api/factory-log");
  });
});
