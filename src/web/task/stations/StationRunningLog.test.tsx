// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { RECENT_CALLS, RUNNING_LOG_FALLBACK_AT } from "./runningLog.ts";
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

describe("StationRunningLog", () => {
  it("動作不多：放整份", async () => {
    const h = await mount(loaded(25));
    expect(box(h).dataset.logState).toBe("full");
    expect(h.querySelectorAll(".run-call")).toHaveLength(12); // 新版最多畫最近 12 列
  });

  it("剛好等於退回線仍放整份", async () => {
    const h = await mount(loaded(RUNNING_LOG_FALLBACK_AT));
    expect(box(h).dataset.logState).toBe("full");
    expect(h.querySelectorAll(".run-call")).toHaveLength(12);
  });

  it("超過退回線：只有最近 5 個動作", async () => {
    const n = RUNNING_LOG_FALLBACK_AT + 1;
    const h = await mount(loaded(n));
    expect(box(h).dataset.logState).toBe("recent");
    const shown = [...h.querySelectorAll(".run-call-target")].map((e) => e.textContent);
    expect(shown).toEqual(Array.from({ length: RECENT_CALLS }, (_, i) => `file-${n - RECENT_CALLS + i}`));
  });

  it("share 為 null：讀取中", async () => {
    const h = await mount(null);
    expect(box(h).dataset.logState).toBe("loading");
    expect(box(h).textContent).toContain("讀取中");
  });

  it("live 為 null 或還在讀：讀取中", async () => {
    const h = await mount({ list: { phase: "loading" }, live: null } as unknown as RunShare);
    expect(box(h).textContent).toContain("讀取中");
    await show(withState({ phase: "loading" }));
    expect(box(h).dataset.logState).toBe("loading");
  });

  it("讀回來沒有動作：這一輪還沒有動作", async () => {
    const h = await mount(withState({ phase: "loaded", record: { steps: [{ calls: [], tokens: null, cost_usd: null, cost_approx: true }] } }));
    expect(box(h).dataset.logState).toBe("empty");
    expect(box(h).textContent).toContain("這一輪還沒有動作");
  });

  for (const phase of ["failed", "no-record", "unreadable"] as const) {
    it(`${phase}：讀取失敗：原因，role=alert`, async () => {
      const h = await mount(withState({ phase, reason: "網路斷了" }));
      expect(box(h).dataset.logState).toBe("failed");
      const alert = box(h).querySelector('[role="alert"]');
      expect(alert?.textContent).toBe("讀取失敗：網路斷了");
    });
  }

  it("框裡沒有按鈕", async () => {
    for (const share of [loaded(10), loaded(RUNNING_LOG_FALLBACK_AT + 1), null, withState({ phase: "failed", reason: "x" })]) {
      const h = await mount(share);
      // 標題旁的說明鈕是每個區塊都有的（Heading 必填 help），不是動作按鈕。
      const actions = [...box(h).querySelectorAll('button, [role="button"], a')].filter((e) => !(e.getAttribute("aria-label") ?? "").startsWith("說明：") && !e.classList.contains("run-call-head"));
      expect(actions).toHaveLength(0);
      document.body.innerHTML = "";
    }
  });

  it("新動作接在後面，舊動作的 DOM 節點沒被換掉", async () => {
    const h = await mount(loaded(8));
    const before = [...h.querySelectorAll(".run-call")];
    await show(loaded(9));
    const after = [...h.querySelectorAll(".run-call")];
    expect(after).toHaveLength(9);
    before.forEach((node, i) => expect(after[i]).toBe(node));
  });
});
