// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task, TaskLoadEvent } from "../../../shared/model.ts";
import type { RoundAtResult } from "../../../shared/run-position.ts";
import { App } from "../../App.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { fakeViewport } from "../../testViewport.ts";

// 帶位置的網址開整頁（specs/drawer-run-position 3.3）：電腦版放在任務頁中欄，手機版加回任務頁的路。

const N = 41;
const KEY = "20261204-090000-fac-verify";

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const line = { stations: [], edges: [], waiting: [], waiting_items: [], unknown_labels: [], anomaly_reasons: [], current: null, previous_state: null, anomaly: false };
const task = {
  number: N,
  title: "任務四十一",
  body: "內文",
  state: "open",
  status_labels: ["fac-ready"],
  kind_labels: [],
  severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
  line,
  label_events: [],
  place: { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" },
  pulls: [],
} as unknown as Task;

const round: RoundAtResult = {
  station: "驗證",
  started_at: "2026-12-04T09:00:00.000Z",
  status: "ok",
  cut: false,
  duration_ms: 1000,
  typical: { duration_ms: null, tokens: null },
  record: {
    station: "驗證",
    started_at: "2026-12-04T09:00:00.000Z",
    model: null,
    outcome: "success",
    summary: "做完了",
    total: null,
    alive: "gone",
    source: "files",
    steps: [{ calls: [{ name: "Bash", input: '{"command":"git status"}', status: "ok", error: null, started_at_ms: 0, duration_ms: 10 }], tokens: null, cost_usd: null, cost_approx: true }],
    docker_lines: null,
    said: [],
  },
};

const enc = new TextEncoder();
const stream = (events: unknown[]): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (c) => {
        for (const e of events) c.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        c.close();
      },
    }),
  );

const taskEvents: TaskLoadEvent[] = [{ type: "task", task, relations: { status: "ok", raw: { parent: null, sub_issues: [], blocked_by: [], mentioned_by: [], blocking: [] } } as never, neighbors: [] }];
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [task] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } } as LoadEvent,
  { type: "done", key: "relations", total: null },
];

let calls: string[] = [];

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  calls = [];
  window.location.hash = "";
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    calls.push(path);
    if (path === "/api/load") return stream(loadEvents);
    if (path === `/api/tasks/${N}/load`) return stream(taskEvents);
    if (path === "/api/poll") return new Response(JSON.stringify({ now: info.now, tasks: [task], gaps: [] } satisfies PollResponse));
    if (path === `/api/tasks/${N}/rounds/${KEY}`) return new Response(JSON.stringify(round));
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const wait = (ms = 40): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const $ = (sel: string): HTMLElement | null => document.querySelector<HTMLElement>(sel);

async function open(hash: string, width: number): Promise<void> {
  fakeViewport({ width, height: 800, coarse: width < 640 });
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
  await wait();
  await wait();
}

const DESKTOP = `#/task/${N}/at/${KEY}/a1`;
const MOBILE = `#/m/task/${N}/at/${KEY}/a1`;

function expectDesktop(): void {
  expect($(`[data-decide="${N}"] nav[aria-label="步驟"]`)).not.toBeNull();
  expect($('.three-col-right[data-block="info-rail"], [data-block="info-rail"]')).not.toBeNull();
  expect($('.three-col-mid [data-block="position"] [data-call="1"][data-framed="true"]')).not.toBeNull();
  expect($('.three-col-mid [data-block="run"]')).toBeNull();
  expect($(".m-task")).toBeNull();
}

function expectMobile(): void {
  const back = $(".m-task a.m-back");
  expect(back?.textContent).toBe("‹ 回任務頁");
  expect(back?.getAttribute("href")).toBe(`#/m/task/${N}`);
  expect($('.m-task [data-block="position"] [data-call="1"][data-framed="true"]')).not.toBeNull();
  expect($(".m-task [role='tablist']")).toBeNull();
  expect($(".m-task-title")).toBeNull();
  expect($(".three-col")).toBeNull();
}

describe("帶位置的網址開整頁", () => {
  it("電腦版：左欄右欄照舊，中欄是定位畫面，不算跟隨中", async () => {
    await open(DESKTOP, 1280);
    expectDesktop();
    expect($('[data-part="follow"]')!.getAttribute("data-f")).not.toBe("on");
    expect(calls.filter((c) => c.includes("/rounds/"))).toHaveLength(1);
    expect($("main")!.getAttribute("data-ready")).toBe("true");
  });

  it("電腦版：點左欄現在的站離開定位畫面", async () => {
    await open(DESKTOP, 1280);
    await act(async () => void $('nav[aria-label="步驟"] [role="tab"][aria-selected="true"]')!.click());
    await wait();
    expect(window.location.hash).toBe(`#/task/${N}`);
    expect($('[data-block="position"]')).toBeNull();
  });

  it("手機版：有回任務頁的連結，沒有步驟列", async () => {
    await open(MOBILE, 390);
    expectMobile();
    expect($("main")!.getAttribute("data-ready")).toBe("true");
  });

  it("手機開電腦版網址：停在手機版的同一個位置，網址不改寫", async () => {
    await open(DESKTOP, 390);
    expectMobile();
    expect(window.location.hash).toBe(DESKTOP);
  });

  it("電腦開手機版網址：停在電腦版的同一個位置，網址不改寫", async () => {
    await open(MOBILE, 1280);
    expectDesktop();
    expect(window.location.hash).toBe(MOBILE);
  });
});
