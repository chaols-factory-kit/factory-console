// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task, TaskState } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { RunRecord } from "../../../shared/run-record.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunRail, type RunShare } from "./RunRail.tsx";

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

let root: Root;
let counts: Record<string, number>;
let runList: RunEntry[];
let shared: RunShare | null;

const entry = (n: number, station: Station, result: RunEntry["result"]): RunEntry => ({
  n,
  station,
  started_at: `2026-01-01T00:0${n}:00Z`,
  result,
  log: "saved",
});
const record: RunRecord = {
  station: "實作",
  started_at: "2026-01-01T00:00:00Z",
  model: null,
  outcome: null,
  summary: null,
  total: null,
  alive: "running",
  source: "files",
  steps: [{ calls: [], tokens: null, cost_usd: null, cost_approx: true }],
  docker_lines: null,
};

const RUNS = "/api/tasks/7/runs";

beforeEach(() => {
  counts = {};
  shared = null;
  runList = [entry(1, "實作", "success")];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    counts[url] = (counts[url] ?? 0) + 1;
    if (url.endsWith("/runs")) return new Response(JSON.stringify({ status: "ok", runs: runList, more: false }));
    return new Response(JSON.stringify({ status: "ok", record }));
  });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => [{}] as unknown as DOMRectList);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
});

afterEach(() => {
  const left = cleanupTestRoots();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(left, "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const taskIn = (state: TaskState | null, number = 7): Task =>
  ({
    number,
    title: "t",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [], edges: [], current: "實作", waiting: [], unknown_labels: [] },
    pulls: [],
    place: state === null ? null : { box: "實作", state, since: null, blocker_station: false, stopped_from: null },
  }) as unknown as Task;

const onShare = (s: RunShare): void => {
  shared = s;
};

async function render(task: Task): Promise<void> {
  await act(async () => {
    root.render(
      <Providers>
        <RunRail task={task} stations={[]} selectedStation={null} onShare={onShare} />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function mount(task: Task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await render(task);
  return host;
}

const advance = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const liveText = (host: HTMLElement): string => host.querySelector("[data-run-running]")?.textContent ?? "";
const runsCount = (): number => counts[RUNS] ?? 0;

describe("右欄重讀", () => {
  it("開頁待派工、之後變進行中：立刻重讀，右欄出現正在跑的一輪，共用給中欄", async () => {
    const host = await mount(taskIn("waiting"));
    expect(runsCount()).toBe(1);
    expect(shared?.live).toBeNull();
    runList = [entry(1, "實作", "success"), entry(2, "實作", null)];
    await render(taskIn("running"));
    expect(runsCount()).toBe(2);
    expect(liveText(host)).toContain("正在跑");
    expect(shared?.live?.n).toBe(2);
    // 這一輪出現了，計時器不開。
    await advance(60_000);
    expect(runsCount()).toBe(2);
  });

  it("進行中而清單沒有這一輪：每 10 秒重讀，出現後停", async () => {
    const host = await mount(taskIn("running"));
    expect(runsCount()).toBe(1);
    await advance(10_000);
    expect(runsCount()).toBe(2);
    expect(liveText(host)).toBe("");
    runList = [entry(1, "實作", "success"), entry(2, "實作", null)];
    await advance(10_000);
    expect(runsCount()).toBe(3);
    expect(liveText(host)).toContain("正在跑");
    await advance(60_000);
    expect(runsCount()).toBe(3);
  });

  it("任務不再是進行中：重讀停止", async () => {
    await mount(taskIn("running"));
    await advance(10_000);
    expect(runsCount()).toBe(2);
    await render(taskIn("waiting"));
    await advance(60_000);
    expect(runsCount()).toBe(2);
  });

  it("清單還沒有這一輪時，共用的 live 是空的（中欄顯示讀取中）", async () => {
    await mount(taskIn("running"));
    expect(shared?.live).toBeNull();
  });
});

describe("請求預算", () => {
  it("待派工停 10 分鐘：除了開頁那一次，GET runs 為零次", async () => {
    await mount(taskIn("waiting"));
    await advance(10 * 60_000);
    expect(runsCount()).toBe(1);
  });

  it("進行中而沒有這一輪，停 60 秒：GET runs 不超過 7 次", async () => {
    await mount(taskIn("running"));
    await advance(60_000);
    expect(runsCount()).toBeLessThanOrEqual(7);
    expect(runsCount()).toBeGreaterThan(1);
  });

  it("中欄不發請求：沒有正在跑的一輪時，只有 runs 一條", async () => {
    await mount(taskIn("running"));
    await advance(60_000);
    expect(Object.keys(counts)).toEqual([RUNS]);
  });
});
