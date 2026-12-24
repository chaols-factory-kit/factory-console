// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { calibrateMs, minOf, normalizedMs, SAMPLES } from "./renderCost.ts";
import { RERENDER_BUDGET_MS, RUNNING_LOG_FALLBACK_AT } from "./runningLog.ts";
import { StationRunningLog } from "./StationRunningLog.tsx";

// 請求預算與重畫時間（specs/station-running-log/design.md 9）。
// 量到的數字用 console.info 印出來，寫進 PR 內文。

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
let recordFetches = 0;

beforeEach(() => {
  recordFetches = 0;
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    if (path.endsWith("/record")) recordFetches += 1;
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const calls = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    name: i % 3 === 0 ? "Bash" : "Read",
    input: i % 3 === 0 ? `gh issue view ${i} --json title,body,labels,comments` : `src/web/task/stations/file-${i}.tsx`,
    status: "ok",
    error: null,
  }));
const stepsOf = (n: number) =>
  Array.from({ length: Math.ceil(n / 10) }, (_, s) => ({
    calls: calls(n).slice(s * 10, s * 10 + 10),
    tokens: { input: 1200, output: 340, cache_read: 8000, cache_creation: 500 },
    cost_usd: 0.012,
    cost_approx: true,
  }));
const shareOf = (n: number) => ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps: stepsOf(n) } } } }) as unknown as RunShare;

async function render(count: number): Promise<void> {
  await act(async () => {
    root.render(
      <Providers>
        <StationRunningLog share={shareOf(count)} />
      </Providers>,
    );
  });
}

describe("三站的執行紀錄框：重畫時間", () => {
  it(`${RUNNING_LOG_FALLBACK_AT} 個動作接上 1 個新動作的重畫不超過 ${RERENDER_BUDGET_MS} 毫秒`, async () => {
    const n = RUNNING_LOG_FALLBACK_AT;
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    // 每次量之前先還原到 n-1 個動作，再量接上第 n 個的那一次重畫，取最小。
    const rawMs = await minOf(SAMPLES, async () => {
      await render(n - 1);
      const t0 = performance.now();
      await render(n);
      return performance.now() - t0;
    });
    expect(host.querySelectorAll(".run-call")).toHaveLength(12); // 新版最多畫最近 12 列
    const calibMs = calibrateMs();
    const ms = normalizedMs(rawMs, calibMs);
    console.info(
      `[station-running-log 量測] 動作 ${n} 個：重畫原始 ${rawMs.toFixed(1)} 毫秒，校準 ${calibMs.toFixed(2)} 毫秒，換算後 ${ms.toFixed(1)} 毫秒，退回線 ${RUNNING_LOG_FALLBACK_AT}`,
    );
    expect(ms).toBeLessThanOrEqual(RERENDER_BUDGET_MS);
  });
});

describe("三站的執行紀錄框：請求預算", () => {
  // 框只讀右欄交來的 share.live。單獨掛上框，一段時間內不該有任何 record 請求，
  // 與沒有中欄時右欄單獨讀的次數相同（框不多發）。寫死的上限是 0：多一次就紅。
  const MAX_RECORD_FETCHES = 0;
  it("掛上去之後不發 record 請求", async () => {
    vi.useFakeTimers();
    try {
      const host = document.createElement("div");
      document.body.append(host);
      root = createTestRoot(host);
      await render(50);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(recordFetches).toBeLessThanOrEqual(MAX_RECORD_FETCHES);
    } finally {
      vi.useRealTimers();
    }
  });
});
