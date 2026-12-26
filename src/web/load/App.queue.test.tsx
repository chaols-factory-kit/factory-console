// @vitest-environment jsdom
// 進入之後的合併佇列：首頁的細列、缺口標示、卡片補上「合併中」。見 specs/load-queue-late/design.md B。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const PENDING_TEXT = "合併佇列還在讀。讀完之前，卡片先不標「合併中」，停在驗證關卡的先標「確認是否在合併中」。";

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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (queued: boolean): Task =>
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
    pulls: [{ number: 70, state: "open", rounds: [], ...(queued ? { queue: { position: 1, state: "QUEUED" } } : {}) }],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

let push: (...events: LoadEvent[]) => Promise<void>;
let pollAnswer: (() => Response) | null = null;

beforeEach(() => {
  width = 1280;
  pollAnswer = null;
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
  vi.useFakeTimers();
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
    if (String(url).startsWith("/api/poll") && pollAnswer !== null) return pollAnswer();
    return new Response("nope", { status: 500 });
  });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(hash = ""): Promise<HTMLElement> {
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

// 進去的那幾行：擋住進入的四類、ready、其他不擋進入的。佇列那一行在讀。
const enter = async (): Promise<void> => {
  const done = (["console", "tasks", "pulls", "timeline"] as const).map((key): LoadEvent => ({ type: "done", key, total: null }));
  await push(
    ...done,
    { type: "run", key: "queue" },
    { type: "ready", info, tasks: [task(false)] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  );
};

const pendingBar = (host: HTMLElement): HTMLElement | null =>
  [...host.querySelectorAll<HTMLElement>('[role="status"]')].find((e) => e.textContent === PENDING_TEXT) ?? null;
const gapBanner = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('[aria-label="資料沒讀到"]');

describe.each([
  ["電腦", 1280, ""],
  ["手機", 390, "#/m"],
])("%s：首頁的合併佇列細列與缺口", (_name, w, hash) => {
  beforeEach(() => {
    width = w;
  });

  it("佇列在讀有細列；讀到之後細列消失", async () => {
    const host = await mount(hash);
    await enter();
    expect(pendingBar(host)).not.toBeNull();
    expect(gapBanner(host)).toBeNull();
    await push({ type: "tasks", tasks: [task(true)] }, { type: "done", key: "queue", total: 1 });
    expect(pendingBar(host)).toBeNull();
    expect(gapBanner(host)).toBeNull();
  });

  it("讀失敗：沒有細列，缺口標示多一類「合併佇列」，寫出原因與影響", async () => {
    const host = await mount(hash);
    await enter();
    await push({ type: "fail", key: "queue", reason: "讀取失敗：502 Bad Gateway" });
    expect(pendingBar(host)).toBeNull();
    expect(gapBanner(host)!.textContent).toContain("有 1 類資料沒讀到");
    await act(async () => gapBanner(host)!.querySelector("button")!.click());
    const row = gapBanner(host)!.querySelector('[data-gap="queue"]')!;
    expect(row.textContent).toContain("合併佇列");
    expect(row.textContent).toContain("讀取失敗：502 Bad Gateway");
    expect(row.textContent).toContain("卡片可能少標「合併中」");
  });
});

describe("首頁的合併佇列：其他情況", () => {
  it("規格檔案、動作紀錄一起失敗：類別數是 3", async () => {
    const host = await mount();
    const done = (["console", "tasks", "pulls", "timeline"] as const).map((key): LoadEvent => ({ type: "done", key, total: null }));
    await push(
      ...done,
      { type: "ready", info, tasks: [] },
      { type: "fail", key: "queue", reason: "a" },
      { type: "fail", key: "specs", reason: "b" },
      { type: "fail", key: "traces", reason: "c" },
      { type: "relations", body: { status: "ok", relations: {} } },
    );
    expect(gapBanner(host)!.textContent).toContain("有 3 類資料沒讀到");
    expect(gapBanner(host)!.textContent).toContain("合併佇列、規格檔案、動作紀錄");
  });

  it("佇列是空的：沒有卡片標「合併中」", async () => {
    const host = await mount();
    await enter();
    await push({ type: "tasks", tasks: [task(false)] }, { type: "done", key: "queue", total: 0 });
    expect(pendingBar(host)).toBeNull();
    expect(host.textContent!.replace(PENDING_TEXT, "")).not.toContain("合併中");
  });

  it("讀到之後卡片補上「合併中」", async () => {
    const host = await mount();
    await enter();
    expect(host.textContent!.replace(PENDING_TEXT, "")).not.toContain("合併中");
    await push({ type: "tasks", tasks: [task(true)] }, { type: "done", key: "queue", total: 1 });
    expect(host.textContent).toContain("合併中");
  });

  it("重讀成功之後，細列就不畫了（畫面改用重讀的清單）", async () => {
    pollAnswer = () => new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [task(true)], gaps: [] } satisfies PollResponse));
    const host = await mount();
    await enter();
    expect(pendingBar(host)).not.toBeNull();
    await wait(700);
    expect(pendingBar(host)).toBeNull();
  });

  it("重讀回 queue 缺口：讀得懂，缺口標示寫合併佇列", async () => {
    pollAnswer = () =>
      new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [task(false)], gaps: [{ key: "queue", reason: "壞了" }] } satisfies PollResponse));
    const host = await mount();
    await enter();
    await wait(700);
    expect(gapBanner(host)!.textContent).toContain("合併佇列");
    expect(host.textContent).not.toContain("回應讀不懂");
  });
});
