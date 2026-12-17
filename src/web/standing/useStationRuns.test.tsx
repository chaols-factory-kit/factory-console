// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, useEffect, useState } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { StandingRuns, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { asPollStamp, type PollStamp } from "../poll/stamps.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StatusRow } from "./StatusRow.tsx";
import { useStationRuns } from "./useStationRuns.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const T0 = "2026-01-10T12:00:00Z";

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
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const okRuns = (startedAt: string): StandingRuns => ({
  ok: true,
  runs: [{ task: 4, station: "實作", started_at: startedAt }],
  typical: {},
});

function stubFetch(body: () => Response): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) => (url === "/api/standing/runs" ? body() : new Response("{}", { status: 404 })));
  vi.stubGlobal("fetch", f);
  return f;
}
const runCalls = (f: ReturnType<typeof vi.fn>): number =>
  f.mock.calls.filter((c) => String((c as unknown[])[0]) === "/api/standing/runs").length;

// 每秒自己換 now 的外殼，pollAt 由外面給。
let seen: StandingRuns | null | undefined;
function Probe({ pollAt }: { pollAt: PollStamp | null }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  seen = useStationRuns(pollAt);
  return null;
}

async function mountProbe(pollAt: string | null): Promise<Root> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Probe pollAt={pollAt === null ? null : asPollStamp(pollAt)} />);
  });
  return root;
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("useStationRuns 依輪詢時間重讀", () => {
  it("走過多個一秒不重讀；pollAt 換一次才多一次", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const f = stubFetch(() => new Response(JSON.stringify(okRuns(T0))));
    const root = await mountProbe("a");
    expect(runCalls(f)).toBe(1);
    await tick(5000);
    expect(runCalls(f)).toBe(1);
    await act(async () => { root.render(<Probe pollAt={asPollStamp("b")} />); });
    expect(runCalls(f)).toBe(2);
    await tick(3000);
    expect(runCalls(f)).toBe(2);
    expect(seen?.ok).toBe(true);
  });

  it("unmount 之後走時鐘或換 pollAt，次數不增加", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const f = stubFetch(() => new Response(JSON.stringify(okRuns(T0))));
    const root = await mountProbe("a");
    await act(async () => { root.unmount(); });
    await tick(5000);
    expect(runCalls(f)).toBe(1);
  });

  it("fetch 失敗回 null", async () => {
    stubFetch(() => new Response("{}", { status: 500 }));
    await mountProbe("a");
    expect(seen).toBeNull();
  });

  it("還沒回來是 undefined，進行中卡寫「讀取中」，不是紅字讀取失敗", async () => {
    stubFetch(() => new Response("{}", { status: 500 }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    let release: () => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((res) => { release = () => res(new Response("{}", { status: 500 })); })));
    await act(async () => {
      root.render(<Providers><StatusRow tasks={[]} now={T0} pollAt={null} gaps={[]} /></Providers>);
    });
    const lower = (): string => host.querySelector('[data-cell="running"] .status-lower')!.textContent ?? "";
    expect(lower()).toBe("");
    expect(host.querySelector('[data-cell="running"] .status-lower [role="status"]')).not.toBeNull();
    expect(host.querySelector('[data-cell="running"] .status-lower .skel')).not.toBeNull();
    await act(async () => { release(); });
    expect(host.querySelector('[data-cell="running"] .status-lower .skel')).toBeNull();
    expect(lower()).toBe("讀取失敗");
  });

  it("pollAt 是 null：只讀一次，不丟錯", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const f = stubFetch(() => new Response(JSON.stringify(okRuns(T0))));
    await mountProbe(null);
    await tick(4000);
    expect(runCalls(f)).toBe(1);
  });
});

describe("狀態那一格的站內時間仍每秒走", () => {
  const t4 = {
    number: 4, title: "t", body: "", state: "open", status_labels: [], kind_labels: [],
    line: { waiting: [], unknown_labels: [] }, label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T11:00:00Z" },
    pulls: [], severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;

  async function mountRow(tasks: Task[], now: string, pollAt: string | null): Promise<{ host: HTMLElement; root: Root }> {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<Providers><StatusRow tasks={tasks} now={now} pollAt={pollAt === null ? null : asPollStamp(pollAt)} gaps={[]} /></Providers>);
    });
    return { host, root };
  }
  const subText = (host: HTMLElement): string => host.querySelector('[data-cell="running"] .status-lower')!.textContent ?? "";

  it("now 前進：站內時間變大，請求次數不增加", async () => {
    const f = stubFetch(() => new Response(JSON.stringify(okRuns("2026-01-10T11:59:00Z"))));
    const { host, root } = await mountRow([t4], "2026-01-10T12:00:00Z", "p1");
    expect(subText(host)).toContain("1分");
    await act(async () => {
      root.render(<Providers><StatusRow tasks={[t4]} now="2026-01-10T12:02:00Z" pollAt={asPollStamp("p1")} gaps={[]} /></Providers>);
    });
    expect(subText(host)).toContain("3分");
    expect(runCalls(f)).toBe(1);
  });

  it("runs 換新清單：照新清單重算", async () => {
    let started = "2026-01-10T11:59:00Z";
    stubFetch(() => new Response(JSON.stringify(okRuns(started))));
    const { host, root } = await mountRow([t4], "2026-01-10T12:00:00Z", "p1");
    expect(subText(host)).toContain("1分");
    started = "2026-01-10T11:00:00Z";
    await act(async () => {
      root.render(<Providers><StatusRow tasks={[t4]} now="2026-01-10T12:00:00Z" pollAt={asPollStamp("p2")} gaps={[]} /></Providers>);
    });
    expect(subText(host)).toContain("1時");
  });

  it("沒有進行中任務：空狀態寫「沒有任務」，筆數是 0", async () => {
    stubFetch(() => new Response(JSON.stringify({ ok: true, runs: [], typical: {} })));
    const { host } = await mountRow([], T0, "p1");
    expect(subText(host)).toBe("沒有任務");
    expect(host.querySelector('[data-cell="running"] [data-count]')!.textContent).toBe("0");
  });
});

describe("初始資料", () => {
  it("seed/dispatch-running.json 至少一筆進行中", () => {
    const rec = JSON.parse(readFileSync(join(ROOT, "seed", "dispatch-running.json"), "utf8")) as Record<string, unknown>;
    expect(Object.keys(rec).length).toBeGreaterThanOrEqual(1);
  });
});
