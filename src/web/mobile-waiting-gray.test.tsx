// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../shared/model.ts";
import { POLL_INTERVAL_MS } from "../shared/poll.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 手機待決定那一格灰掉：停在待決定頁時最後一筆被處理掉不跳走，離開之後才灰。請求數不比改之前多。

const POLL_PATH = "/api/poll";
// 沒灰掉時同一套操作量到的 /api/quota 次數（含一次換到已完成再回來）。灰掉不可以比它多。
const BASE_QUOTA = 9;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], unknown_labels: [], stations: [] },
    label_events: [],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

const loadEvents = (tasks: Task[]): LoadEvent[] => [
  { type: "ready", info, tasks },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

async function mount(hash: string, first: Task[], polled: Task[], drop = true): Promise<{ counts: Record<string, number>; step: (s: number) => Promise<void>; go: (h: string) => Promise<void> }> {
  const counts: Record<string, number> = {};
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = pathOf(String(input));
    counts[path] = (counts[path] ?? 0) + 1;
    if (path === "/api/load") return new Response(loadEvents(first).map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (path === POLL_PATH) {
      // 輪詢回來時，第一批的任務都被移走（deleted），清單就變成 0 筆。
      const body: PollResponse = {
        now: new Date(Date.parse(info.now) + (counts[POLL_PATH] ?? 0) * POLL_INTERVAL_MS).toISOString(),
        tasks: polled,
        gone: (drop ? first : []).map((t) => ({ number: t.number, result: "deleted" as const })),
        gaps: [],
      };
      return new Response(JSON.stringify(body));
    }
    return new Response("沒有預備回應", { status: 404 });
  });
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  return {
    counts,
    step: async (seconds) => {
      for (let s = 0; s < seconds; s++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
    },
    go: async (to) => {
      await act(async () => {
        window.location.hash = to;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        await vi.advanceTimersByTimeAsync(0);
      });
    },
  };
}

const waitingTab = (): HTMLAnchorElement => [...document.querySelectorAll<HTMLAnchorElement>(".m-tabs a")].find((a) => a.textContent?.includes("待決定"))!;

describe("手機待決定灰掉：正在看待決定頁", () => {
  it("在待決定頁，輪詢後變 0 筆：不換頁、那一格不灰；離開到產線後那一格灰", async () => {
    const h = await mount("#/m", [task(7)], []);
    expect(waitingTab().hasAttribute("aria-disabled")).toBe(false);
    await h.step(12);
    expect(window.location.hash).toBe("#/m");
    expect(waitingTab().hasAttribute("aria-disabled")).toBe(false);
    // 待決定頁 0 筆：仍寫出空狀態
    expect(document.body.textContent).toContain("沒有任務");
    await h.go("#/m/line");
    expect(waitingTab().getAttribute("aria-disabled")).toBe("true");
  });

  it("在產線頁，輪詢後變 0 筆：那一格灰；變回有筆數就不灰", async () => {
    const h = await mount("#/m/line", [task(7)], []);
    expect(waitingTab().hasAttribute("aria-disabled")).toBe(false);
    await h.step(12);
    expect(waitingTab().getAttribute("aria-disabled")).toBe("true");
  });
});

describe("手機待決定灰掉：請求預算", () => {
  // 同一套操作：20 秒、換到已完成再回產線、再 40 秒。
  async function run(drop: boolean): Promise<Record<string, number>> {
    const h = await mount("#/m/line", [task(7)], [], drop);
    await h.step(20);
    expect(waitingTab().hasAttribute("aria-disabled")).toBe(drop);
    await h.go("#/m/done");
    await h.go("#/m/line");
    await h.step(40);
    return h.counts;
  }

  it("灰掉與換頁前後，/api/load 一次、/api/poll 與 /api/quota 的次數不超過寫死的上限", async () => {
    const counts = await run(true);
    expect(counts["/api/load"] ?? 0, JSON.stringify(counts)).toBe(1);
    expect(counts[POLL_PATH] ?? 0, JSON.stringify(counts)).toBeLessThanOrEqual(7);
    expect(counts["/api/quota"] ?? 0, JSON.stringify(counts)).toBeLessThanOrEqual(BASE_QUOTA);
  });

  it("沒灰掉的同一套操作：量出 BASE_QUOTA 的基準", async () => {
    const counts = await run(false);
    expect(counts["/api/load"] ?? 0, JSON.stringify(counts)).toBe(1);
    expect(counts[POLL_PATH] ?? 0, JSON.stringify(counts)).toBeLessThanOrEqual(7);
    expect(counts["/api/quota"] ?? 0, JSON.stringify(counts)).toBeLessThanOrEqual(BASE_QUOTA);
  });
});
