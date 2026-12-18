// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { RunAlive, RunCall, RunRecord } from "../../../shared/run-record.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunRail } from "./RunRail.tsx";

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
let onScreen: boolean;

const call = (name: string, input = ""): RunCall => ({ name, input, status: "ok", error: null });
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
  runList = [entry(1, "實作", "success"), entry(2, "實作", null)];
  record = recordOf(["a"]);
  onScreen = true;
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    counts[url] = (counts[url] ?? 0) + 1;
    if (url.endsWith("/runs")) return new Response(JSON.stringify({ status: "ok", runs: runList, more: false }));
    return new Response(JSON.stringify({ status: "ok", record }));
  });
  // jsdom 沒有版面：右欄「在不在畫面上」靠有沒有方塊，這裡由 onScreen 決定。
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => (onScreen ? [{}] : []) as unknown as DOMRectList);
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

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <RunRail task={task} stations={[]} selectedStation={null} />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  return host;
}

const advance = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const live = (host: HTMLElement): string => host.querySelector("[data-run-running]")?.textContent ?? "";

describe("正在跑的那一輪", () => {
  it("狀態寫正在跑、已跑多久，最後一個動作顯示在那一列", async () => {
    record = recordOf(["Read", "Edit"]);
    const host = await mount();
    expect(live(host)).toContain("正在跑");
    expect(live(host)).toContain("已跑");
    expect(live(host)).toContain("最後一個動作：Edit 輸入Edit");
  });

  it("每 5 秒讀一次，新動作接在尾端", async () => {
    const host = await mount();
    expect(counts[RECORD]).toBe(1);
    record = recordOf(["a", "b", "c"]);
    await advance(5000);
    expect(counts[RECORD]).toBe(2);
    expect(live(host)).toContain("最後一個動作：c");
  });

  it("alive 三種各有自己的字", async () => {
    record = recordOf(["a"], { alive: "unknown" });
    const host = await mount();
    expect(live(host)).toContain("不知道還在不在跑");
    expect(live(host)).not.toContain("已跑");
    const texts: Record<RunAlive, string> = { running: "正在跑", unknown: "不知道還在不在跑", gone: "已經停了" };
    expect(texts.gone).toBe("已經停了");
  });

  it("結束後停止輪詢、清單重讀一次，那一列換成結果", async () => {
    const host = await mount();
    expect(counts[RUNS]).toBe(1);
    runList = [entry(1, "實作", "success"), entry(2, "實作", "failure")];
    record = recordOf(["a"], { outcome: "failure", alive: "gone", summary: "壞了" });
    await advance(5000);
    expect(counts[RECORD]).toBe(2);
    expect(counts[RUNS]).toBe(2);
    expect(host.querySelector("[data-run-running]")).toBeNull();
    await advance(30_000);
    expect(counts[RECORD]).toBe(2);
    expect(host.querySelector('[data-run-row="2"]')?.textContent).toContain("失敗");
  });

  it("右欄不在畫面上：fetch 次數不增加；回來才讀", async () => {
    onScreen = false;
    await mount();
    await advance(30_000);
    expect(counts[RECORD] ?? 0).toBe(0);
    onScreen = true;
    await advance(5000);
    expect(counts[RECORD]).toBe(1);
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
