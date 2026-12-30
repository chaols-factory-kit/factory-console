// @vitest-environment jsdom
// 整個 App 的接線：每一頁的頁首都有 icon，瀏覽器的定時請求不增加。specs/outer-loop-entry 子任務 2。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import type { OuterStatus } from "../../shared/outer-loop.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const of = (text: string): OuterStatus => ({ ok: true, ran: true, badge: { tone: "queue", mark: null, text } });

let calls: string[] = [];
let outer: OuterStatus = of("甲");

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  width = 1280;
  calls = [];
  outer = of("甲");
  vi.stubGlobal("fetch", async (url: string) => {
    const u = String(url);
    calls.push(u);
    if (u === "/api/notify-watch?only=outer") return new Response(JSON.stringify({ now: info.now, outer }));
    if (u.startsWith("/api/notify-watch")) return new Response(JSON.stringify({ now: info.now, tasks: [], outer }));
    if (u.startsWith("/api/load")) {
      const events: LoadEvent[] = [
        { type: "ready", info, tasks: [] },
        { type: "relations", body: { status: "ok", relations: {} } },
      ];
      return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    }
    return new Response("找不到", { status: 404 });
  });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

async function mount(hash: string): Promise<HTMLElement> {
  window.history.replaceState(null, "", `/${hash}`);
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
  await advance(50);
  return host;
}

const label = (h: HTMLElement): string | null => h.querySelector("a[data-outer-badge]")?.getAttribute("aria-label") ?? null;

describe("整個 App", () => {
  for (const [w, hash] of [
    [1280, "#/update-log"],
    [1280, "#/done"],
    // 「更多」不放進來：它的「啟動外迴圈」本來就會在打開時讀一次 /api/outer-loop。
    [390, "#/m/new-task"],
    [390, "#/m/specs"],
  ] as const) {
    it(`${hash}：開頁就有 icon，10 秒內跟著變；60 秒內 notify-watch 不超過 7 次、outer-loop 0 次`, async () => {
      width = w;
      const host = await mount(hash);
      expect(label(host)).toBe("甲");
      outer = of("乙");
      await advance(10_000);
      expect(label(host)).toBe("乙");
      await advance(49_900);
      expect(calls.filter((c) => c.startsWith("/api/notify-watch")).length).toBeLessThanOrEqual(7);
      expect(calls.filter((c) => c === "/api/notify-watch?only=outer")).toHaveLength(1);
      expect(calls.filter((c) => c.startsWith("/api/outer-loop"))).toHaveLength(0);
    });
  }
});
