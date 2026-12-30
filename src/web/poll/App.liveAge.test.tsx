// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box, Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, box: Box): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], stations: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

let fetched: string[] = [];
let pollAnswers: (() => Response)[] = [];
let pollDefault: () => Response;

const good = (now: string): (() => Response) => () => new Response(JSON.stringify({ now, tasks: [], gaps: [] } satisfies PollResponse));
const bad = (): Response => new Response("讀取失敗", { status: 502 });

function stub(): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [task(7, "審查關卡")] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    fetched.push(url);
    if (url.startsWith("/api/poll")) return (pollAnswers.shift() ?? pollDefault)();
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  fetched = [];
  pollAnswers = [];
  pollDefault = bad;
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

async function mount(): Promise<HTMLElement> {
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
  return host;
}

const cell = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('header.top-bar [data-top="live-age"]');
const go = (hash: string): Promise<void> =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

describe("頂端即時資料更新時間（App 接線）", () => {
  it("產線、任務頁、用量三頁有；更新日誌沒有；還沒重讀成功時用打開頁面的時間算秒數", async () => {
    stub();
    const host = await mount();
    expect(cell(host)!.textContent).toMatch(/^\d+ 秒前更新$/);
    await wait(3000);
    expect(cell(host)!.textContent).toMatch(/^[3-9] 秒前更新$/);
    await go("#/task/7");
    expect(cell(host)).not.toBeNull();
    await go("#/usage");
    expect(cell(host)).not.toBeNull();
    await go("#/update-log");
    expect(cell(host)).toBeNull();
  });

  it("失敗：頂端是警告且原本橫幅仍在；下一次重讀成功後兩者一起消失", async () => {
    stub();
    pollAnswers.push(bad);
    pollAnswers.push(good("2026-01-01T03:20:30Z"));
    const host = await mount();
    await wait(10000);
    expect(cell(host)!.textContent).toMatch(/資料停在 \d\d:\d\d/);
    expect(host.querySelector(".stale-banner")).not.toBeNull();
    await wait(10000);
    expect(cell(host)!.textContent).toMatch(/^\d+ 秒前更新$/);
    expect(host.querySelector(".stale-banner")).toBeNull();
  });

  it("請求預算：跑一分鐘，這一格在，重讀次數不超過寫死的上限，也沒有多出別的請求", async () => {
    stub();
    pollDefault = good("2026-01-01T03:20:30Z");
    const host = await mount();
    const before = fetched.length;
    await wait(60_000);
    expect(cell(host)).not.toBeNull();
    const after = fetched.slice(before);
    // 10 秒一次，一分鐘最多 6 次（加上開頭那一次的邊界，上限 7）。
    expect(after.filter((u) => u.startsWith("/api/poll")).length).toBeLessThanOrEqual(7);
    // 一分鐘內所有請求（重讀、通知計數、執行紀錄等）的總數上限，寫死。這一格不發請求，超過就紅。
    // 23 是量到的次數；其中這一格貢獻 0。/api/machines 跟著重讀一輪一次（specs/multi-machine），上限同 /api/poll。
    expect(after.filter((u) => u === "/api/machines").length).toBeLessThanOrEqual(7);
    // 派工暫停有自己的計時器，每 10 秒一次（specs/dispatch-paused），單獨算；其他請求的上限不變。
    const halt = after.filter((u) => u === "/api/dispatch-halt").length;
    expect(halt).toBeLessThanOrEqual(7);
    // 待決定的升級卡每 30 秒讀一次（specs/scaffold-diff），一樣單獨算。
    const scaffold = after.filter((u) => u === "/api/scaffold-diff").length;
    expect(scaffold).toBeLessThanOrEqual(2);
    expect(after.length - halt - scaffold).toBeLessThanOrEqual(23);
  });
});
