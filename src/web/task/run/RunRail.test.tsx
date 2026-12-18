// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { StationKey } from "../../../shared/task-stations.ts";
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
let respond: () => Response;

beforeEach(() => {
  respond = () => new Response("{}", { status: 404 });
  vi.stubGlobal("fetch", async () => respond());
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const entry = (n: number, station: Station, extra: Partial<RunEntry> = {}): RunEntry => ({
  n,
  station,
  started_at: `2026-01-01T00:${String(n % 60).padStart(2, "0")}:00Z`,
  result: "success",
  log: "saved",
  ...extra,
});

const ok = (runs: RunEntry[]): Response => new Response(JSON.stringify({ status: "ok", runs, more: false }));

function makeTask(stations: unknown[] = []): Task {
  return {
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations, edges: [], current: "實作", previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    pulls: [],
  } as unknown as Task;
}

async function mount(task: Task, selectedStation: StationKey | null = null, run?: number | "latest"): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <RunRail task={task} stations={task.line?.stations ?? []} selectedStation={selectedStation} run={run} />
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-run-row]")];

describe("RunRail", () => {
  it("沒有任何一輪寫「還沒有執行紀錄」", async () => {
    respond = () => ok([]);
    const host = await mount(makeTask());
    expect(host.textContent).toContain("還沒有執行紀錄");
    expect(rows(host)).toHaveLength(0);
  });

  it("一輪一列，新的在上", async () => {
    respond = () => ok([entry(1, "實作"), entry(2, "審查")]);
    const host = await mount(makeTask());
    expect(rows(host).map((r) => r.dataset.runRow)).toEqual(["2", "1"]);
  });

  it("50 輪都列出來", async () => {
    respond = () => ok(Array.from({ length: 50 }, (_, i) => entry(i + 1, "實作")));
    const host = await mount(makeTask());
    expect(rows(host)).toHaveLength(50);
  });

  it("現在看的站的輪有標亮，別站沒有", async () => {
    respond = () => ok([entry(1, "實作"), entry(2, "審查")]);
    const host = await mount(makeTask(), "review");
    const lit = rows(host).filter((r) => r.dataset.lit === "true");
    expect(lit.map((r) => r.dataset.runRow)).toEqual(["2"]);
  });

  it("選中的輪有 aria-current，網址是 run/<k> 時標亮跟著那一輪的站", async () => {
    respond = () => ok([entry(1, "實作"), entry(2, "審查")]);
    const host = await mount(makeTask(), "review", 1);
    const cur = rows(host).filter((r) => r.getAttribute("aria-current") === "true");
    expect(cur.map((r) => r.dataset.runRow)).toEqual(["1"]);
    expect(rows(host).filter((r) => r.dataset.lit === "true").map((r) => r.dataset.runRow)).toEqual(["1"]);
  });

  it("沒有選中的輪就沒有 aria-current", async () => {
    respond = () => ok([entry(1, "實作")]);
    const host = await mount(makeTask());
    expect(host.querySelector("[aria-current]")).toBeNull();
  });

  it("跑多久、token、「偏高」「失敗多次」", async () => {
    respond = () => ok([entry(1, "實作", { result: "failure" })]);
    const task = makeTask([
      {
        station: "實作",
        dispatch: null,
        trace: {
          repeated_failure: true,
          rounds: [{ started_at: "2026-01-01T00:01:00Z", duration_ms: 65_000, tokens: 12345, tokens_high: true, duration_high: false }],
        },
      },
    ]);
    const host = await mount(task);
    const text = rows(host)[0]!.textContent ?? "";
    expect(text).toContain("1 分 5 秒");
    expect(text).toContain("12,345");
    expect(text).toContain("偏高（token）");
    expect(text).toContain("失敗多次");
  });

  it("配不到的列寫「沒有」，不寫 0", async () => {
    respond = () => ok([entry(1, "實作")]);
    const host = await mount(makeTask());
    const text = rows(host)[0]!.textContent ?? "";
    expect(text).toContain("沒有 token");
    expect(text).not.toContain("偏高");
    expect(text).not.toContain("失敗多次");
  });

  it("清單請求失敗只影響這一區，寫原因並可重試", async () => {
    respond = () => new Response("壞了", { status: 500 });
    const host = await mount(makeTask());
    expect(host.querySelector("[role=alert]")?.textContent).toContain("讀取失敗");
    expect(host.textContent).toContain("重試");
    expect(host.textContent).not.toContain("還沒有執行紀錄");
  });

  it("清單讀不到寫「讀不到」", async () => {
    respond = () => new Response(JSON.stringify({ status: "unreadable", reason: "權限" }));
    const host = await mount(makeTask());
    expect(host.textContent).toContain("讀不到：權限");
  });

  it("log 是 none 與 unreadable 的列字不同", async () => {
    respond = () => ok([entry(1, "實作", { log: "none" }), entry(2, "實作", { log: "unreadable" })]);
    const host = await mount(makeTask());
    const [two, one] = rows(host);
    expect(one!.textContent).toContain("這一輪沒有存執行紀錄");
    expect(two!.textContent).toContain("讀不到");
    expect(two!.textContent).not.toContain("沒有存執行紀錄");
  });

  it("點一列，網址變成 run/<k>", async () => {
    respond = () => ok([entry(3, "實作")]);
    const host = await mount(makeTask());
    const replace = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, replace } as unknown as Location);
    await act(async () => {
      rows(host)[0]!.click();
    });
    expect(replace).toHaveBeenCalledWith("#/task/7/run/3");
    vi.restoreAllMocks();
  });
});
