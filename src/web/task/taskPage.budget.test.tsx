// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, StandingRuns, Task } from "../../shared/model.ts";
import { CONTAINER_LIST_POLL_MS } from "../../shared/container-rules.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 任務頁在假時間下跑 30 秒，每支 API 被打幾次，對預算。照 home-request-budget.test.tsx。
// 預算：每支路徑不超過同一段時間 /api/poll 的次數加 1。/api/poll 自己也套。

const POLL_PATH = "/api/poll";
const SECONDS = 30;
const N = 7;
const QUEUE = `/api/tasks/${N}/queue`;
const CONTAINERS = `/api/tasks/${N}/containers`;
// 輪清單由任務頁讀，掛載時一次；沒有正在跑的輪就不輪詢。
const RUNS = `/api/tasks/${N}/runs`;

export interface Over {
  path: string;
  count: number;
  budget: number;
}

export function overBudget(counts: Record<string, number>): Over[] {
  const budget = (counts[POLL_PATH] ?? 0) + 1;
  return Object.entries(counts)
    .filter(([, count]) => count > budget)
    .map(([path, count]) => ({ path, count, budget }));
}

const describeOver = (over: Over[]): string =>
  over.map((o) => `${o.path}：打了 ${o.count} 次，預算 ${o.budget} 次`).join("\n");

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

beforeEach(() => {
  withRuns = false;
  // jsdom 沒有版面，右欄的「在畫面上」看有沒有方塊。這裡當成在畫面上。
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => [{}] as unknown as DOMRectList);
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    // 走過分辨到上線，現在停在審查：審查在等、上線走得到，一排站裡有能點的各種站。
    line: {
      current: "審查",
      stations: (["分辨", "實作", "審查", "驗證", "上線"] as const).map((station) => ({
        station,
        visited: true,
        current: station === "審查",
        skill: "",
        label_events: [],
        comments: [],
        dispatch: null,
        trace: null,
      })),
      edges: [],
      waiting: [],
      unknown_labels: [],
    },
    label_events: [],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

const tasks = [task(N), task(8)];
const runs: StandingRuns = { ok: true, runs: [], typical: {} };

const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

// 有正在跑的輪（第 4 輪）時才由 prepared 回 runs 與 record。
let withRuns = false;

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

function prepared(path: string, pollNo: number): Response | null {
  if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
  if (path === POLL_PATH) {
    const body: PollResponse = { now: new Date(Date.parse(info.now) + pollNo * POLL_INTERVAL_MS).toISOString(), tasks, gaps: [] };
    return new Response(JSON.stringify(body));
  }
  if (path === "/api/standing/runs") return new Response(JSON.stringify(runs));
  if (path === QUEUE) return new Response(JSON.stringify({ status: "ok", events: [], enqueued: 0, removed: 0 }));
  if (path === CONTAINERS) return new Response(JSON.stringify({ status: "ok", containers: [] }));
  if (path === RUNS && withRuns) {
    const e = (n: number, result: "success" | null) => ({ n, station: "實作", started_at: `2026-01-01T00:0${n}:00Z`, result, log: "saved" });
    return new Response(JSON.stringify({ status: "ok", runs: [e(1, "success"), e(2, "success"), e(3, "success"), e(4, null)], more: false }));
  }
  if (withRuns && /^\/api\/tasks\/7\/runs\/\d+\/record$/.test(path)) {
    const record = { station: "實作", started_at: "2026-01-01T00:04:00Z", model: null, outcome: null, summary: null, total: null, alive: "running", source: "files", steps: [], docker_lines: null };
    return new Response(JSON.stringify({ status: "ok", record }));
  }
  return null;
}

// 站的分頁。key 是網址片段。
const tabButton = (key: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[role="tablist"][aria-label="任務的站"] [role="tab"][data-station="${key}"]`)!;

type Step = { tab: string } | { seconds: number } | { snapshot: string } | { scroll: number } | { hash: string };

// 掛 App 在 #/task/<N>，照 steps 依序切站或推進秒數。fetch 全被取代，不連網路。
// 回傳每支路徑的次數。
async function run(
  steps: Step[],
  hash = `#/task/${N}`,
): Promise<{ counts: Record<string, number>; total: number; snapshots: Record<string, Record<string, number>> }> {
  window.location.hash = hash;
  const counts: Record<string, number> = {};
  const snapshots: Record<string, Record<string, number>> = {};
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = pathOf(String(input));
    counts[path] = (counts[path] ?? 0) + 1;
    return prepared(path, counts[POLL_PATH] ?? 0) ?? new Response("沒有預備回應", { status: 404 });
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  let total = 0;
  for (const step of steps) {
    if ("snapshot" in step) {
      snapshots[step.snapshot] = { ...counts };
    } else if ("scroll" in step) {
      const mid = document.querySelector<HTMLElement>(".three-col-mid")!;
      for (let i = 0; i < step.scroll; i++) {
        await act(async () => {
          mid.dispatchEvent(new Event("scroll"));
          window.dispatchEvent(new Event("scroll"));
        });
      }
    } else if ("hash" in step) {
      await act(async () => {
        window.location.hash = step.hash;
        await vi.advanceTimersByTimeAsync(0);
      });
    } else if ("tab" in step) {
      const t = tabButton(step.tab);
      expect(t, `找不到站「${step.tab}」`).toBeTruthy();
      await act(async () => t.click());
    } else {
      for (let s = 0; s < step.seconds; s++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      total += step.seconds;
    }
  }
  return { counts, total, snapshots };
}

// 任務頁以外本來就有的請求（外框、鈴鐺、說明），不算分頁新增的。
// 其餘每支都要有名字：多一支沒列的就紅。
const KNOWN = new Set([
  "/api/load",
  // 直接開任務網址：整座工廠之前先讀單筆一次（specs/task-direct-open）。
  `/api/tasks/${N}/load`,
  POLL_PATH,
  "/api/standing/runs",
  "/api/notify-watch",
  "/api/notifications",
  "/api/glossary",
  "/api/specs",
  "/api/quota",
  "/api/dispatch",
  "/api/settings",
  "/api/version",
  // 每一台機器的狀況，跟版本同一個 tick（specs/multi-machine）。
  "/api/machines",
  "/api/relations",
  // 派工暫停：App 自己的計時器，每 10 秒一次（specs/dispatch-paused B2）。
  "/api/dispatch-halt",
]);

// 歷史：開任務頁讀一次，右欄與歷史頁共用。每個任務頁都有，所以每一條預算都准它，並限一次。
const HISTORY = `/api/tasks/${N}/history`;
const unexpected = (counts: Record<string, number>, allowed: string[] = []): string[] => {
  expect(counts[HISTORY] ?? 0, `歷史不超過 1 次。${JSON.stringify(counts)}`).toBeLessThanOrEqual(1);
  return Object.keys(counts).filter((p) => !KNOWN.has(p) && p !== HISTORY && !allowed.includes(p));
};

describe("overBudget", () => {
  it("超過 /api/poll 次數加 1 的路徑列出來，/api/poll 自己也套", () => {
    expect(overBudget({ "/api/poll": 2, "/api/a": 3, "/api/b": 4 })).toEqual([{ path: "/api/b", count: 4, budget: 3 }]);
    expect(overBudget({ "/api/poll": 1 })).toEqual([]);
    expect(overBudget({ "/api/a": 2 })).toEqual([{ path: "/api/a", count: 2, budget: 1 }]);
  });
});

describe("任務頁 30 秒的請求預算", () => {
  it("等你決定的那一站開著：queue 是 0，containers 只有警示那一份輪詢，/api/poll 在預算內，沒有其他新請求", async () => {
    const { counts } = await run([{ seconds: SECONDS }], `#/task/${N}/review`);
    expect(tabButton("review").getAttribute("aria-selected"), "沒有開在審查").toBe("true");
    const all = JSON.stringify(counts);
    expect(counts[POLL_PATH] ?? 0, `30 秒內 /api/poll 一次都沒打，計次環境沒有跑起來。${all}`).toBeGreaterThan(0);
    expect(counts[POLL_PATH] ?? 0, `/api/poll 超過 30 / 間隔 + 1 次。${all}`).toBeLessThanOrEqual((SECONDS * 1000) / POLL_INTERVAL_MS + 1);
    expect(counts[QUEUE] ?? 0, all).toBe(0);
    // 審查站拿掉 Ask（task-middle-column 6.6），警示跟著沒有；containers 不超過 30 秒除以間隔再加 1 次。
    expect(counts[CONTAINERS] ?? 0, `containers 超過 30 / 間隔 + 1 次。${all}`).toBeLessThanOrEqual((SECONDS * 1000) / CONTAINER_LIST_POLL_MS + 1);
    expect(unexpected(counts, [CONTAINERS, RUNS]), all).toEqual([]);
    expect(counts[RUNS] ?? 0, `runs 掛載讀一次，不輪詢。${all}`).toBe(1);
    const over = overBudget(counts);
    expect(over, `超過預算的路徑：\n${describeOver(over)}\n${all}`).toEqual([]);
  });

  it("切到上線：queue 恰好 1 次，切回再切去仍是 1 次", async () => {
    const { counts, total } = await run([
      { seconds: 2 },
      { tab: "ship" },
      { seconds: 5 },
      { tab: "review" },
      { seconds: 5 },
      { tab: "ship" },
      { seconds: 5 },
      { tab: "triage" },
      { seconds: 5 },
      { tab: "ship" },
      { seconds: 8 },
    ]);
    const all = JSON.stringify(counts);
    expect(counts[QUEUE] ?? 0, all).toBe(1);
    // containers 不超過預算（審查站已拿掉 Ask，不一定讀）。
    expect(unexpected(counts, [CONTAINERS, QUEUE, RUNS]), all).toEqual([]);
    // containers 每次掛上讀一次（審查、上線、審查、上線、上線 = 5 次），再加每 CONTAINER_LIST_POLL_MS 一次。
    const mounts = 5;
    expect(counts[CONTAINERS] ?? 0, `containers 超過 掛上次數 + 總秒數 / 間隔。${all}`).toBeLessThanOrEqual(
      mounts + Math.floor((total * 1000) / CONTAINER_LIST_POLL_MS),
    );
    const { [CONTAINERS]: _skip, ...rest } = counts;
    const over = overBudget({ ...rest, [POLL_PATH]: counts[POLL_PATH] ?? 0 });
    expect(over, `超過預算的路徑：\n${describeOver(over)}\n${all}`).toEqual([]);
  });

  it("換七次步驟：fetch 總數不超過寫死的上限，沒有 queue，/api/poll 只有一個", async () => {
    const { counts } = await run(
      ["triage", "implement", "review", "triage", "implement", "review", "triage"].map((tab) => ({ tab })),
    );
    const all = JSON.stringify(counts);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    // 上限是寫死的：載入與外框本來就有的請求加上審查、實作各掛上時讀的那幾支。步驟多讀一支就會超過。
    expect(total, `fetch 總數超過上限 20。${all}`).toBeLessThanOrEqual(20);
    expect(counts[QUEUE] ?? 0, all).toBe(0);
    expect(counts[POLL_PATH] ?? 0, all).toBeLessThanOrEqual(1);
    // 實作站讀 PR 細節，換回來不重讀（detailCache）：只有 1 次。
    expect(counts["/api/tasks/7/pull-detail"] ?? 0, all).toBeLessThanOrEqual(1);
    expect(unexpected(counts, [CONTAINERS, RUNS, "/api/tasks/7/pull-detail"]), all).toEqual([]);
  });

  it("切換跟隨與暫停：fetch 總數與只換步驟時同一個上限，沒有新請求", async () => {
    const followBtn = (): HTMLElement => document.querySelector<HTMLElement>('[data-part="follow"]')!;
    const { counts } = await run([
      { tab: "triage" },
      { tab: "review" },
      { tab: "triage" },
      { seconds: 1 },
      { hash: `#/task/${N}` },
    ]);
    expect(followBtn().dataset.f).toBe("on");
    const all = JSON.stringify(counts);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total, `fetch 總數超過上限 20。${all}`).toBeLessThanOrEqual(20);
    expect(counts[QUEUE] ?? 0, all).toBe(0);
    expect(unexpected(counts, [CONTAINERS, RUNS]), all).toEqual([]);
  });

  it("目錄不多發請求：換七次步驟、捲動 50 次，fetch 總數與只換步驟時同一個上限", async () => {
    const { counts } = await run([
      ...["triage", "implement", "review", "triage", "implement", "review", "triage"].map((tab) => ({ tab })),
      { scroll: 50 },
    ]);
    const all = JSON.stringify(counts);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total, `fetch 總數超過上限 20。${all}`).toBeLessThanOrEqual(20);
    expect(counts[QUEUE] ?? 0, all).toBe(0);
    expect(counts[POLL_PATH] ?? 0, all).toBeLessThanOrEqual(1);
    expect(unexpected(counts, [CONTAINERS, RUNS, "/api/tasks/7/pull-detail"]), all).toEqual([]);
  });

  it("沒開過上線就沒有 queue，切到分辨也不讀", async () => {
    // 預設開在現在的站（審查），警示讀過 containers；切到分辨之後不再讀。
    const { counts, snapshots } = await run([{ seconds: 3 }, { tab: "triage" }, { snapshot: "切過去" }, { seconds: 25 }]);
    const all = JSON.stringify(counts);
    expect(tabButton("triage").getAttribute("aria-selected"), "沒有開在分辨").toBe("true");
    expect(counts[QUEUE] ?? 0, all).toBe(0);
    expect(counts[CONTAINERS] ?? 0, `分辨開著不該再讀 containers。${all}`).toBe(snapshots["切過去"]![CONTAINERS] ?? 0);
    expect(unexpected(counts, [CONTAINERS, RUNS]), all).toEqual([]);
  });
});

describe("執行紀錄的請求預算（第 4 塊）", () => {
  const recordPath = (n: number): string => `/api/tasks/${N}/runs/${n}/record`;
  const records = (counts: Record<string, number>): string[] => Object.keys(counts).filter((p) => p.endsWith("/record"));

  it("換七次步驟、開三輪：GET runs 恰一次，record 只對開過的輪各一次（外加正在跑的那一輪）", async () => {
    withRuns = true;
    const { counts } = await run([
      ...["triage", "implement", "review", "triage", "implement", "review", "triage"].map((tab) => ({ tab })),
      { hash: `#/task/${N}/run/1` },
      { hash: `#/task/${N}/run/2` },
      { hash: `#/task/${N}/run/3` },
    ]);
    const all = JSON.stringify(counts);
    expect(counts[RUNS] ?? 0, all).toBe(1);
    // 中欄不再列之前跑過的輪（#2537），record 只在開那一輪的頁面讀一次。
    for (const n of [1, 2, 3]) expect(counts[recordPath(n)] ?? 0, `第 ${n} 輪。${all}`).toBe(1);
    // 沒開過的輪（第 4 輪是正在跑的，由右欄讀）。
    expect(records(counts).sort(), all).toEqual([recordPath(1), recordPath(2), recordPath(3), recordPath(4)]);
  });

  it("有正在跑的輪：60 秒 record 不超過 13 次，而且只對那一輪", async () => {
    withRuns = true;
    const { counts } = await run([{ seconds: 60 }]);
    const all = JSON.stringify(counts);
    expect(records(counts), all).toEqual([recordPath(4)]);
    expect(counts[recordPath(4)] ?? 0, `record 超過 13 次。${all}`).toBeLessThanOrEqual(13);
    expect(counts[recordPath(4)] ?? 0, all).toBeGreaterThanOrEqual(2);
    expect(counts[RUNS] ?? 0, all).toBe(1);
  });

  it("請求預算（right-column-trim）：右欄沒有執行紀錄，輪清單 GET 不超過 1 次，record GET 不超過 5 秒一次", async () => {
    withRuns = true;
    const { counts } = await run([{ seconds: SECONDS }]);
    const all = JSON.stringify(counts);
    expect(counts[RUNS] ?? 0, `輪清單超過 1 次。${all}`).toBeLessThanOrEqual(1);
    // 30 秒內每 5 秒一次，加掛載時的第一次。
    expect(counts[recordPath(4)] ?? 0, `record 超過 5 秒一次。${all}`).toBeLessThanOrEqual(SECONDS / 5 + 1);
    expect(document.querySelector('[data-info="runs"]'), "右欄還有執行紀錄一區").toBeNull();
  });
});

describe("失敗訊息", () => {
  it("超過上限就紅，訊息含路徑與次數", () => {
    const over = overBudget({ [POLL_PATH]: 0, [QUEUE]: 2 });
    expect(over.map((o) => o.path)).toEqual([QUEUE]);
    expect(describeOver(over)).toContain(`${QUEUE}：打了 2 次，預算 1 次`);
    expect(unexpected({ "/api/new-thing": 1 })).toEqual(["/api/new-thing"]);
  });
});
