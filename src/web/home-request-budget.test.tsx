// @vitest-environment jsdom
import { act, useEffect, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, StandingRuns, Task } from "../shared/model.ts";
import { POLL_INTERVAL_MS } from "../shared/poll.ts";
import { App } from "./App.tsx";
import { useClock } from "./poll/clock.ts";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 首頁在假時間下跑 30 秒，每支 API 被打幾次，對預算。
// 預算：每支路徑不超過同一段時間 /api/poll 的次數加 1。/api/poll 自己也套。

const POLL_PATH = "/api/poll";
const HOME_SECONDS = 30;
const PROBE_SECONDS = 12;

export interface Over {
  path: string;
  count: number;
  budget: number;
}

export function overBudget(counts: Record<string, number>): Over[] {
  const budget = (counts[POLL_PATH] ?? 0) + 1;
  return Object.entries(counts)
    .filter(([, count]) => count > budget)
    .map(([path, count]) => ({ path, count, budget }));
}

const describeOver = (over: Over[]): string =>
  over.map((o) => `${o.path}：打了 ${o.count} 次，預算 ${o.budget} 次`).join("\n");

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
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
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
    line: { waiting: [], unknown_labels: [] },
    label_events: [],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

const tasks = [task(7), task(8)];
const runs: StandingRuns = { ok: true, runs: [], typical: {} };

const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

// 網址去掉查詢字串與 hash，只留路徑。
const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

// 預備回應：沒列在這裡的路徑回 404，照樣計次。
function prepared(path: string, pollNo: number): Response | null {
  if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
  if (path === POLL_PATH) {
    const body: PollResponse = { now: new Date(Date.parse(info.now) + pollNo * POLL_INTERVAL_MS).toISOString(), tasks, gaps: [] };
    return new Response(JSON.stringify(body));
  }
  if (path === "/api/standing/runs") return new Response(JSON.stringify(runs));
  return null;
}

// 掛 App（可再並排一個額外元件），一秒一步推進指定秒數，回傳每支路徑的次數。不連網路：fetch 全被取代。
async function runHome(seconds: number, extra?: ReactNode): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = pathOf(String(input));
    counts[path] = (counts[path] ?? 0) + 1;
    return prepared(path, counts[POLL_PATH] ?? 0) ?? new Response("沒有預備回應", { status: 404 });
  });
  const host = document.createElement("div");
  document.body.append(host);
  // 先掛上計時器記錄，再換假計時器；結束時兩邊各自還原。
  const root = createTestRoot(host);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
        {extra}
      </Providers>,
    );
  });
  // 讀取畫面走完。不算進推進的秒數。
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  for (let s = 0; s < seconds; s++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
  return counts;
}

describe("overBudget", () => {
  it("預算是 /api/poll 次數加 1，超過的列出路徑、次數、預算", () => {
    expect(overBudget({ "/api/poll": 2, "/api/a": 3, "/api/b": 4 })).toEqual([{ path: "/api/b", count: 4, budget: 3 }]);
  });
  it("/api/poll 自己也套", () => {
    expect(overBudget({ "/api/poll": 1 })).toEqual([]);
  });
  it("沒有 /api/poll 時預算是 1", () => {
    expect(overBudget({ "/api/a": 2 })).toEqual([{ path: "/api/a", count: 2, budget: 1 }]);
  });
});

describe("首頁 30 秒的請求預算", () => {
  it("每支 API 的次數都在預算內", async () => {
    const counts = await runHome(HOME_SECONDS);
    expect(counts[POLL_PATH] ?? 0, "30 秒內 /api/poll 一次都沒打，計次環境沒有跑起來").toBeGreaterThan(0);
    expect(counts[POLL_PATH] ?? 0, "30 秒內 /api/poll 超過 30 / 間隔 + 1 次").toBeLessThanOrEqual(
      (30 * 1000) / POLL_INTERVAL_MS + 1,
    );
    const path = "/api/standing/runs";
    expect(counts[path] ?? 0, `首頁沒有打 ${path}。全部次數：${JSON.stringify(counts)}`).toBeGreaterThanOrEqual(1);
    const over = overBudget(counts);
    expect(over, `超過預算的路徑：\n${describeOver(over)}\n全部次數：${JSON.stringify(counts)}`).toEqual([]);
  });
});

describe("ready-marker 上線之後的首頁預算", () => {
  it("首頁 main 有 data-ready，請求數仍不超過原本的上限", async () => {
    const counts = await runHome(HOME_SECONDS);
    expect(document.querySelector('main[data-ready="true"]'), "首頁讀完之後 main 沒有 data-ready").not.toBeNull();
    const over = overBudget(counts);
    expect(over, `超過預算的路徑：\n${describeOver(over)}\n全部次數：${JSON.stringify(counts)}`).toEqual([]);
  });
});

describe("失敗訊息", () => {
  it("預算被人為壓低時，含路徑與實際次數", () => {
    const path = "/api/standing/runs";
    const counts = { [POLL_PATH]: 3, [path]: 2 };
    const tight = overBudget({ ...counts, [POLL_PATH]: 0 });
    expect(tight.map((o) => o.path)).toContain(path);
    expect(describeOver(tight)).toContain(`${path}：打了 2 次，預算 1 次`);
  });
});

describe("分頁看不見的 30 秒", () => {
  it("/api/poll 是 0 次，通知兩支照常輪詢，其他每支 API 都不重複", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      let counting = false;
      const after: Record<string, number> = {};
      vi.stubGlobal("fetch", async (input: unknown) => {
        const path = pathOf(String(input));
        if (counting) after[path] = (after[path] ?? 0) + 1;
        return prepared(path, 0) ?? new Response("沒有預備回應", { status: 404 });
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
      // 打開時的讀取不算；從這裡起記次。
      counting = true;
      for (let s = 0; s < HOME_SECONDS; s++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      const detail = `看不見的 30 秒內打了：${JSON.stringify(after)}`;
      expect(after[POLL_PATH] ?? 0, detail).toBe(0);
      // 其他路徑是首頁一次性的讀取，不是輪詢：照既有預算，不重複。
      // 通知觀察者與鈴鐺筆數不看分頁看不見，照常每 10 秒一次：30 秒最多 3 次，至少 1 次。
      for (const path of ["/api/notify-watch", "/api/notifications"]) {
        expect(after[path] ?? 0, detail).toBeGreaterThanOrEqual(1);
        expect(after[path] ?? 0, detail).toBeLessThanOrEqual((HOME_SECONDS * 1000) / POLL_INTERVAL_MS);
        delete after[path];
      }
      expect(overBudget(after), detail).toEqual([]);
    } finally {
      delete (document as unknown as { visibilityState?: unknown }).visibilityState;
    }
  });
});

// 故意違規：以每秒變的時間值當依賴去發請求。
function ProbePerSecond(): null {
  const now = useClock("2026-01-01T00:00:00Z", true, 1);
  useEffect(() => {
    void fetch("/api/probe");
  }, [now]);
  return null;
}

describe("故意違規的對照", () => {
  it("每秒發一次請求的元件，同一套計次與預算判斷結果是超標", async () => {
    const counts = await runHome(PROBE_SECONDS, <ProbePerSecond />);
    const over = overBudget(counts);
    expect(over.map((o) => o.path)).toContain("/api/probe");
  });
});
