// @vitest-environment jsdom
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
  window.matchMedia = ((query: string) => ({
    matches: /^\(max-width:\s*639\.98px\)$/.test(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

describe("展示版", () => {
  it("手機頂端沒有這一格", async () => {
    const events: LoadEvent[] = [
      { type: "ready", info, tasks: [] },
      { type: "relations", body: { status: "ok", relations: {} } },
    ];
    vi.stubGlobal("fetch", async () => new Response(events.map((e) => `${JSON.stringify(e)}\n`).join("")));
    window.location.hash = "#/m";
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(host.querySelector(".m-shell")).not.toBeNull();
    expect(host.querySelector('.m-header [data-top="live-age"]')).toBeNull();
  });
});
