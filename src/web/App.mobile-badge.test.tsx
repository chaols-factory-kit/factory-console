// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, GateSettings, LoadEvent, Task } from "../shared/model.ts";
import { clearQueuedLocal, markQueuedLocal } from "./actions/queuedLocal.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 手機底部「待決定」泡泡：只算親自決定，不重讀的頁也跟著背景讀取。見 specs/mobile-badge-refresh。

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
  preset: "custom",
  parallel: null,
  legacy: null,
  factory_sha: "",
  always_stop: [],
  saveable: true,
} as unknown as GateSettings;

const base = (n: number): Record<string, unknown> => ({
  number: n,
  title: `任務 ${n}`,
  body: "",
  state: "open",
  status_labels: [],
  gate_labels: [],
  kind_labels: [],
  label_events: [],
  pulls: [],
  severity: { level: null, labels: [], conflict: false },
});
const item = (cell: string): Record<string, unknown> => ({ kind: "other", text: "看", cell });
const waiting = (n: number, cell: string, extra: Record<string, unknown> = {}): Task =>
  ({
    ...base(n),
    status_labels: ["fac-evidence"],
    line: { waiting: ["看"], waiting_items: [item(cell)], stations: [] },
    place: { box: "驗證關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    ...extra,
  }) as unknown as Task;
// 三種各一筆：親自決定（tasks 那一格停）、待開工（先放著）、自動決定（verify 那一格自動）。
const owner = (n: number): Task => waiting(n, "tasks");
const auto = (n: number): Task => waiting(n, "verify");
const parked = (n: number): Task =>
  waiting(n, "tasks", { status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。\n內文" });

let width = 390;
let opened: Task[] = [];
let watched: Task[] = [];
let watchFails = false;
let calls: string[] = [];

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

let loadFails = false;
beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  width = 390;
  opened = [];
  watched = [];
  watchFails = false;
  loadFails = false;
  calls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    const u = String(url);
    if (u.startsWith("/api/notify-watch")) {
      if (watchFails) return new Response("x", { status: 502 });
      return new Response(JSON.stringify({ now: "2026-01-01T00:00:30Z", tasks: watched }));
    }
    if (u.startsWith("/api/settings")) return new Response(JSON.stringify(settings));
    if (u.startsWith("/api/poll")) return new Response("x", { status: 502 });
    const events: LoadEvent[] = loadFails
      ? [{ type: "ready", info, tasks: [] }]
      : [
          { type: "ready", info, tasks: opened },
          { type: "relations", body: { status: "ok", relations: {} } },
        ];
    return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
  });
});

afterEach(() => {
  clearQueuedLocal();
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(hash: string): Promise<HTMLElement> {
  window.location.hash = hash;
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
const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const badge = (h: HTMLElement): string | null => h.querySelector(".m-badge")?.textContent ?? null;

describe("手機泡泡只算親自決定", () => {
  it("待決定頁：親自、待開工、自動都有，泡泡只算親自決定", async () => {
    opened = [owner(1), owner(2), parked(3), auto(4)];
    watched = opened;
    const host = await mount("#/m");
    expect(badge(host)).toBe("2");
  });

  it("沒有親自決定的：不畫泡泡", async () => {
    opened = [parked(3), auto(4)];
    watched = opened;
    const host = await mount("#/m");
    expect(badge(host)).toBeNull();
  });
});

describe("不重讀的手機頁跟著背景讀取", () => {
  for (const hash of ["#/m/done", "#/m/more", "#/m/specs", "#/m/new-task", "#/m/dispatch", "#/m/task/1"]) {
    it(`${hash}：背景讀到多一筆親自決定，泡泡加一；多一筆待開工與自動決定不變`, async () => {
      opened = [owner(1), parked(3)];
      watched = opened;
      const host = await mount(hash);
      expect(badge(host)).toBe("1");
      const main = host.querySelector(".m-main");
      watched = [owner(1), owner(2), parked(3), parked(5), auto(4)];
      await advance(10_000);
      expect(badge(host)).toBe("2");
      expect(host.querySelector(".m-main")).toBe(main);
    });
  }

  it("背景某一次失敗：維持上一次；下一輪成功再更新", async () => {
    opened = [owner(1)];
    watched = [owner(1), owner(2)];
    const host = await mount("#/m/done");
    await advance(10_000);
    expect(badge(host)).toBe("2");
    watchFails = true;
    watched = [owner(1), owner(2), owner(3)];
    await advance(10_000);
    expect(badge(host)).toBe("2");
    watchFails = false;
    await advance(10_000);
    expect(badge(host)).toBe("3");
  });

  it("tasks 那一類讀取失敗：不畫泡泡，不是 0", async () => {
    loadFails = true;
    const host = await mount("#/m/done");
    expect(badge(host)).toBeNull();
    expect(host.querySelector(".m-tabs")).not.toBeNull();
  });

  it("送進合併佇列之後泡泡立刻反映，不等下一次讀取", async () => {
    const withPull = (n: number): Task =>
      ({ ...owner(n), pulls: [{ number: 900 + n, state: "open", queue: null }] }) as unknown as Task;
    opened = [withPull(1), owner(2)];
    watched = opened;
    const host = await mount("#/m/done");
    expect(badge(host)).toBe("2");
    const watchCalls = calls.filter((c) => c.startsWith("/api/notify-watch")).length;
    await act(async () => {
      markQueuedLocal(901, 1);
    });
    // decisionQueue 不看 PR 的 queue，所以數字不變：與待決定頁同一個算法。
    // 鎖的是：送進佇列之後不出錯、不洗掉數字、不多打請求（偏離原計畫，見 tasks.md）。
    expect(badge(host)).toBe("2");
    expect(calls.filter((c) => c.startsWith("/api/notify-watch")).length).toBe(watchCalls);
  });
});

describe("請求預算", () => {
  it("手機停在 m-done 走 60 秒：notify-watch 不超過 7 次、poll 為 0、沒有新增別的請求", async () => {
    opened = [owner(1)];
    watched = opened;
    await mount("#/m/done");
    await advance(1_000);
    // 只比路徑（鈴鐺的計數自己帶時間參數）：這一輪沒有出現原本沒有的路徑。
    const path = (u: string): string => u.split("?")[0] ?? u;
    const before = new Set(calls.map(path));
    calls = [];
    await advance(60_000);
    expect(calls.filter((c) => c.startsWith("/api/notify-watch")).length).toBeLessThanOrEqual(7);
    expect(calls.filter((c) => c.startsWith("/api/poll"))).toHaveLength(0);
    // 鈴鐺的計數是原本就有的請求，隔一段時間才第一次出現。
    const existing = new Set([...before, "/api/notifications"]);
    for (const c of calls.filter((x) => !x.startsWith("/api/notify-watch"))) expect(existing, c).toContain(path(c));
  });
});
