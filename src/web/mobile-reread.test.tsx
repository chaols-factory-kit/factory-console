// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../shared/model.ts";
import { POLL_INTERVAL_MS } from "../shared/poll.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { asSpecLoad } from "./load/specLoadStub.ts";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 手機的待決定頁、產線頁、已完成頁、規格頁與答覆頁接重讀；其他手機頁不接。

const POLL_PATH = "/api/poll";

beforeAll(() => {
  // 手機寬度：matchMedia 一律說符合。
  window.matchMedia = ((query: string) => ({
    matches: true,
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
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, title = `任務${n}`): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], unknown_labels: [], stations: [] },
    label_events: [],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

const firstTasks = [task(7, "第一版七號")];
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: firstTasks },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

interface Harness {
  counts: Record<string, number>;
  step: (seconds: number) => Promise<void>;
  go: (hash: string) => Promise<void>;
  // 之後的 /api/poll 回這一份；null 表示回 500。
  setPoll: (tasks: Task[] | null) => void;
}

async function mount(hash: string): Promise<Harness> {
  const counts: Record<string, number> = {};
  let pollTasks: Task[] | null = [task(7, "第一版七號"), task(8, "重讀來的八號")];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = pathOf(String(input));
    counts[path] = (counts[path] ?? 0) + 1;
    if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (path === "/api/specs/demo" || path === "/api/specs/demo/load") {
      const sj = { approvals: { requirements: { generated: true, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } } };
      const res = new Response(
        JSON.stringify({ name: "demo", issue: 7, spec_json: { content: JSON.stringify(sj), sha: "S" }, files: { "requirements.md": { content: "需求全文", sha: "R" } } }),
      );
      return path.endsWith("/load") ? asSpecLoad(res) : res;
    }
    if (path === POLL_PATH) {
      if (pollTasks === null) return new Response("壞了", { status: 500 });
      const body: PollResponse = { now: new Date(Date.parse(info.now) + (counts[POLL_PATH] ?? 0) * POLL_INTERVAL_MS).toISOString(), tasks: pollTasks, gaps: [] };
      return new Response(JSON.stringify(body));
    }
    return new Response("沒有預備回應", { status: 404 });
  });
  window.location.hash = hash;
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
  const step = async (seconds: number): Promise<void> => {
    for (let s = 0; s < seconds; s++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
  };
  const go = async (to: string): Promise<void> => {
    await act(async () => {
      window.location.hash = to;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      await vi.advanceTimersByTimeAsync(0);
    });
  };
  return {
    counts,
    step,
    go,
    setPoll: (t) => {
      pollTasks = t;
    },
  };
}

const polls = (h: Harness): number => h.counts[POLL_PATH] ?? 0;

describe("手機重讀：哪幾頁打 /api/poll", () => {
  it.each([
    ["#/m", "待決定頁"],
    ["#/m/line", "產線頁"],
    ["#/m/done", "已完成頁"],
    ["#/m/spec/demo", "規格頁"],
    ["#/m/answer/7", "答覆頁"],
  ])("%s（%s）每 10 秒打一次", async (hash) => {
    const h = await mount(hash);
    await h.step(30);
    expect(polls(h), JSON.stringify(h.counts)).toBeGreaterThanOrEqual(3);
    expect(polls(h), JSON.stringify(h.counts)).toBeLessThanOrEqual(4);
  });

  it.each(["#/m/more", "#/m/specs"])("%s 一次都不打", async (hash) => {
    const h = await mount(hash);
    await h.step(30);
    expect(polls(h), JSON.stringify(h.counts)).toBe(0);
  });

  it("離開產線頁之後不再打", async () => {
    const h = await mount("#/m/line");
    await h.step(15);
    await h.go("#/m/more");
    const before = polls(h);
    await h.step(30);
    expect(polls(h)).toBe(before);
  });
});

describe("手機重讀：資料", () => {
  it("成功後產線頁與底部筆數換成新的", async () => {
    const h = await mount("#/m/line");
    expect(document.body.textContent).not.toContain("重讀來的八號");
    await h.step(12);
    expect(document.body.textContent).toContain("重讀來的八號");
  });

  it("失敗後維持上一次", async () => {
    const h = await mount("#/m/line");
    await h.step(12);
    expect(document.body.textContent).toContain("重讀來的八號");
    h.setPoll(null);
    await h.step(25);
    expect(document.body.textContent).toContain("重讀來的八號");
  });

  it("已完成頁也接重讀：同一份清單換成新的", async () => {
    const h = await mount("#/m/done");
    expect(document.body.textContent).not.toContain("重讀來的八號");
    await h.step(12);
    // 隔壁的待決定頁拿同一份清單。
    expect(document.body.textContent).toContain("重讀來的八號");
  });

  it("離開規格頁與答覆頁之後不再打", async () => {
    const h = await mount("#/m/spec/demo");
    await h.step(15);
    await h.go("#/m/answer/7");
    await h.step(15);
    await h.go("#/m/more");
    const before = polls(h);
    await h.step(30);
    expect(polls(h)).toBe(before);
  });

  it("答覆頁重讀成功後換成新任務", async () => {
    const h = await mount("#/m/answer/8");
    expect(document.body.textContent).toContain("找不到任務 #8");
    await h.step(12);
    expect(document.body.textContent).toContain("重讀來的八號");
  });
});

describe("手機請求預算", () => {
  it("產線頁 60 秒：/api/poll 與 /api/quota 各不超過 7 次", async () => {
    const h = await mount("#/m/line");
    await h.step(60);
    expect(polls(h), JSON.stringify(h.counts)).toBeGreaterThan(0);
    expect(polls(h), JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
    expect(h.counts["/api/quota"] ?? 0, JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
  });

  it("已完成頁 60 秒：/api/poll 不超過 7 次，不另外讀 /api/quota", async () => {
    const h = await mount("#/m/done");
    await h.step(60);
    expect(polls(h), JSON.stringify(h.counts)).toBeGreaterThan(0);
    expect(polls(h), JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
    expect(h.counts["/api/quota"] ?? 0, JSON.stringify(h.counts)).toBe(0);
  });

  it("規格頁 60 秒：/api/poll 與 /api/specs/<名稱> 各不超過 7 次", async () => {
    const h = await mount("#/m/spec/demo");
    await h.step(60);
    expect(polls(h), JSON.stringify(h.counts)).toBeGreaterThan(0);
    expect(polls(h), JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
    // 第一次讀走 /load 一次；之後的重讀走原路由
    expect(h.counts["/api/specs/demo/load"] ?? 0, JSON.stringify(h.counts)).toBe(1);
    expect(h.counts["/api/specs/demo"] ?? 0, JSON.stringify(h.counts)).toBeGreaterThan(0);
    expect(h.counts["/api/specs/demo"] ?? 0, JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
  });

  it("答覆頁 60 秒：/api/poll 不超過 7 次", async () => {
    const h = await mount("#/m/answer/7");
    await h.step(60);
    expect(polls(h), JSON.stringify(h.counts)).toBeGreaterThan(0);
    expect(polls(h), JSON.stringify(h.counts)).toBeLessThanOrEqual(7);
  });
});
