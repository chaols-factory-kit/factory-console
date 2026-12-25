// @vitest-environment jsdom
import { act, Profiler } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";

// 請求預算與畫的列數（specs/task-run-log/design.md 9）。
// 換上新版的執行紀錄之後，fetch 次數與換之前一樣：零新增。動作再多也最多畫 12 列。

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
let fetches = 0;

beforeEach(() => {
  fetches = 0;
  vi.stubGlobal("fetch", async () => {
    fetches += 1;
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
const shareOf = (n: number) =>
  ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps: stepsOf(n), alive: "running", outcome: null, summary: null, model: null, total: null } } } }) as unknown as RunShare;

async function render(count: number): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <StationRunningLog share={shareOf(count)} />
      </Providers>,
    );
  });
  return host;
}

describe("三站的執行紀錄框：畫的列數", () => {
  it("300 個動作縮著畫的列數不超過 1 加 1，展開畫的列數等於 300", async () => {
    const host = await render(300);
    // 縮著：一條收合加進行中那一列。
    expect(host.querySelectorAll(".run-call").length).toBeLessThanOrEqual(1 + 1);
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "展開動作")!;
    await act(async () => {
      btn.click();
    });
    expect(host.querySelectorAll(".run-call")).toHaveLength(300);
  });

  it("300 個動作展開時重畫次數不超過寫死的上限", async () => {
    const MAX_COMMITS = 4;
    let commits = 0;
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <Profiler id="log" onRender={() => (commits += 1)}>
            <StationRunningLog share={shareOf(300)} />
          </Profiler>
        </Providers>,
      );
    });
    commits = 0;
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "展開動作")!;
    await act(async () => {
      btn.click();
    });
    expect(commits).toBeLessThanOrEqual(MAX_COMMITS);
  });

  it("沒有舊清單與舊標題", async () => {
    const host = await render(30);
    expect(host.querySelector(".triage-calls-list")).toBeNull();
    expect(host.textContent).not.toContain("失敗前最後的動作");
    expect(host.textContent).not.toContain("工具呼叫");
  });
});

describe("三站的執行紀錄框：請求預算", () => {
  // 框只讀右欄交來的 share.live。單獨掛上框，一段時間內不該有任何請求，
  // 與換新版之前相同：零新增。寫死的上限是 0：多一次就紅。
  const MAX_FETCHES = 0;
  it("掛上去之後不發請求", async () => {
    vi.useFakeTimers();
    try {
      await render(50);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(fetches).toBeLessThanOrEqual(MAX_FETCHES);
    } finally {
      vi.useRealTimers();
    }
  });
});
