// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";

// 三站共用的執行紀錄框（specs/station-running-log/design.md 6.1、9）。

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const calls = (n: number) => Array.from({ length: n }, (_, i) => ({ name: "Read", input: `file-${i}`, status: "ok", error: null }));
const stepsOf = (n: number) =>
  Array.from({ length: Math.ceil(n / 10) }, (_, s) => ({ calls: calls(n).slice(s * 10, s * 10 + 10), tokens: null, cost_usd: null, cost_approx: true }));
const loaded = (n: number) => ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps: stepsOf(n) } } } }) as unknown as RunShare;
const withState = (state: unknown) => ({ list: { phase: "loading" }, live: { n: 1, state } }) as unknown as RunShare;

let root: Root | null = null;
async function mount(share: RunShare | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await show(share);
  return host;
}
async function show(share: RunShare | null): Promise<void> {
  await act(async () => {
    root!.render(
      <Providers>
        <StationRunningLog share={share} />
      </Providers>,
    );
  });
}
const box = (h: HTMLElement): HTMLElement => h.querySelector<HTMLElement>('[data-block="station-log"]')!;
// 動作清單預設縮成一條。要看列就先點「展開動作」。
async function expandCalls(h: HTMLElement): Promise<void> {
  const btn = [...h.querySelectorAll("button")].find((b) => b.textContent === "展開動作");
  if (btn === undefined) return;
  await act(async () => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("StationRunningLog", () => {
  it("動作不多：畫出每一列", async () => {
    const h = await mount(loaded(8));
    expect(box(h).dataset.logState).toBe("full");
    await expandCalls(h);
    expect(h.querySelectorAll(".run-call")).toHaveLength(8);
  });

  it("動作很多：縮著不畫列，展開全畫，沒有退回線", async () => {
    const h = await mount(loaded(301));
    expect(box(h).dataset.logState).toBe("full");
    expect(h.querySelectorAll(".run-call")).toHaveLength(0);
    await expandCalls(h);
    expect(h.querySelectorAll(".run-call")).toHaveLength(301);
    expect(box(h).textContent).not.toContain("看前面");
  });

  it("沒有第二個「執行紀錄」標題，也沒有「工具呼叫」", async () => {
    const h = await mount(loaded(25));
    expect(h.querySelector("h1, h2, h3, h4")).toBeNull();
    expect(h.textContent).not.toContain("工具呼叫");
    expect(h.textContent).not.toContain("最近的動作");
  });

  it("share 為 null：畫骨架", async () => {
    const h = await mount(null);
    expect(box(h).dataset.logState).toBe("loading");
    expect(box(h).querySelector(".run-log-skeleton")).not.toBeNull();
  });

  it("live 為 null 或還在讀：畫骨架", async () => {
    const h = await mount({ list: { phase: "loading" }, live: null } as unknown as RunShare);
    expect(box(h).querySelector(".run-log-skeleton")).not.toBeNull();
    await show(withState({ phase: "loading" }));
    expect(box(h).dataset.logState).toBe("loading");
    expect(box(h).querySelector(".run-log-skeleton")).not.toBeNull();
  });

  it("讀回來沒有動作：沒有動作的那一句", async () => {
    const h = await mount(withState({ phase: "loaded", record: { steps: [{ calls: [], tokens: null, cost_usd: null, cost_approx: true }] } }));
    expect(box(h).dataset.logState).toBe("empty");
    expect(box(h).textContent).toContain("這一輪沒有存動作");
  });

  it("只有工人說的話、沒有動作：算有內容", async () => {
    const said = [{ at_ms: null, text: "先停一下", after_calls: 0 }];
    const h = await mount(withState({ phase: "loaded", record: { steps: [], said } }));
    expect(box(h).dataset.logState).toBe("full");
    await expandCalls(h);
    expect(box(h).querySelectorAll(".run-said")).toHaveLength(1);
  });

  it("沒存：這一輪沒有存執行紀錄", async () => {
    const h = await mount(withState({ phase: "no-record", reason: "沒有檔案" }));
    expect(box(h).dataset.logState).toBe("no-record");
    expect(box(h).textContent).toBe("這一輪沒有存執行紀錄");
  });

  for (const phase of ["failed", "unreadable"] as const) {
    it(`${phase}：讀取失敗：原因，role=alert`, async () => {
      const h = await mount(withState({ phase, reason: "網路斷了" }));
      expect(box(h).dataset.logState).toBe("failed");
      const alert = box(h).querySelector('[role="alert"]');
      expect(alert?.textContent).toBe("讀取失敗：網路斷了");
    });
  }

  it("框裡沒有按鈕", async () => {
    for (const share of [loaded(10), loaded(301), null, withState({ phase: "failed", reason: "x" })]) {
      const h = await mount(share);
      // 標題旁的說明鈕是每個區塊都有的（Heading 必填 help），不是動作按鈕。展開與收起動作是清單自己的開關。
      const actions = [...box(h).querySelectorAll('button, [role="button"], a')].filter((e) => !(e.getAttribute("aria-label") ?? "").startsWith("說明：") && !e.classList.contains("run-call-head") && !e.classList.contains("run-fold") && !e.classList.contains("run-failed-count"));
      expect(actions).toHaveLength(0);
      document.body.innerHTML = "";
    }
  });

  it("新動作接在後面，舊動作的 DOM 節點沒被換掉", async () => {
    const h = await mount(loaded(8));
    await expandCalls(h);
    const before = [...h.querySelectorAll(".run-call")];
    await show(loaded(9));
    const after = [...h.querySelectorAll(".run-call")];
    expect(after).toHaveLength(9);
    before.forEach((node, i) => expect(after[i]).toBe(node));
  });
});
