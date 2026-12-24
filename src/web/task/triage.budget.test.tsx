// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useRunShare } from "./run/useRunShare.ts";
import { RUNNING_POLL_MS } from "./run/useRunningRecord.ts";
import { Triage } from "./stations/Triage.tsx";
import { TaskPage } from "./TaskPage.tsx";
import { waitingOn } from "../../shared/waiting-on.ts";

// 數 waitingOn 被叫幾次：包一層，照樣呼叫真的那一支。
vi.mock("../../shared/waiting-on.ts", async (orig) => {
  const m = await orig<typeof import("../../shared/waiting-on.ts")>();
  return { ...m, waitingOn: vi.fn(m.waitingOn) };
});

// 分辨站中欄的請求預算（specs/triage-middle-states/design.md 8、9）。
// 假時間跑 30 秒，數每一支路徑被打幾次。
// 非 running、failed 的情境：中欄一次都不打執行紀錄的路由。
// running：中欄自己不打，用右欄已經在輪詢的那一份，每次輪詢最多一次。
// failed：讀失敗那一輪的紀錄，一次。

const SECONDS = 30;
// 寫死的上限：30 秒內輪詢最多 SECONDS / 5 次，加掛載時的第一次。超過就紅。
const RUNNING_RECORD_MAX = SECONDS / (RUNNING_POLL_MS / 1000) + 1;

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
let runList: unknown[];

beforeEach(() => {
  counts = {};
  runList = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    counts[path] = (counts[path] ?? 0) + 1;
    if (path.endsWith("/standing/runs")) return new Response(JSON.stringify({ ok: true, runs: [], typical: {} }));
    if (path.endsWith("/runs")) return new Response(JSON.stringify({ status: "ok", runs: runList, more: false }));
    if (path.endsWith("/record")) {
      const call = { name: "Read", input: "x", status: "ok", error: null };
      return new Response(
        JSON.stringify({
          status: "ok",
          record: { station: "分辨", started_at: null, model: null, outcome: null, summary: null, total: null, alive: "running", source: "files", steps: [{ calls: [call], tokens: null, cost_usd: null, cost_approx: true }], docker_lines: null },
        }),
      );
    }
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

const entry = (n: number, result: "success" | "failure" | null) => ({ n, station: "分辨", started_at: `2026-01-01T00:0${n}:00Z`, result, log: "saved" });

function task(extra: Record<string, unknown> = {}): Task {
  return {
    number: 7,
    title: "t",
    body: "要做的事",
    state: "open",
    status_labels: ["fac-triage"],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [{ station: "分辨", visited: true, current: true, skill: "", label_events: [], comments: [], dispatch: null, trace: null }], edges: [], current: "分辨", waiting: [], unknown_labels: [] },
    place: { box: "分辨", state: "queued", since: null },
    pulls: [],
    ...extra,
  } as unknown as Task;
}

// 右欄加中欄：照任務頁的接法，中欄吃右欄讀到的那一份。
function WithRail({ t }: { t: Task }) {
  const share = useRunShare(t);
  return <Triage task={t} share={share} />;
}

async function run(node: React.ReactNode): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers>{node}</Providers>);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SECONDS * 1000);
  });
}

const recordHits = (): number => Object.entries(counts).filter(([p]) => p.endsWith("/record")).reduce((a, [, c]) => a + c, 0);

describe("分辨站中欄的請求預算", () => {
  const scenes: [string, Task][] = [
    ["待派工", task()],
    ["先放著", task({ status_labels: ["fac-needs-decision"], body: "先放著\n\nx", place: { box: "待裁決", state: "waiting", since: null } })],
    ["待補充", task({ status_labels: ["fac-needs-info"], place: { box: "待補充", state: "waiting", since: null } })],
    ["待裁決", task({ status_labels: ["fac-needs-decision"], place: { box: "待裁決", state: "waiting", since: null } })],
    ["有結果", task({ status_labels: ["fac-ready"], place: { box: "實作", state: "running", since: null } })],
    ["不正常", task({ status_labels: [] })],
  ];

  for (const [name, t] of scenes) {
    it(`${name}：中欄單獨掛 ${SECONDS} 秒，不打執行紀錄的路由`, async () => {
      await run(<Triage task={t} share={null} />);
      expect(Object.keys(counts).filter((p) => p.includes("/runs"))).toEqual([]);
      expect(recordHits()).toBe(0);
    });
  }

  it("待派工：接上右欄，紀錄路由 0 次（清單只讀一次，是右欄的）", async () => {
    runList = [entry(1, "success")];
    await run(<WithRail t={task()} />);
    expect(recordHits()).toBe(0);
    expect(counts["/api/tasks/7/runs"]).toBe(1);
  });

  it("正在跑：30 秒內紀錄路由不超過上限，中欄沒有多打", async () => {
    runList = [entry(1, null)];
    await run(<WithRail t={task({ place: { box: "分辨", state: "running", since: null } })} />);
    expect(recordHits()).toBeGreaterThan(0);
    expect(recordHits()).toBeLessThanOrEqual(RUNNING_RECORD_MAX);
    expect(document.body.textContent).toContain("讀");
  });

  it("工人失敗：失敗那一輪的紀錄讀一次", async () => {
    runList = [entry(2, "failure"), entry(1, "success")];
    await run(<WithRail t={task({ waiting_note: { code: "worker-failed", human: true, reason: "" } })} />);
    expect(counts["/api/tasks/7/runs/2/record"]).toBe(1);
    expect(recordHits()).toBe(1);
  });
});

// 在等誰的請求預算（specs/task-queued-step/design.md 8.1、9）。
// 任務頁照輪詢每 10 秒換一次資料：10 次更新，waitingOn 最多算 10 次，而且不多打任何請求。
const POLLS = 10;
// 改動前（沒有 WaitViewContext）同一個情境走完的 fetch 次數。接線不新增請求，所以只能不多於它。
const FETCH_BEFORE = 2;

describe("在等誰的請求預算", () => {
  it(`${POLLS} 次輪詢更新：waitingOn 最多叫 ${POLLS} 次，fetch 不多於改動前`, async () => {
    const relations = { phase: "loaded" as const, status: "ok" as const, relations: {} };
    const queued = (): Task => task({ place: { box: "分辨", state: "queued", since: null, blocker_station: "實作" } });
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    const page = (tasks: Task[]) => (
      <Providers>
        <TaskPage number={7} raw="7" tasks={tasks} now="2026-01-01T00:00:00Z" repo="o/r" relations={relations} station={null} />
      </Providers>
    );
    vi.mocked(waitingOn).mockClear();
    for (let i = 0; i < POLLS; i++) {
      await act(async () => {
        root.render(page([queued()]));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
    }
    expect(vi.mocked(waitingOn).mock.calls.length).toBeGreaterThan(0);
    expect(vi.mocked(waitingOn).mock.calls.length).toBeLessThanOrEqual(POLLS);
    expect(Object.values(counts).reduce((a, c) => a + c, 0)).toBeLessThanOrEqual(FETCH_BEFORE);
  });
});
