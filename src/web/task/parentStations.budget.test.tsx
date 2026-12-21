// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, StandingRuns, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 主任務換實作、審查、驗證三站：fetch 是 0，/api/poll 仍只有一個（specs/parent-station-subtasks 4.2）。

const P = 7;
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

const stationsOf = (current: string) =>
  (["分辨", "規格"] as const).map((station) => ({
    station,
    visited: true,
    current: station === current,
    skill: "",
    label_events: [],
    comments: [],
    dispatch: null,
    trace: null,
  }));

const parent = {
  number: P,
  title: "主任務",
  body: "",
  state: "open",
  status_labels: [],
  kind_labels: [],
  line: { current: "規格", stations: stationsOf("規格"), edges: [], waiting: [], unknown_labels: [] },
  label_events: [],
  place: { box: "規格", state: "queued", since: "2026-01-01T00:00:00Z", awaiting_children: true },
  pulls: [],
  severity: { level: null, labels: [], conflict: false },
} as unknown as Task;
const kid = (n: number, title: string): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { current: "實作", stations: stationsOf("規格"), edges: [], waiting: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T03:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;
const tasks = [parent, kid(8, "主任務 第 1 塊：甲"), kid(9, "主任務 第 2 塊：乙")];
const relationsBody = {
  status: "ok" as const,
  relations: {
    [P]: { status: "ok" as const, parent: null, children: [8, 9], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] },
  },
};
const runs: StandingRuns = { ok: true, runs: [], typical: {} };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: relationsBody },
];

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  window.location.hash = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

describe("主任務三站的請求預算", () => {
  it("換實作、審查、驗證：同一份清單，換站之後沒有新請求，/api/poll 只有一個", async () => {
    window.location.hash = `#/task/${P}/subtasks`;
    const counts: Record<string, number> = {};
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = pathOf(String(input));
      counts[path] = (counts[path] ?? 0) + 1;
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      if (path === "/api/poll") {
        const body: PollResponse = { now: info.now, tasks, gaps: [] };
        return new Response(JSON.stringify(body));
      }
      if (path === "/api/standing/runs") return new Response(JSON.stringify(runs));
      return new Response("沒有預備回應", { status: 404 });
    });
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
    const listHtml = (): string => document.querySelector('[data-block="subtask-list"]')?.innerHTML ?? "";
    const first = listHtml();
    expect(first, "子任務沒有畫出清單").toContain("#/task/8");
    const before = Object.values(counts).reduce((a, b) => a + b, 0);
    const stepTab = (key: string): HTMLElement => {
      const tab = document.querySelector<HTMLElement>(`[role="tab"][data-step="${key}"]`);
      expect(tab, `找不到步驟「${key}」`).toBeTruthy();
      return tab!;
    };
    // 主任務沒有實作、審查、驗證，三站都是「子任務」那一格：離開再回來，清單相同、沒有新請求。
    for (const key of ["body", "subtasks", "triage", "subtasks"]) {
      await act(async () => stepTab(key).click());
    }
    expect(listHtml(), "回到子任務的清單不同").toBe(first);
    const after = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(after - before, JSON.stringify(counts)).toBe(0);
    expect(counts["/api/poll"] ?? 0).toBeLessThanOrEqual(1);
  });
});
