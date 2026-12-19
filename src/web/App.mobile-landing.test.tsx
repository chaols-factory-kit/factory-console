// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, GateSettings, LoadEvent, Task } from "../shared/model.ts";
import { clearQueuedLocal } from "./actions/queuedLocal.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 打開手機版的落點：有親自決定停在待決定頁，否則換到產線頁，只判一次。見 specs/mobile-waiting-gray。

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
const waiting = (n: number, cell: string, extra: Record<string, unknown> = {}): Task =>
  ({
    ...base(n),
    status_labels: ["fac-evidence"],
    line: { waiting: ["看"], waiting_items: [{ kind: "other", text: "看", cell }], stations: [] },
    place: { box: "驗證關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    ...extra,
  }) as unknown as Task;
const owner = (n: number): Task => waiting(n, "tasks");
const auto = (n: number): Task => waiting(n, "verify");
const parked = (n: number): Task =>
  waiting(n, "tasks", { status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。\n內文" });

let opened: Task[] = [];
let loadFails = false;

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
        return m ? 390 <= Number(m[1]) : false;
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

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  opened = [];
  loadFails = false;
  vi.stubGlobal("fetch", async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/notify-watch")) return new Response(JSON.stringify({ now: "2026-01-01T00:00:30Z", tasks: opened }));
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

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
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

describe("打開手機版的落點", () => {
  it("親自決定 1 筆以上：停在 #/m", async () => {
    opened = [owner(1)];
    await mount("#/m");
    expect(window.location.hash).toBe("#/m");
  });

  it("0 筆：換成 #/m/line，歷史沒有多一筆", async () => {
    const before = window.history.length;
    await mount("#/m");
    expect(window.location.hash).toBe("#/m/line");
    expect(window.history.length).toBeLessThanOrEqual(before + 1);
  });

  it("只有待開工與自動決定：換成 #/m/line", async () => {
    opened = [parked(1), auto(2)];
    await mount("#/m");
    expect(window.location.hash).toBe("#/m/line");
  });

  it("tasks 讀取失敗：換成 #/m/line", async () => {
    loadFails = true;
    await mount("#/m");
    expect(window.location.hash).toBe("#/m/line");
  });

  it("決定之後手動回 #/m 不再被導", async () => {
    opened = [owner(1)];
    await mount("#/m");
    await act(async () => {
      window.location.hash = "#/m/line";
    });
    await advance(50);
    opened = [];
    await act(async () => {
      window.location.hash = "#/m";
    });
    await advance(50);
    expect(window.location.hash).toBe("#/m");
  });

  it("讀完之前使用者先點了別格：不被導", async () => {
    window.location.hash = "#/m";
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
    await act(async () => {
      window.location.hash = "#/m/done";
    });
    await advance(50);
    expect(window.location.hash).toBe("#/m/done");
  });
});
