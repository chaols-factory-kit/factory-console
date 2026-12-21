// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task, TaskState } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { RunRecord } from "../../../shared/run-record.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunRail, type RunShare } from "../run/RunRail.tsx";
import { RunView } from "../run/RunView.tsx";
import { Spec } from "./Spec.tsx";
import { Triage } from "./Triage.tsx";

// 六站各一個：開頁待派工、推進到進行中，右欄出現「正在跑」，中欄不再是「讀取中」。
// （specs/running-switch-live/design.md 6.4）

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
let runList: RunEntry[];
let record: RunRecord;

beforeEach(() => {
  runList = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input).split("?")[0]!;
    if (url.endsWith("/runs")) return new Response(JSON.stringify({ status: "ok", runs: runList, more: false }));
    if (/\/runs\/\d+$/.test(url)) return new Response(JSON.stringify({ status: "ok", record }));
    return new Response("沒有預備回應", { status: 404 });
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

const STATIONS = ["分辨", "規格", "實作", "審查", "驗證", "上線"] as const;

const taskIn = (box: Station, state: TaskState): Task =>
  ({
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    decisions: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [], edges: [], current: box, waiting: [], unknown_labels: [] },
    pulls: [],
    place: { box, state, since: null, blocker_station: false, stopped_from: null },
  }) as unknown as Task;

const recordOf = (box: Station): RunRecord => ({
  station: box,
  started_at: "2026-01-01T00:00:00Z",
  model: null,
  outcome: null,
  summary: null,
  total: null,
  alive: "running",
  source: "files",
  steps: [{ calls: [{ name: "Read", input: "a.ts", status: "ok", error: null }], tokens: null, cost_usd: null, cost_approx: true }],
  docker_lines: null,
});

// 中欄：分辨與規格用自己的畫面（它們讀右欄共用的那一份）；其他四站中欄是這一輪的執行紀錄。
function Middle({ box, task, share }: { box: Station; task: Task; share: RunShare | null }): ReactNode {
  if (box === "分辨") return <Triage task={task} share={share} waiting={false} />;
  if (box === "規格") return <Spec doc={null} task={task} tasks={[]} spec={{ phase: "none" }} relation={undefined} waiting={false} onSpecDone={() => {}} writing share={share} />;
  const list = share?.list;
  const latest = list !== undefined && list.phase === "loaded" && list.result.status === "ok" ? Math.max(0, ...list.result.runs.map((e) => e.n)) : 0;
  return <RunView number={task.number} run={latest === 0 ? "latest" : latest} share={share} />;
}

function Page({ box, task }: { box: Station; task: Task }): ReactNode {
  const [share, setShare] = useState<RunShare | null>(null);
  return (
    <>
      <div data-test="mid">
        <Middle box={box} task={task} share={share} />
      </div>
      <div data-test="rail">
        <RunRail task={task} stations={[]} selectedStation={null} onShare={setShare} />
      </div>
    </>
  );
}

async function render(box: Station, state: TaskState): Promise<void> {
  await act(async () => {
    root.render(
      <Providers>
        <Page box={box} task={taskIn(box, state)} />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe.each(STATIONS)("%s站：待派工變進行中", (box) => {
  it("右欄出現「正在跑」，中欄不再是「讀取中」", async () => {
    runList = [{ n: 1, station: "分辨", started_at: "2026-01-01T00:01:00Z", result: "success", log: "saved" }];
    record = recordOf(box);
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await render(box, "waiting");
    expect(host.querySelector("[data-run-running]")).toBeNull();

    // 工人起來了：任務變進行中，這一輪寫進清單。
    runList = [...runList, { n: 2, station: box, started_at: "2026-01-01T00:02:00Z", result: null, log: "saved" }];
    await render(box, "running");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(host.querySelector('[data-test="rail"] [data-run-running]')?.textContent).toContain("正在跑");
    expect(host.querySelector('[data-test="mid"]')?.textContent).not.toContain("讀取中");
  });
});
