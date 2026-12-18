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

const call = (over: Partial<RunCall> = {}): RunCall => ({ name: "Bash", input: "ls", status: "ok", error: null, ...over });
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

describe("RunView", () => {
  it("成功：總覽有結果、跑多久、token 加總、約略費用、模型", async () => {
    const host = await show(ok(record()));
    expect(host.textContent).toContain("成功");
    expect(host.textContent).toContain("2 分 5 秒");
    expect(host.textContent).toContain("10");
    expect(host.textContent).toContain("約 $1.50");
    expect(host.textContent).toContain("claude-x");
    expect(host.textContent).toContain("做完了");
    expect(host.textContent).toContain("約 $0.12");
    expect(host.textContent).toContain("1,234");
  });

  it("失敗有訊息：標失敗並顯示訊息", async () => {
    const host = await show(ok(record({ outcome: "failure", steps: [step([call({ status: "failed", error: { kind: "text", text: "壞了 exit 1" } })])] })));
    expect(host.textContent).toContain("失敗");
    expect(host.querySelector(".run-call-error")?.textContent).toBe("壞了 exit 1");
  });

  it("失敗沒有訊息：寫沒有存錯誤訊息", async () => {
    const host = await show(ok(record({ steps: [step([call({ status: "failed", error: { kind: "not-saved" } })])] })));
    expect(host.textContent).toContain("沒有存錯誤訊息");
  });

  it("被擋與失敗分開", async () => {
    const host = await show(ok(record({ steps: [step([call({ status: "blocked" }), call({ status: "failed" })])] })));
    expect(host.querySelector('[data-status="blocked"]')?.textContent).toContain("被擋");
    expect(host.querySelector('[data-status="blocked"]')?.textContent).not.toContain("失敗");
    expect(host.querySelector('[data-status="failed"]')?.textContent).toContain("失敗");
  });

  it("沒有總結、沒有動作", async () => {
    const host = await show(ok(record({ summary: null, steps: [] })));
    expect(host.textContent).toContain("這一輪沒有總結");
    expect(host.textContent).toContain("這一輪沒有存動作");
  });

  it("缺值寫沒有，不是 0", async () => {
    const host = await show(ok(record({ total: null, model: null, started_at: null })));
    expect(host.querySelector(".run-span")?.textContent).toBe("沒有");
    expect(host.textContent).toContain("沒有");
  });

  it("no-record 與 unreadable 字不同", async () => {
    const a = await show({ status: "no-record", reason: "沒檔" });
    expect(a.textContent).toContain("這一輪沒有存執行紀錄：沒檔");
    document.body.innerHTML = "";
    const b = await show({ status: "unreadable", reason: "壞檔" });
    expect(b.textContent).toContain("讀不到：壞檔");
    expect(b.textContent).not.toContain("沒有存執行紀錄");
  });

  it("只看失敗", async () => {
    const host = await show(ok(record({ steps: [step([call({ name: "OkCall" }), call({ name: "BadCall", status: "failed" })])] })));
    expect(host.textContent).toContain("OkCall");
    const box = host.querySelector<HTMLInputElement>(".run-only-failed input[type=checkbox]")!;
    await act(async () => {
      box.click();
    });
    expect(host.textContent).not.toContain("OkCall");
    expect(host.textContent).toContain("BadCall");
  });

  it("超過 100 個動作全都在清單裡，清單自己捲動", async () => {
    const calls = Array.from({ length: 120 }, (_, i) => call({ name: `C${i}` }));
    const host = await show(ok(record({ steps: [step(calls)] })));
    expect(host.querySelectorAll(".run-call").length).toBe(120);
    expect(host.querySelector(".run-calls-scroll")).not.toBeNull();
  });

  it("含 HTML 的內容當純文字", async () => {
    const host = await show(ok(record({ summary: "<img src=x onerror=alert(1)>", steps: [step([call({ input: "<b>x</b>" })])] })));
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
