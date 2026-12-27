// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { FULL_LOG_MAX_CALLS, FULL_LOG_RERENDER_BUDGET_MS } from "../run/liveLog.ts";
import { Spec } from "./Spec.tsx";

// 正在寫的那一份，中欄放執行紀錄（specs/task-spec-steps-live/design.md 6.3、9）。

let fetches = 0;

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
});

const f = (content: string) => ({ content, sha: "s" });
function feature(generated: boolean): SpecFeature {
  return {
    name: "demo",
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals: { requirements: { generated, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } } }), sha: "x" },
    files: generated ? { "requirements.md": f("## Overview\n\n### Requirement 1: 甲\n") } : {},
  };
}
const task = {
  number: 7,
  title: "一筆任務",
  decisions: [],
  pulls: [],
  status_labels: [],
  line: { stations: [] },
  place: { box: "規格", state: "running" },
} as unknown as Task;

const calls = (n: number) => Array.from({ length: n }, (_, i) => ({ name: "Read", input: `file-${i}`, status: "ok", error: null }));
const stepsOf = (n: number) => Array.from({ length: Math.ceil(n / 10) }, (_, s) => ({ calls: calls(n).slice(s * 10, s * 10 + 10), tokens: null, cost_usd: null, cost_approx: true }));
const shareLoaded = (n: number) => ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps: stepsOf(n) } } } }) as unknown as RunShare;

async function mount(spec: SpecState, writing: boolean, share: RunShare | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Spec task={task} tasks={[]} spec={spec} relation={undefined} waiting={false} onSpecDone={() => {}} writing={writing} share={share} />
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}
const box = (h: HTMLElement): HTMLElement | null => h.querySelector<HTMLElement>('[data-block="spec-log"]');
// 動作清單預設縮成一條。要看列就先點「展開動作」。
async function expandCalls(h: HTMLElement): Promise<void> {
  const btn = [...h.querySelectorAll("button")].find((b) => b.textContent === "展開動作");
  if (btn === undefined) return;
  await act(async () => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("Spec 正在寫的那一份", () => {
  it("正在寫、規格還讀不到：放執行紀錄", async () => {
    const h = await mount({ phase: "none" }, true, shareLoaded(3));
    await expandCalls(h);
    expect(box(h)?.querySelectorAll(".run-call")).toHaveLength(3);
    expect(h.textContent).not.toContain("這筆任務沒有規格");
  });

  it("正在寫、規格讀到而這一份沒寫好：放執行紀錄，不寫「還沒寫」", async () => {
    const h = await mount({ phase: "loaded", feature: feature(false) }, true, shareLoaded(2));
    await expandCalls(h);
    expect(box(h)?.querySelectorAll(".run-call")).toHaveLength(2);
    expect(h.querySelector("[data-doc-empty]")).toBeNull();
  });

  it("寫好了：放規格內容，不放執行紀錄", async () => {
    const h = await mount({ phase: "loaded", feature: feature(true) }, false, shareLoaded(3));
    // 還在等核准時沒有「決定」，最後一步就是文件那一步，預設展開。
    expect(box(h)).toBeNull();
    expect(h.querySelectorAll(".run-call")).toHaveLength(0);
    expect(h.textContent).toContain("甲");
  });

  it("live 沒有：框照畫，畫骨架", async () => {
    const h = await mount({ phase: "none" }, true, null);
    expect(box(h)?.querySelector(".run-log-skeleton")).not.toBeNull();
  });

  it("live 失敗：框照畫，寫原因", async () => {
    const share = { list: { phase: "loading" }, live: { n: 1, state: { phase: "failed", reason: "HTTP 500" } } } as unknown as RunShare;
    const h = await mount({ phase: "none" }, true, share);
    expect(box(h)?.textContent).toContain("讀取失敗：HTTP 500");
    expect(box(h)?.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("沒有動作：框照畫，寫沒有動作", async () => {
    const h = await mount({ phase: "none" }, true, shareLoaded(0));
    expect(box(h)?.textContent).toContain("這一輪沒有存動作");
  });

  it("只有工人說的話、沒有動作：算有內容", async () => {
    const record = { steps: [], said: [{ at_ms: null, text: "先停一下", after_calls: 0 }] };
    const share = { list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record } } } as unknown as RunShare;
    const h = await mount({ phase: "none" }, true, share);
    expect(box(h)?.dataset.logState).toBe("full");
    await expandCalls(h);
    expect(box(h)?.querySelectorAll(".run-said")).toHaveLength(1);
  });

  it("沒存：寫這一輪沒有存執行紀錄", async () => {
    const share = { list: { phase: "loading" }, live: { n: 1, state: { phase: "no-record", reason: "x" } } } as unknown as RunShare;
    const h = await mount({ phase: "none" }, true, share);
    expect(box(h)?.textContent).toBe("這一輪沒有存執行紀錄");
  });

  it("動作超過上限：縮著不畫列，展開全畫，沒有標題與工具呼叫", async () => {
    const h = await mount({ phase: "none" }, true, shareLoaded(FULL_LOG_MAX_CALLS + 1));
    expect(box(h)?.querySelectorAll(".run-call")).toHaveLength(0);
    await expandCalls(h);
    expect(box(h)?.querySelectorAll(".run-call")).toHaveLength(FULL_LOG_MAX_CALLS + 1);
    expect(box(h)?.textContent).not.toContain("看前面");
    expect(box(h)?.textContent).not.toContain("工具呼叫");
    expect(box(h)?.querySelector("h1, h2, h3, h4")).toBeNull();
  });

  it("不另外發請求", async () => {
    await mount({ phase: "none" }, true, shareLoaded(5));
    expect(fetches).toBe(0);
  });

  it(`${FULL_LOG_MAX_CALLS} 個動作整份重畫不超過 ${FULL_LOG_RERENDER_BUDGET_MS} 毫秒`, async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (n: number) => {
      await act(async () => {
        root.render(
          <Providers>
            <Spec task={task} tasks={[]} spec={{ phase: "none" }} relation={undefined} waiting={false} onSpecDone={() => {}} writing share={shareLoaded(n)} />
          </Providers>,
        );
      });
    };
    await render(FULL_LOG_MAX_CALLS - 1);
    await expandCalls(host);
    const t0 = performance.now();
    await render(FULL_LOG_MAX_CALLS);
    const ms = performance.now() - t0;
    console.info(`[spec-live 量測] 動作 ${FULL_LOG_MAX_CALLS} 個：整份重畫 ${ms.toFixed(1)} 毫秒`);
    expect(host.querySelectorAll(".run-call")).toHaveLength(FULL_LOG_MAX_CALLS); // 展開後全畫
    expect(ms).toBeLessThanOrEqual(FULL_LOG_RERENDER_BUDGET_MS);
  });
});
