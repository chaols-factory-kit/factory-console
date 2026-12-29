// @vitest-environment jsdom
// App 給下一筆那一條的清單狀態（specs/next-decision-all-sends/tasks.md 4.1）：
// 任務清單讀失敗是 failed；任務清單、關係或合併佇列還沒讀到是 loading。任務抽屜拿到同一份。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task, TaskLoadEvent } from "../shared/model.ts";
import { App } from "./App.tsx";
import { beginDecision, clearSentDecisions } from "./actions/sentDecision.ts";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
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
    gate_labels: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line,
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    ...over,
  }) as unknown as Task;

const N = 41;
const direct = make(N);
// 要廠主動手的下一筆。
const next = make(50, { status_labels: ["fac-needs-info"], place: { box: "待補充", state: "waiting", since: "2026-01-01T00:00:00Z" } as Task["place"] });
const READY: LoadEvent = { type: "ready", info, tasks: [direct, next] };
const RELATIONS: LoadEvent = { type: "relations", body: { status: "ok", relations: {} } };
const TASK_EVENT: TaskLoadEvent = { type: "task", task: direct, relations: { status: "ok", raw: { parent: null, sub_issues: [], blocked_by: [], mentioned_by: [], blocking: [] } } as never, neighbors: [] };

let loadStream: ReadableStreamDefaultController<Uint8Array> | null = null;
let taskStream: ReadableStreamDefaultController<Uint8Array> | null = null;
const enc = new TextEncoder();
const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const push = async (ctl: ReadableStreamDefaultController<Uint8Array> | null, ...events: unknown[]): Promise<void> => {
  await act(async () => {
    for (const e of events) ctl!.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
  });
  await wait(30);
};

beforeEach(() => {
  loadStream = null;
  taskStream = null;
  window.history.replaceState(null, "", "/?seed-poll-ms=60000");
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    const open = (set: (c: ReadableStreamDefaultController<Uint8Array>) => void): Response =>
      new Response(new ReadableStream<Uint8Array>({ start: (c) => set(c) }));
    if (path === "/api/load") return open((c) => (loadStream = c));
    if (path === `/api/tasks/${N}/load`) return open((c) => (taskStream = c));
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

// 直接開任務網址，單筆讀到之後就按下送出。
async function pressedOnDirectPage(): Promise<void> {
  window.location.hash = `#/task/${N}`;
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
  await push(taskStream, TASK_EVENT);
  await act(async () => beginDecision(N, { box: "實作", since: "2026-01-01T00:00:00Z" }));
}

const bar = (): string => document.querySelector('[data-block="next-bar"]')?.textContent ?? "";

const QUEUE_RUN: LoadEvent = { type: "run", key: "queue" };
const QUEUE_DONE: LoadEvent = { type: "done", key: "queue", total: 0 };
const SPECS_DONE: LoadEvent = { type: "done", key: "specs", total: 0 };
const TRACES_DONE: LoadEvent = { type: "done", key: "traces", total: null };

describe("App 給下一筆那一條的清單狀態", () => {
  it("清單或關係還沒讀到是 loading，都讀到才換成下一筆", async () => {
    await pressedOnDirectPage();
    expect(bar()).toContain("正在找下一筆");
    // 佇列讀完了、清單到了、關係還沒到
    await push(loadStream, SPECS_DONE, TRACES_DONE, QUEUE_RUN, QUEUE_DONE, READY);
    expect(bar()).toContain("正在找下一筆");
    await push(loadStream, RELATIONS);
    expect(bar()).toContain("#50 任務50");
    expect(bar()).not.toContain("正在找下一筆");
  });

  // 等廠主核准的規格要讀完規格檔案才算進待決定。清單要等規格與動作紀錄都收尾才重組一次（load.ts）。
  it("規格檔案還沒讀完也是 loading，重組好的清單到了才挑，不先寫都決定完了", async () => {
    await pressedOnDirectPage();
    await push(loadStream, QUEUE_RUN, QUEUE_DONE, { type: "ready", info, tasks: [direct] }, RELATIONS);
    expect(bar()).toContain("正在找下一筆");
    expect(bar()).not.toContain("都決定完了");
    // 規格讀完了，動作紀錄還沒：重組的清單還沒送出來
    await push(loadStream, SPECS_DONE);
    expect(bar()).toContain("正在找下一筆");
    expect(bar()).not.toContain("都決定完了");
    await push(loadStream, TRACES_DONE, { type: "tasks", tasks: [direct, next] });
    expect(bar()).toContain("#50 任務50");
  });

  it("規格檔案讀失敗就不等", async () => {
    await pressedOnDirectPage();
    await push(loadStream, QUEUE_RUN, QUEUE_DONE, READY, RELATIONS);
    await push(loadStream, { type: "fail", key: "specs", reason: "壞了" });
    expect(bar()).toContain("#50 任務50");
    expect(bar()).not.toContain("正在找下一筆");
  });

  it("合併佇列還沒讀完也是 loading，讀完才換成下一筆", async () => {
    await pressedOnDirectPage();
    await push(loadStream, SPECS_DONE, TRACES_DONE, QUEUE_RUN, READY, RELATIONS);
    expect(bar()).toContain("正在找下一筆");
    expect(bar()).not.toContain("#50 任務50");
    await push(loadStream, QUEUE_DONE);
    expect(bar()).toContain("#50 任務50");
  });

  it("合併佇列讀失敗不停在正在找", async () => {
    await pressedOnDirectPage();
    await push(loadStream, SPECS_DONE, TRACES_DONE, QUEUE_RUN, READY, RELATIONS);
    await push(loadStream, { type: "fail", key: "queue", reason: "壞了" });
    expect(bar()).toContain("#50 任務50");
    expect(bar()).not.toContain("正在找下一筆");
  });

  it("任務抽屜裡的那一條拿到同一份清單，不寫都決定完了", async () => {
    const other = make(60);
    const host = make(N, { body: "[看六十](#/task/60)" });
    window.location.hash = `#/task/${N}/body`;
    const el = document.createElement("div");
    document.body.append(el);
    await act(async () => {
      createTestRoot(el).render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await wait(20);
    await push(taskStream, { ...TASK_EVENT, task: host });
    await push(loadStream, SPECS_DONE, TRACES_DONE, QUEUE_RUN, QUEUE_DONE, { type: "ready", info, tasks: [host, next, other] }, RELATIONS);
    const link = [...document.querySelectorAll("a")].find((a) => a.textContent === "看六十");
    expect(link, "內文裡的任務連結").toBeDefined();
    await act(async () => link!.click());
    await wait(30);
    await act(async () => beginDecision(60, { box: "實作", since: "2026-01-01T00:00:00Z" }));
    const drawerBar = document.querySelector('[role="dialog"] [data-block="next-bar"]')?.textContent ?? "";
    expect(drawerBar).toContain("#50 任務50");
    expect(drawerBar).not.toContain("都決定完了");
  });

  it("任務清單讀失敗是 failed", async () => {
    await pressedOnDirectPage();
    await push(loadStream, { type: "fail", key: "tasks", reason: "壞了" });
    expect(bar()).toContain("讀不到下一筆");
    expect(bar()).not.toContain("都決定完了");
  });

  it("擋住進入的別類讀失敗（清單不會來了）也是 failed", async () => {
    await pressedOnDirectPage();
    await push(loadStream, { type: "fail", key: "pulls", reason: "壞了" });
    expect(bar()).toContain("讀不到下一筆");
    expect(bar()).not.toContain("正在找下一筆");
  });
});
