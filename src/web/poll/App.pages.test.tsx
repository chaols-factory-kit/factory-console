// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const seedTasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

// N：打開時不在清單、重讀之後才出現。M：一直在，重讀之後換標籤與所在框。
const NEW_N = seedTasks.find((t) => t.state === "open" && t.place?.state === "waiting")!;
const CHANGED = seedTasks.find((t) => t.number !== NEW_N.number && t.state === "open" && t.place?.state === "waiting" && t.status_labels.length === 1)!;
const OPENED: Task[] = seedTasks.filter((t) => t.number !== NEW_N.number);
const CHANGED_AFTER: Task = {
  ...CHANGED,
  status_labels: ["fac-wont-do"],
  place: { box: "不處理", state: "waiting", since: CHANGED.place!.since, blocker_station: false, stopped_from: null },
};
const AFTER: Task[] = seedTasks.map((t) => (t.number === CHANGED.number ? CHANGED_AFTER : t));

let requests: { url: string; method: string }[] = [];
let pollAnswers: (() => Response)[] = [];

const polls = (): string[] => requests.filter((r) => r.url.startsWith("/api/poll")).map((r) => r.url);
const good = (tasks: Task[]): (() => Response) => () =>
  new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks, gaps: [] } satisfies PollResponse));

function stub(initial: Task[]): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: initial },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "done", key: "relations", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests.push({ url, method: (init?.method ?? "GET").toUpperCase() });
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (url.startsWith("/api/poll")) return (pollAnswers.shift() ?? good(AFTER))();
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  requests = [];
  pollAnswers = [];
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(20);
  return host;
}
const goto = async (hash: string): Promise<void> => {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
};

describe("兩頁接上重讀", () => {
  it("首頁重讀到新任務後換到 #/task/N：找得到，不寫找不到", async () => {
    stub(OPENED);
    const host = await mount();
    await wait(700);
    await goto(`#/task/${NEW_N.number}`);
    await wait(20);
    expect(host.querySelector(`[data-decide="${NEW_N.number}"]`)).not.toBeNull();
    expect(host.textContent).not.toContain(`找不到 #${NEW_N.number}`);
  }, 20_000);

  it("直接打開重讀之後才出現的任務頁：先寫讀取中，讀回來之後畫出任務", async () => {
    window.location.hash = `#/task/${NEW_N.number}`;
    let release: () => void = () => {};
    stub(OPENED);
    const inner = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/poll")) await new Promise<void>((r) => (release = r));
      return inner(url, init);
    });
    const host = await mount();
    expect(host.querySelector('[data-decide="loading"]')).not.toBeNull();
    expect(host.textContent).not.toContain("找不到");
    await act(async () => release());
    await wait(20);
    expect(host.querySelector(`[data-decide="${NEW_N.number}"]`)).not.toBeNull();
  });

  it("已在的任務重讀後換標籤：任務頁顯示新標籤與新的所在框", async () => {
    window.location.hash = `#/task/${CHANGED.number}`;
    stub(seedTasks.filter((t) => t.number !== NEW_N.number));
    const host = await mount();
    expect(host.querySelector(".decide-header .label.status")!.textContent).toBe(CHANGED.status_labels[0]);
    await wait(700);
    expect(host.querySelector(".decide-header .label.status")!.textContent).toBe("fac-wont-do");
    expect(host.querySelector(".decide-header .heading-sub")!.textContent).toContain("不處理");
  });

  it("離開三頁之外後不再發 /api/poll 請求", async () => {
    window.location.hash = `#/task/${CHANGED.number}`;
    stub(OPENED);
    await mount();
    // 觀察者（useGateWatch）讀 /api/notify-watch，不讀 /api/poll。在三頁上只有頁面自己那一份，離開之後一份都沒有。
    const onPage = polls().length;
    await wait(1_100);
    const rateOnPage = polls().length - onPage;
    await goto("#/specs");
    await wait(50);
    const left = polls().length;
    await wait(1_100);
    const rateOff = polls().length - left;
    expect(rateOnPage).toBeGreaterThanOrEqual(1);
    expect(rateOff).toBe(0);
  });

  it("整個過程沒有 POST", async () => {
    stub(OPENED);
    await mount();
    await wait(700);
    await goto(`#/task/${CHANGED.number}`);
    await wait(700);
    await goto(`#/task/${CHANGED.number}/intake`);
    await wait(700);
    expect(polls().length).toBeGreaterThanOrEqual(2);
    for (const r of requests) expect(r.method).toBe("GET");
    // 三段各等 700 毫秒，加上任務頁第一次畫的時間，預設的 5 秒太貼邊。
  }, 20_000);

  it("原始碼檢查：任務頁的路由元件沒有隨資料變的 key，只有 task 一條路由用它", () => {
    const src = readFileSync(join(ROOT, "src/web/App.tsx"), "utf8");
    const tags = [...src.matchAll(/<TaskRoute\b[^>]*?\/>/gs)].map((m) => m[0]);
    expect(tags.length).toBe(1);
    for (const tag of tags) expect(tag, "TaskRoute 不該有 key").not.toMatch(/\bkey=/);
    expect(src).not.toMatch(/<DecideRoute\b/);
    expect(src).not.toMatch(/fromDecide/);
  });
});
