// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { ReadyRegistry, PaneReady, ReadyWhen, useIsReady } from "../ready/ReadyRegistry.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 隔壁窗格預讀：目前頁 ready 之後才掛、與目前頁的登記隔離、不重讀、不送改動。

const FETCH_BUDGET = 9; // 換頁後一段時間內 fetch 總數的寫死上限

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
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 });
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, title: string): Task =>
  ({
    number: n,
    title,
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

const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [task(7, "第一版七號")] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

interface Harness {
  calls: { path: string; method: string }[];
  count: (path: string) => number;
  release: () => Promise<void>;
  go: (hash: string) => Promise<void>;
  step: (ms: number) => Promise<void>;
  host: HTMLElement;
}

async function mount(hash: string, opts: { holdLoad?: boolean; updateLogFails?: boolean } = {}): Promise<Harness> {
  const calls: { path: string; method: string }[] = [];
  let releaseLoad: () => void = () => {};
  const loadGate = new Promise<void>((r) => {
    releaseLoad = r;
  });
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const path = pathOf(String(input));
    calls.push({ path, method: init?.method ?? "GET" });
    if (path === "/api/load") {
      if (opts.holdLoad === true) await loadGate;
      return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
    }
    if (path === "/api/specs") return new Response(JSON.stringify({ specs: [] }));
    if (path === "/api/update-log") {
      if (opts.updateLogFails === true) return new Response("壞了", { status: 502 });
      return new Response(JSON.stringify({ items: [] }));
    }
    return new Response("{}", { status: 404 });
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
    calls,
    count: (p) => calls.filter((c) => c.path === p).length,
    release: async () => {
      releaseLoad();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
    },
    go: async (to) => {
      await act(async () => {
        window.location.hash = to;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        await vi.advanceTimersByTimeAsync(0);
      });
    },
    step: async (ms) => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    },
    host,
  };
}

const pane = (h: Harness, side: string): Element => h.host.querySelector(`.m-pane[data-pane='${side}']`)!;

describe("隔壁窗格預讀", () => {
  it("目前頁 ready 之前沒有隔壁頁的讀取，隔壁窗格是空的", async () => {
    const h = await mount("#/m/done", { holdLoad: true });
    expect(h.count("/api/specs")).toBe(0);
    expect(h.count("/api/update-log")).toBe(0);
    expect(pane(h, "prev").childElementCount).toBe(0);
    expect(pane(h, "next").childElementCount).toBe(0);
    await h.release();
    expect(h.count("/api/specs")).toBe(1);
    // 兩次：已完成頁自己讀一次（放「更新日誌」連結），隔壁的更新日誌頁讀一次
    expect(h.count("/api/update-log")).toBe(2);
  });

  it("ready 之後左右隔壁掛上，內容與直接打開那一頁相同", async () => {
    const h = await mount("#/m/done");
    expect(pane(h, "prev").childElementCount).toBeGreaterThan(0);
    expect(pane(h, "next").childElementCount).toBeGreaterThan(0);
    const preloadedPrev = pane(h, "prev").textContent;
    const preloadedNext = pane(h, "next").textContent;
    document.body.innerHTML = "";
    const direct = await mount("#/m");
    expect(pane(direct, "current").textContent).toBe(preloadedPrev);
    document.body.innerHTML = "";
    const directNext = await mount("#/m/specs");
    expect(pane(directNext, "current").textContent).toBe(preloadedNext);
  });

  it("隔壁窗格 inert 且 aria-hidden", async () => {
    const h = await mount("#/m/done");
    for (const side of ["prev", "next"]) {
      expect(pane(h, side).hasAttribute("inert")).toBe(true);
      expect(pane(h, side).getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("來回換頁，同一個分頁的讀取只發一次", async () => {
    const h = await mount("#/m/done");
    await h.go("#/m/specs");
    await h.go("#/m/done");
    await h.go("#/m");
    await h.go("#/m/done");
    await h.step(1000);
    expect(h.count("/api/specs")).toBe(1);
    // 已完成頁與更新日誌頁各一次，來回換頁不再多
    expect(h.count("/api/update-log")).toBe(2);
  });

  it("隔壁讀取失敗：拖過去看到該頁現有的失敗文字", async () => {
    const h = await mount("#/m/done", { updateLogFails: true });
    expect(pane(h, "next").textContent).toContain("讀不到：HTTP 502");
  });

  it("預讀期間沒有 POST、PUT、DELETE", async () => {
    const h = await mount("#/m/done");
    await h.go("#/m/specs");
    await h.step(5000);
    expect(h.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("換頁後 fetch 總數不超過上限，也不隨時間增加；200 次移動事件 fetch 為 0", async () => {
    const h = await mount("#/m/done");
    await h.go("#/m/specs");
    // 通知的背景輪詢（鈴鐺與泡泡）本來就有，不是預讀的，排除。
    // 派工暫停也是自己的背景輪詢（specs/dispatch-paused），一樣排除，次數在下面另外限。
    // 待決定那一格預讀時讀一次升級卡（specs/scaffold-diff），同樣排除、另外限。
    const own = new Set(["/api/dispatch-halt", "/api/scaffold-diff"]);
    const paged = (): number => h.calls.filter((c) => !c.path.startsWith("/api/notif") && !own.has(c.path)).length;
    const after = paged();
    expect(after).toBeLessThanOrEqual(FETCH_BUDGET);
    expect(h.count("/api/dispatch-halt")).toBeLessThanOrEqual(1);
    expect(h.count("/api/scaffold-diff")).toBeLessThanOrEqual(1);
    await h.step(20000);
    expect(paged(), JSON.stringify(h.calls)).toBe(after);
    expect(h.count("/api/dispatch-halt")).toBeLessThanOrEqual(3);
    expect(h.count("/api/scaffold-diff")).toBeLessThanOrEqual(1);
    const target = pane(h, "current");
    await act(async () => {
      target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 100, clientY: 0, button: 0 }));
      for (let i = 0; i < 200; i++) {
        target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 100 - i / 4, clientY: 0 }));
      }
    });
    expect(paged()).toBe(after);
    await act(async () => {
      target.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: 50, clientY: 0 }));
    });
  });
});

describe("隔離登記", () => {
  function Probe({ id }: { id: string }): React.ReactNode {
    return <span data-probe={id}>{useIsReady() ? "ready" : "wait"}</span>;
  }

  it("隔壁窗格裡沒完成的 ReadyWhen 不延後目前頁的 ready", async () => {
    function Harness(): React.ReactNode {
      const [, setN] = useState(0);
      void setN;
      return (
        <ReadyRegistry routeKey="a">
          <PaneReady paneKey="cur" isolate={false}>
            <ReadyWhen k="x" done />
            <Probe id="cur" />
          </PaneReady>
          <PaneReady paneKey="nb" isolate>
            <ReadyWhen k="slow" done={false} />
            <Probe id="nb" />
          </PaneReady>
        </ReadyRegistry>
      );
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<Harness />);
    });
    expect(host.querySelector("[data-probe='cur']")!.textContent).toBe("ready");
    expect(host.querySelector("[data-probe='nb']")!.textContent).toBe("wait");
  });

  it("隔壁窗格先完成，也不會讓目前頁提早 ready", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <ReadyRegistry routeKey="a">
          <PaneReady paneKey="cur" isolate={false}>
            <ReadyWhen k="x" done={false} />
            <Probe id="cur" />
          </PaneReady>
          <PaneReady paneKey="nb" isolate>
            <ReadyWhen k="y" done />
            <Probe id="nb" />
          </PaneReady>
        </ReadyRegistry>,
      );
    });
    expect(host.querySelector("[data-probe='cur']")!.textContent).toBe("wait");
    expect(host.querySelector("[data-probe='nb']")!.textContent).toBe("ready");
  });
});
