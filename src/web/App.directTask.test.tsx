// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task, TaskLoadEvent, TaskNeighbor } from "../shared/model.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 直接開任務網址（specs/task-direct-open 第 4 塊）：單筆先讀、畫出任務頁，整座工廠排在單筆之後，ready 到手頁面不重掛。
// 假 fetch：單筆與整座工廠各自由測試一行一行送。

let mobile = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile,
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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const line = { stations: [], edges: [], waiting: [], waiting_items: [], unknown_labels: [], anomaly_reasons: [], current: null, previous_state: null, anomaly: false };
const make = (n: number, over: Partial<Task> = {}): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: `內文${n}`,
    state: "open",
    status_labels: ["fac-ready"],
    kind_labels: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line,
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    ...over,
  }) as unknown as Task;

const N = 41;
const PARENT = 40;
// 單筆讀到的這一筆。
const direct = make(N);
// 整座工廠讀到的：這一筆，加上父任務（有完整的站與格）。
const fullParent = make(PARENT, { title: "父任務完整" });
const all = [make(N), fullParent];

const relationsRead = { status: "ok", raw: { parent: PARENT, sub_issues: [], blocked_by: [], mentioned_by: [], blocking: [] } };
const neighbors: TaskNeighbor[] = [{ number: PARENT, title: "父任務只有標題", state: "open" }];

let calls: string[] = [];
let loadStream: ReadableStreamDefaultController<Uint8Array> | null = null;
let taskStream: ReadableStreamDefaultController<Uint8Array> | null = null;
const enc = new TextEncoder();

const push = (ctl: ReadableStreamDefaultController<Uint8Array> | null, ...events: unknown[]): Promise<void> =>
  act(async () => {
    for (const e of events) ctl!.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    await new Promise((r) => setTimeout(r, 10));
  });
const sendTask = (...e: TaskLoadEvent[]): Promise<void> => push(taskStream, ...e);
const sendLoad = (...e: LoadEvent[]): Promise<void> => push(loadStream, ...e);
const TASK_EVENT: TaskLoadEvent = { type: "task", task: direct, relations: relationsRead as never, neighbors };
const READY: LoadEvent = { type: "ready", info, tasks: all };
const SETTLED: LoadEvent[] = [
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "done", key: "relations", total: null },
];

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;
const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const text = (): string => document.body.textContent ?? "";

beforeEach(() => {
  mobile = false;
  calls = [];
  loadStream = null;
  taskStream = null;
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = pathOf(String(input));
    calls.push(path);
    const open = (set: (c: ReadableStreamDefaultController<Uint8Array>) => void): Response =>
      new Response(new ReadableStream<Uint8Array>({ start: (c) => set(c) }));
    if (path === "/api/load") return open((c) => (loadStream = c));
    if (path === `/api/tasks/${N}/load`) return open((c) => (taskStream = c));
    if (path === "/api/poll") return new Response(JSON.stringify({ now: info.now, tasks: all, gaps: [] } satisfies PollResponse));
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function mount(hash: string): Promise<void> {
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
  await wait(20);
}
const count = (p: string): number => calls.filter((c) => c === p).length;

describe("直接開任務網址：電腦", () => {
  it("/api/load 在單筆結束之前沒有被呼叫，結束後呼叫一次", async () => {
    await mount(`#/task/${N}`);
    expect(count(`/api/tasks/${N}/load`)).toBe(1);
    expect(count("/api/load")).toBe(0);
    await sendTask({ type: "run", key: "tasks" });
    await wait(30);
    expect(count("/api/load")).toBe(0);
    await sendTask(TASK_EVENT);
    await wait(30);
    expect(count("/api/load")).toBe(1);
  });

  it("單筆讀到就畫出任務頁；ready 到手前後沒有重畫成讀取畫面，頁面不重掛", async () => {
    await mount(`#/task/${N}`);
    expect(document.querySelector('[data-decide="loading"]')).not.toBeNull();
    await sendTask(TASK_EVENT);
    await wait(30);
    const page = document.querySelector(`[data-decide="${N}"]`);
    expect(page).not.toBeNull();
    expect(document.querySelector('[data-decide="loading"]')).toBeNull();
    expect(text()).toContain(`任務${N}`);
    // 整座工廠讀到 ready，規格與動作紀錄、關係都還沒到：頁面照舊。
    await sendLoad(READY);
    await wait(30);
    expect(document.querySelector(`[data-decide="${N}"]`)).toBe(page);
    expect(document.querySelector('[data-decide="loading"]')).toBeNull();
    await sendLoad({ type: "relations", body: { status: "ok", relations: {} } }, ...SETTLED);
    await wait(30);
    expect(document.querySelector(`[data-decide="${N}"]`)).toBe(page);
  });

  it("單筆失敗：原文與重試；整座工廠照樣開始", async () => {
    await mount(`#/task/${N}`);
    await sendTask({ type: "fail", key: "pulls", reason: "壞了：原文" });
    await wait(30);
    expect(text()).toContain("壞了：原文");
    expect(text()).toContain("重試");
    expect(count("/api/load")).toBe(1);
  });

  it("找不到：顯示找不到；整座工廠照樣開始", async () => {
    await mount(`#/task/${N}`);
    await sendTask({ type: "not-found" });
    await wait(30);
    expect(text()).toContain(`找不到 #${N}`);
    expect(count("/api/load")).toBe(1);
  });

  it("從首頁點進任務頁：沒有單筆請求", async () => {
    await mount("");
    await sendLoad(READY, { type: "relations", body: { status: "ok", relations: {} } }, ...SETTLED);
    await wait(30);
    await act(async () => {
      window.location.hash = `#/task/${N}`;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await wait(30);
    expect(count(`/api/tasks/${N}/load`)).toBe(0);
    expect(document.querySelector(`[data-decide="${N}"]`)).not.toBeNull();
  });
});

describe("直接開任務網址：手機", () => {
  beforeEach(() => {
    mobile = true;
  });

  it("單筆先出現；/api/load 排在單筆之後；ready 後頁面不重掛，頂端的主任務連結照樣在", async () => {
    await mount(`#/m/task/${N}`);
    expect(count("/api/load")).toBe(0);
    expect(document.querySelector(".m-task-title")).toBeNull();
    await sendTask(TASK_EVENT);
    await wait(30);
    expect(count("/api/load")).toBe(1);
    const title = document.querySelector(".m-task-title");
    expect(title?.textContent).toContain(`任務${N}`);
    // 父任務連結在頂端的標題列，整頁只有一個。清單還沒到時，標題列用 CrumbTitle 的規則：不畫主任務段。
    expect(document.querySelectorAll(`a[href="#/m/task/${PARENT}"]`).length).toBeLessThanOrEqual(1);
    await sendLoad(READY);
    await wait(30);
    expect(document.querySelector(".m-task-title")).toBe(title);
    expect(document.querySelectorAll(`a[href="#/m/task/${PARENT}"]`)).toHaveLength(1);
  });

  it("直接開歷史網址：單筆讀完就是歷史頁；ready 後不重讀歷史", async () => {
    window.scrollTo = vi.fn() as typeof window.scrollTo;
    await mount(`#/m/task/${N}/history`);
    await sendTask(TASK_EVENT);
    await wait(30);
    const title = document.querySelector("[data-history] h2");
    expect(title?.textContent).toBe("完整歷史");
    expect(document.querySelector("[data-history-back]")?.getAttribute("href")).toBe(`#/m/task/${N}`);
    expect(document.querySelector(".m-task-title")).toBeNull();
    await sendLoad(READY);
    await wait(30);
    expect(document.querySelector("[data-history] h2")?.textContent).toBe("完整歷史");
    expect(count(`/api/tasks/${N}/history`)).toBe(1);
  });

  it("單筆失敗：原文與重試，整座工廠照樣開始", async () => {
    await mount(`#/m/task/${N}`);
    await sendTask({ type: "fail", key: "tasks", reason: "手機壞了" });
    await wait(30);
    expect(text()).toContain("手機壞了");
    expect(text()).toContain("重試");
    expect(count("/api/load")).toBe(1);
  });
});
