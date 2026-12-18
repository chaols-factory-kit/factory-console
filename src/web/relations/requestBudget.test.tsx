// @vitest-environment jsdom
// 請求預算：關係一直讀不到時，十分鐘內最多發幾次請求。跑在 commands.test 裡，CI 擋得到。
// 見 specs/relations-auto-reread/design.md 8.1 與第 9 節。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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

// 退避序列加輪詢那一次：第 10 秒讀一次，之後 20、40、80、160、300 秒各一次，十分鐘內不超過 8 次。
const BUDGET = 8;
const TEN_MINUTES = 600_000;
const STEP_MS = 10_000;

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = {
  number: 7,
  title: "任務7",
  body: "",
  state: "open",
  status_labels: [],
  kind_labels: [],
  line: { waiting: [] },
  label_events: [],
  place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
  pulls: [],
  severity: { level: null, labels: [], conflict: false },
} as unknown as Task;

let relationCalls = 0;
let polls = 0;
let rate: { remaining: number; reset: string } | null = null;

function stub(): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [task] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (url.startsWith("/api/relations")) {
      relationCalls += 1;
      return new Response("boom", { status: 502 });
    }
    if (url.startsWith("/api/poll")) {
      polls += 1;
      const body = { now: new Date().toISOString(), tasks: [task], gaps: [], ...(rate ? { rate } : {}) } as unknown as PollResponse;
      return new Response(JSON.stringify(body));
    }
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  relationCalls = 0;
  polls = 0;
  rate = null;
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=10000");
  vi.useFakeTimers();
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(20);
}

describe("關係請求預算", () => {
  it("關係一直讀不到：十分鐘內請求數不超過上限，而且有在重讀", async () => {
    stub();
    await mount();
    // 輪詢一直有新的 stamp，退避期間不能因此多讀。
    for (let i = 0; i < TEN_MINUTES / STEP_MS; i++) await wait(STEP_MS);
    expect(polls, "輪詢有在跑，測試才有意義").toBeGreaterThan(20);
    expect(relationCalls).toBeGreaterThanOrEqual(3);
    expect(relationCalls).toBeLessThanOrEqual(BUDGET);
  }, 60_000);

  it("額度 out 期間：請求數是 0", async () => {
    rate = { remaining: 0, reset: "2999-01-01T00:00:00Z" };
    stub();
    await mount();
    for (let i = 0; i < TEN_MINUTES / STEP_MS; i++) await wait(STEP_MS);
    expect(polls, "輪詢有在跑，測試才有意義").toBeGreaterThan(0);
    expect(relationCalls).toBe(0);
  }, 60_000);
});
