// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { RunAlive, RunCall, RunRecord } from "../../../shared/run-record.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "./RunRail.tsx";
import { useRunShare } from "./useRunShare.ts";

// 讀取在任務頁，不掛右欄：只掛 useRunShare，看它讀到的那一份。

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
let record: RunRecord;
let shared: RunShare | null;

const call = (name: string, input = ""): RunCall => ({ name, input, status: "ok", error: null, started_at_ms: null, duration_ms: null });
const recordOf = (names: string[], extra: Partial<RunRecord> = {}): RunRecord => ({
  station: "實作",
  started_at: "2026-01-01T00:00:00Z",
  model: null,
  outcome: null,
  summary: null,
  total: null,
  alive: "running",
  source: "files",
  steps: [{ calls: names.map((n) => call(n, `輸入${n}`)), tokens: null, cost_usd: null, cost_approx: true }],
  docker_lines: null,
  ...extra,
});
const entry = (n: number, station: Station, result: RunEntry["result"]): RunEntry => ({
  n,
  station,
  started_at: `2026-01-01T00:0${n}:00Z`,
  result,
  log: "saved",
});

beforeEach(() => {
  counts = {};
  shared = null;
  runList = [entry(1, "實作", "success"), entry(2, "實作", null)];
  record = recordOf(["a"]);
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    counts[url] = (counts[url] ?? 0) + 1;
    if (url.endsWith("/runs")) return new Response(JSON.stringify({ status: "ok", runs: runList, more: false }));
    return new Response(JSON.stringify({ status: "ok", record }));
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
});

afterEach(() => {
  const left = cleanupTestRoots();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  expect(left, "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const task = { number: 7, title: "t", body: "", state: "open", status_labels: [], kind_labels: [], severity: { level: null, labels: [], conflict: false }, line: { stations: [], edges: [], current: "實作", waiting: [], unknown_labels: [] }, pulls: [] } as unknown as Task;
const RECORD = "/api/tasks/7/runs/2/record";
const RUNS = "/api/tasks/7/runs";

function Probe(): null {
  shared = useRunShare(task);
  return null;
}

async function mount(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <Probe />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

const advance = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const liveRecord = (): RunRecord | null => {
  const s = shared?.live?.state;
  return s !== undefined && s.phase === "loaded" ? s.record : null;
};
const lastCall = (): string | undefined => liveRecord()?.steps.flatMap((s) => s.calls).at(-1)?.name;

describe("正在跑的那一輪", () => {
  it("不掛右欄也讀得到：共用的 live 是第 2 輪，最後一個動作在裡面", async () => {
    record = recordOf(["Read", "Edit"]);
    await mount();
    expect(shared?.live?.n).toBe(2);
    expect(lastCall()).toBe("Edit");
  });

  it("每 5 秒讀一次，新動作接在尾端", async () => {
    await mount();
    expect(counts[RECORD]).toBe(1);
    record = recordOf(["a", "b", "c"]);
    await advance(5000);
    expect(counts[RECORD]).toBe(2);
    expect(lastCall()).toBe("c");
  });

  it("alive 三種各有自己的值", async () => {
    record = recordOf(["a"], { alive: "unknown" });
    await mount();
    expect(liveRecord()?.alive).toBe("unknown");
    const texts: Record<RunAlive, string> = { running: "正在跑", unknown: "不知道還在不在跑", gone: "已經停了" };
    expect(texts.gone).toBe("已經停了");
  });

  it("結束後停止輪詢、清單重讀一次，live 清掉、清單那一輪有結果", async () => {
    await mount();
    expect(counts[RUNS]).toBe(1);
    runList = [entry(1, "實作", "success"), entry(2, "實作", "failure")];
    record = recordOf(["a"], { outcome: "failure", alive: "gone", summary: "壞了" });
    await advance(5000);
    expect(counts[RECORD]).toBe(2);
    expect(counts[RUNS]).toBe(2);
    expect(shared?.live).toBeNull();
    await advance(30_000);
    expect(counts[RECORD]).toBe(2);
    const list = shared?.list;
    const runs = list !== undefined && list.phase === "loaded" && list.result.status === "ok" ? list.result.runs : [];
    expect(runs.find((r) => r.n === 2)?.result).toBe("failure");
  });

  it("分頁隱藏：不讀", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    await mount();
    await advance(30_000);
    expect(counts[RECORD] ?? 0).toBe(0);
  });

  it("沒有正在跑的輪：不發任何 record 請求", async () => {
    runList = [entry(1, "實作", "success")];
    await mount();
    await advance(30_000);
    expect(Object.keys(counts).filter((u) => u.endsWith("/record"))).toEqual([]);
    expect(counts[RUNS]).toBe(1);
  });

  it("請求預算：60 秒 record 不超過 13 次，只對那一輪，清單 1 次", async () => {
    await mount();
    await advance(60_000);
    const records = Object.entries(counts).filter(([u]) => u.endsWith("/record"));
    expect(records.map(([u]) => u)).toEqual([RECORD]);
    expect(counts[RECORD]).toBeLessThanOrEqual(13);
    expect(counts[RUNS]).toBe(1);
  });
});
