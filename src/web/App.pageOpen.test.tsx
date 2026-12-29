// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../shared/model.ts";
import type { Device, PageKind } from "../shared/page-opens.ts";
import { clearQueuedLocal } from "./actions/queuedLocal.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 什麼時候算一次開頁。見 specs/page-opens/requirements.md 的 Requirement 1。

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

const owner = {
  number: 1,
  title: "任務 1",
  body: "",
  state: "open",
  status_labels: ["fac-evidence"],
  gate_labels: [],
  kind_labels: [],
  label_events: [],
  pulls: [],
  severity: { level: null, labels: [], conflict: false },
  line: { waiting: ["看"], waiting_items: [{ kind: "other", text: "看", cell: "tasks" }], stations: [] },
  place: { box: "驗證關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
} as unknown as Task;

let opened: Task[] = [];
let width = 1280;
// 讀取串流什麼時候回。給測試卡住「還沒讀完」那一段。
let gate: Promise<void> = Promise.resolve();
let requests: string[] = [];
const record = vi.fn<(device: Device, kind: PageKind) => void>();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.scrollTo = () => {};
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

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  opened = [];
  width = 1280;
  window.innerWidth = width;
  gate = Promise.resolve();
  requests = [];
  record.mockReset();
  vi.stubGlobal("fetch", async (url: string) => {
    const u = String(url);
    requests.push(u);
    if (u.startsWith("/api/notify-watch")) return new Response(JSON.stringify({ now: "2026-01-01T00:00:30Z", tasks: opened }));
    if (!u.startsWith("/api/load")) return new Response("x", { status: 502 });
    await gate;
    const events: LoadEvent[] = [
      { type: "ready", info, tasks: opened },
      { type: "relations", body: { status: "ok", relations: {} } },
      { type: "done", key: "specs", total: 0 },
      { type: "done", key: "traces", total: 0 },
      { type: "done", key: "relations", total: 0 },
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

const phone = (): void => {
  width = 390;
  window.innerWidth = width;
};

// recordOpen 傳 null 是不給 App 紀錄函式。
async function mount(hash: string, recordOpen: typeof record | null = record): Promise<{ host: HTMLElement; unmount: () => void }> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App {...(recordOpen === null ? {} : { recordOpen })} />
      </Providers>,
    );
  });
  await advance(50);
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

async function go(hash: string): Promise<void> {
  await act(async () => {
    window.location.hash = hash;
  });
  await advance(50);
}

const calls = (): string[] => record.mock.calls.map(([device, kind]) => `${device}/${kind}`);

describe("電腦版", () => {
  it("打開記一次，換頁再記一次", async () => {
    await mount("#/");
    expect(calls()).toEqual(["desktop/line"]);
    await go("#/done");
    expect(calls()).toEqual(["desktop/line", "desktop/done"]);
    await go("#/usage");
    expect(calls()).toEqual(["desktop/line", "desktop/done", "desktop/usage"]);
  });

  it("重新整理（整個重掛）再記一次", async () => {
    const first = await mount("#/done");
    first.unmount();
    await mount("#/done");
    expect(calls()).toEqual(["desktop/done", "desktop/done"]);
  });

  it("任務頁換站、看完整歷史不記；換另一筆再記一次", async () => {
    await mount("#/task/1");
    await go("#/task/1/spec");
    await go("#/task/1/history");
    expect(calls()).toEqual(["desktop/task"]);
    await go("#/task/2");
    expect(calls()).toEqual(["desktop/task", "desktop/task"]);
  });

  it("資料自動重讀不記", async () => {
    await mount("#/");
    const before = requests.length;
    await advance(60_000);
    expect(requests.length).toBeGreaterThan(before);
    expect(calls()).toEqual(["desktop/line"]);
  });

  it("舊規格網址只是轉頁：只記換到的那一頁", async () => {
    await mount("#/specs/demo");
    await advance(200);
    expect(window.location.hash).toBe("#/update-log");
    expect(calls()).toEqual(["desktop/update-log"]);
  });
});

describe("手機版", () => {
  it("打開 #/m 沒有等廠主的：只記產線那一次", async () => {
    phone();
    await mount("#/m");
    expect(window.location.hash).toBe("#/m/line");
    expect(calls()).toEqual(["mobile/line"]);
  });

  it("打開 #/m 有親自決定的：停下來，記一次待決定", async () => {
    phone();
    opened = [owner];
    await mount("#/m");
    expect(window.location.hash).toBe("#/m");
    expect(calls()).toEqual(["mobile/waiting"]);
  });

  it("落點決定之前不記", async () => {
    phone();
    let open = (): void => {};
    gate = new Promise<void>((r) => (open = r));
    await mount("#/m");
    expect(calls()).toEqual([]);
    await act(async () => {
      open();
    });
    await advance(50);
    expect(calls()).toEqual(["mobile/line"]);
  });

  it("打開次數頁：記成 page-opens，最上面回「更多」", async () => {
    phone();
    const { host } = await mount("#/m/page-opens");
    expect(calls()).toEqual(["mobile/page-opens"]);
    expect(host.querySelector(".m-action a.m-back")?.getAttribute("href")).toBe("#/m/more");
    expect(host.querySelector(".m-action h2")?.textContent).toBe("每一頁被打開幾次");
    expect(requests.filter((u) => u.startsWith("/api/usage/page-opens"))).toHaveLength(1);
    await advance(60_000);
    expect(requests.filter((u) => u.startsWith("/api/usage/page-opens"))).toHaveLength(1);
  });

  it("落到產線之後回待決定照記", async () => {
    phone();
    await mount("#/m");
    await go("#/m");
    expect(calls()).toEqual(["mobile/line", "mobile/waiting"]);
  });

  it("隔壁分頁預先讀好不記，換過去才記", async () => {
    phone();
    const { host } = await mount("#/m/line");
    // 隔壁窗格已經掛上。
    await advance(1000);
    expect(host.querySelector('.m-pane[data-pane="next"]')?.childElementCount).toBeGreaterThan(0);
    expect(calls()).toEqual(["mobile/line"]);
    // 左右滑動換分頁就是換網址。
    await go("#/m");
    await go("#/m/line");
    expect(calls()).toEqual(["mobile/line", "mobile/waiting", "mobile/line"]);
  });
});

describe("記不成與沒給紀錄函式", () => {
  it("紀錄函式丟錯，頁面照常畫", async () => {
    record.mockImplementation(() => {
      throw new Error("壞了");
    });
    const { host } = await mount("#/done");
    expect(host.textContent).toContain("已完成");
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("沒給紀錄函式，一個開頁請求都不送", async () => {
    await mount("#/done", null);
    await go("#/usage");
    expect(requests.filter((u) => u.startsWith("/api/page-open"))).toEqual([]);
  });
});
