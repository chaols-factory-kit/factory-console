// @vitest-environment jsdom
// 佇列還沒定時的分頁標題、手機落點與通知（specs/load-queue-late/design.md Boundary C）。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import * as desktop from "../notify/desktop.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

let width = 1280;
beforeAll(() => {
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (pending: boolean): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [{ number: 70, state: "open", rounds: [] }],
    severity: { level: null, labels: [], conflict: false },
    ...(pending ? { queue_check: { status: "pending" } } : {}),
  }) as unknown as Task;

let push: (...events: LoadEvent[]) => Promise<void>;
let sent: unknown[] = [];

beforeEach(() => {
  width = 1280;
  sent = [];
  window.location.hash = "";
  window.sessionStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(desktop, "sendDesktop").mockImplementation((b) => void sent.push(b));
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const enc = new TextEncoder();
  push = async (...events) => {
    await act(async () => {
      for (const e of events) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      await vi.advanceTimersByTimeAsync(20);
    });
  };
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).startsWith("/api/load")) return new Response(stream);
    // 背景讀取自己讀佇列，回的清單沒有 queue_check：它不知道畫面上的佇列還沒定。
    if (String(url).startsWith("/api/notify-watch")) return new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [task(false)] }));
    return new Response("nope", { status: 500 });
  });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(hash: string): Promise<HTMLElement> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  return host;
}

const enter = async (): Promise<void> => {
  const done = (["console", "tasks", "pulls", "timeline"] as const).map((key): LoadEvent => ({ type: "done", key, total: null }));
  await push(
    ...done,
    { type: "run", key: "queue" },
    { type: "ready", info, tasks: [task(true)] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  );
};
const queueRead = (): Promise<void> => push({ type: "tasks", tasks: [task(false)] }, { type: "done", key: "queue", total: 0 });

const waitingTab = (host: HTMLElement): HTMLAnchorElement => host.querySelector<HTMLAnchorElement>('.m-tabs a[href="#/m"]')!;
const badge = (host: HTMLElement): string | null => host.querySelector(".m-badge")?.textContent ?? null;

describe("分頁標題與通知", () => {
  it("還沒讀到時標題沒有數字，背景讀取不蓋掉它；讀到後數字回來、不發通知", async () => {
    await mount("");
    await enter();
    expect(document.title).toBe("r");
    await wait(10_000);
    expect(document.title).toBe("r");
    await queueRead();
    expect(document.title).toBe("(1) r");
    await wait(10_000);
    expect(sent).toEqual([]);
  });
});

describe("手機", () => {
  beforeEach(() => {
    width = 390;
  });

  it("只有沒定的任務：停在待決定頁，那一格不變灰、沒有泡泡；讀到後數字回來", async () => {
    const host = await mount("#/m");
    await enter();
    expect(window.location.hash).toBe("#/m");
    expect(waitingTab(host).getAttribute("aria-disabled")).toBeNull();
    expect(badge(host)).toBeNull();
    expect(host.querySelector("[data-queue-chip]")).not.toBeNull();
    await queueRead();
    expect(badge(host)).toBe("1");
    expect(host.querySelector("[data-queue-chip]")).toBeNull();
    expect(sent).toEqual([]);
  });

  it("不重讀的頁：佇列還沒讀到時，泡泡用載入的那一份算", async () => {
    const host = await mount("#/m/done");
    await enter();
    await wait(10_000);
    expect(badge(host)).toBeNull();
    expect(waitingTab(host).getAttribute("aria-disabled")).toBeNull();
    await queueRead();
    expect(badge(host)).toBe("1");
  });
});
