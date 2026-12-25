// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { RunCall, RunRecord, RunStep } from "../../../shared/run-record.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunCalls } from "./RunCalls.tsx";
import { RunLastSaid } from "./RunLastSaid.tsx";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const call: RunCall = { name: "Bash", input: '{"command":"ls"}', status: "ok", error: null, started_at_ms: null, duration_ms: null };
const steps: RunStep[] = [{ calls: [call], tokens: null, cost_usd: null, cost_approx: true }];
const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  station: "實作",
  started_at: "2026-12-01T01:00:00Z",
  model: "Sonnet 5.5",
  outcome: "success",
  summary: "做完了",
  total: { cost_usd: 0.31, duration_ms: 1000, tokens: { input: 1, output: 2, cache_read: 3, cache_creation: 4 } },
  alive: "gone",
  source: "files",
  steps: [],
  docker_lines: null,
  ...over,
});

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}

describe("RunLastSaid", () => {
  it("Markdown 排好版", async () => {
    const h = await mount(<RunLastSaid record={record({ summary: "## 這次做了什麼\n\n- 甲\n- 乙\n\n**粗**" })} />);
    expect(h.querySelector(".run-last-said h2")?.textContent).toBe("這次做了什麼");
    expect(h.querySelectorAll(".run-last-said li").length).toBe(2);
    expect(h.querySelector(".run-last-said strong")?.textContent).toBe("粗");
    expect(h.textContent).toContain("工人最後說");
  });

  it("畫在動作下面", async () => {
    const h = await mount(<RunCalls steps={steps} record={record()} />);
    const list = h.querySelector(".run-fold")!;
    const said = h.querySelector(".run-last-said")!;
    expect(said).not.toBeNull();
    expect(list.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(h.querySelectorAll(".run-last-said").length).toBe(1);
  });

  it("跑著（outcome 是 null）不畫", async () => {
    const h = await mount(<RunLastSaid record={record({ alive: "running", outcome: null })} />);
    expect(h.querySelector(".run-last-said")).toBeNull();
  });

  it("沒有 record、summary 是 null 或空，不畫", async () => {
    for (const r of [null, record({ summary: null }), record({ summary: "" })]) {
      const h = await mount(<RunLastSaid record={r} />);
      expect(h.querySelector(".run-last-said")).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("沒有「工廠回饋」那一節", async () => {
    const h = await mount(<RunLastSaid record={record({ summary: "做完了。\n\n## 工廠回饋\n\n- 缺：x" })} />);
    expect(h.textContent).toContain("做完了。");
    expect(h.textContent).not.toContain("工廠回饋");
    expect(h.textContent).not.toContain("缺：x");
  });

  it("去掉「工廠回饋」之後是空的，不畫", async () => {
    const h = await mount(<RunLastSaid record={record({ summary: "## 工廠回饋\n\n- 缺：x" })} />);
    expect(h.querySelector(".run-last-said")).toBeNull();
  });

  it("樣式沒有左線", () => {
    const css = readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8");
    const blocks = [...css.matchAll(/\.run-last-said(?:-label)?\s*\{([^}]*)\}/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    for (const [, body] of blocks) expect(body).not.toMatch(/border-left/);
  });
});
