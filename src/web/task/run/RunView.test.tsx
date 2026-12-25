// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunCall, RunRecord, RunRecordResult, RunStep } from "../../../shared/run-record.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunView } from "./RunView.tsx";

type Body = unknown;
let routes: Record<string, { status: number; body: Body }> = {};
let urls: { url: string; method: string }[] = [];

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
beforeEach(() => {
  routes = {};
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string }) => {
      urls.push({ url, method: init?.method ?? "GET" });
      const hit = Object.entries(routes).find(([k]) => url.endsWith(k));
      if (!hit) throw new Error(`沒有排好的回應：${url}`);
      return { ok: hit[1].status < 400, status: hit[1].status, json: async () => hit[1].body };
    }),
  );
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const call = (over: Partial<RunCall> = {}): RunCall => ({ name: "Bash", input: "ls", status: "ok", error: null, started_at_ms: null, duration_ms: null, ...over });
const step = (calls: RunCall[]): RunStep => ({
  calls,
  tokens: { input: 1000, output: 200, cache_read: 30, cache_creation: 4 },
  cost_usd: 0.123,
  cost_approx: true,
});
const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  station: "實作",
  started_at: "2026-12-01T01:00:00Z",
  model: "claude-x",
  outcome: "success",
  summary: "做完了",
  total: { cost_usd: 1.5, duration_ms: 125000, tokens: { input: 1, output: 2, cache_read: 3, cache_creation: 4 } },
  alive: "gone",
  source: "files",
  steps: [step([call()])],
  docker_lines: null,
  ...over,
});

async function show(result: RunRecordResult, run: number | "latest" = 3): Promise<HTMLElement> {
  routes["/runs"] = {
    status: 200,
    body: { status: "ok", runs: [{ n: 3, station: "實作", started_at: null, result: null, log: "saved" }], more: false },
  };
  routes["/runs/3/record"] = { status: 200, body: result };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <RunView number={7} run={run} />
      </MantineProvider>,
    );
  });
  await act(async () => {});
  return host;
}
const ok = (r: RunRecord): RunRecordResult => ({ status: "ok", record: r });
// 動作清單預設縮成一條。要看列就先點「展開動作」。
async function expandCalls(host: HTMLElement): Promise<void> {
  const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "展開動作");
  if (btn === undefined) return;
  await act(async () => {
    btn.click();
  });
}

describe("RunView", () => {
  it("成功：一份總覽有動作數、模型、token、約略費用，加上工人最後說", async () => {
    const host = await show(ok(record()));
    const overview = host.querySelector(".run-overview-line")?.textContent ?? "";
    expect(overview).toContain("1 個動作");
    expect(overview).toContain("claude-x");
    expect(overview).toContain("token 10");
    expect(overview).toContain("約 $1.50");
    expect(host.textContent).toContain("工人最後說");
    expect(host.textContent).toContain("做完了");
  });

  it("沒有第二個「執行紀錄」標題與「工具呼叫」，也沒有舊的總覽表", async () => {
    const host = await show(ok(record()));
    expect(host.textContent).not.toContain("工具呼叫");
    expect(host.textContent).not.toContain("執行紀錄");
    expect(host.querySelector("dl.run-overview")).toBeNull();
    expect(host.querySelectorAll(".run-overview-line")).toHaveLength(1);
  });

  it("單看一輪的頁：順序是總覽、動作、工人最後說，工人最後說只有一份", async () => {
    const host = await show(ok(record()));
    await expandCalls(host);
    const overview = host.querySelector(".run-overview-line")!;
    const list = host.querySelector(".run-call-list")!;
    const said = host.querySelector(".run-last-said")!;
    expect(host.querySelectorAll(".run-last-said")).toHaveLength(1);
    expect(overview.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("失敗有訊息：標失敗並顯示訊息", async () => {
    const host = await show(ok(record({ outcome: "failure", steps: [step([call({ status: "failed", error: { kind: "text", text: "壞了 exit 1" } })])] })));
    expect(host.textContent).toContain("失敗");
    expect(host.querySelector(".run-call-error")?.textContent).toBe("壞了 exit 1");
  });

  it("失敗沒有訊息：寫沒有存錯誤訊息", async () => {
    const host = await show(ok(record({ steps: [step([call({ status: "failed", error: { kind: "not-saved" } })])] })));
    await expandCalls(host);
    expect(host.textContent).toContain("沒有存錯誤訊息");
  });

  it("被擋與失敗分開", async () => {
    const host = await show(ok(record({ steps: [step([call({ status: "blocked" }), call({ status: "failed" })])] })));
    await expandCalls(host);
    expect(host.querySelector('[data-status="blocked"]')?.textContent).toContain("被擋");
    expect(host.querySelector('[data-status="blocked"]')?.textContent).not.toContain("失敗");
    expect(host.querySelector('[data-status="failed"]')?.textContent).toContain("失敗");
  });

  it("沒有總結、沒有動作：不畫工人最後說，寫沒有存動作", async () => {
    const host = await show(ok(record({ summary: null, steps: [] })));
    expect(host.textContent).not.toContain("工人最後說");
    expect(host.textContent).toContain("這一輪沒有存動作");
  });

  it("缺值不寫那一段，不寫成 0", async () => {
    const host = await show(ok(record({ total: null, model: null, started_at: null })));
    expect(host.querySelector(".run-overview-line")?.textContent).toBe("1 個動作");
  });

  it("讀取中畫骨架", async () => {
    routes["/runs/3/record"] = { status: 200, body: { status: "ok", record: record() } };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <MantineProvider>
          <RunView number={7} run={3} share={{ list: { phase: "loading" }, live: null } as never} />
        </MantineProvider>,
      );
    });
    expect(host.querySelector(".run-log-skeleton")).not.toBeNull();
  });

  it("no-record 與 unreadable 字不同", async () => {
    const a = await show({ status: "no-record", reason: "沒檔" });
    expect(a.textContent).toContain("這一輪沒有存執行紀錄");
    expect(a.textContent).not.toContain("沒檔");
    document.body.innerHTML = "";
    const b = await show({ status: "unreadable", reason: "壞檔" });
    expect(b.textContent).toContain("讀不到：壞檔");
    expect(b.textContent).not.toContain("沒有存執行紀錄");
  });

  it("沒有「只看失敗」", async () => {
    const host = await show(ok(record({ steps: [step([call({ name: "OkCall" }), call({ name: "BadCall", status: "failed" })])] })));
    await expandCalls(host);
    expect(host.textContent).toContain("OkCall");
    expect(host.textContent).not.toContain("只看失敗");
  });

  it("120 個動作：縮著不畫列，展開全畫，沒有內層捲動框", async () => {
    const calls = Array.from({ length: 120 }, (_, i) => call({ name: `C${i}` }));
    const host = await show(ok(record({ steps: [step(calls)] })));
    expect(host.querySelectorAll(".run-call").length).toBe(0);
    await expandCalls(host);
    expect(host.querySelectorAll(".run-call").length).toBe(120);
    expect(host.querySelector(".run-calls-scroll")).toBeNull();
  });

  it("含 HTML 的內容當純文字", async () => {
    const host = await show(ok(record({ summary: "<img src=x onerror=alert(1)>", steps: [step([call({ input: "<b>x</b>" })])] })));
    await expandCalls(host);
    await act(async () => {
      host.querySelector<HTMLElement>(".run-call-head")!.click();
    });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector(".run-call-input b")).toBeNull();
    expect(host.querySelector(".run-call-input")?.textContent).toBe("<b>x</b>");
  });

  it("docker 退路標明來源", async () => {
    const host = await show(ok(record({ source: "docker", steps: [], docker_lines: [{ at: null, text: "line one" }] })));
    expect(host.textContent).toContain("來自 Docker，不是存下來的檔案");
    expect(host.textContent).toContain("line one");
  });

  it("清單裡沒有那一輪：寫沒有第 k 輪", async () => {
    const host = await show(ok(record()), 9);
    expect(host.textContent).toContain("沒有第 9 輪");
  });

  it("只發 GET", async () => {
    await show(ok(record()));
    expect(urls.every((u) => u.method === "GET")).toBe(true);
  });

  it("原始碼沒有 dangerouslySetInnerHTML 與改資料的方法", () => {
    for (const f of ["RunView.tsx", "RunCalls.tsx"]) {
      const src = readFileSync(`src/web/task/run/${f}`, "utf8");
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toMatch(/method:\s*["'](POST|PUT|PATCH|DELETE)/i);
    }
  });
});
