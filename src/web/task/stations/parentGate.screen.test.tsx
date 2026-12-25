// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings, Task } from "../../../shared/model.ts";
import { Providers } from "../../Providers.tsx";
import { GateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Review } from "./Review.tsx";
import { Verify } from "./Verify.tsx";

// 主任務三態在桌面審查站與驗證站的畫面（specs/gate-parent-loading/design.md 9）。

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
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const T1 = "2026-12-01T01:00:00Z";
const round = {
  commit: "4ff73a2bbbb",
  risk_note: { body: "風險說明內文", at: T1, commit: "4ff73a2bbbb" },
  evidence: { body: "證據內文", at: T1, commit: "4ff73a2bbbb" },
  evidence_valid: true,
};
const pull = { number: 1, state: "open", head_sha: "4ff73a2bbbb", rounds: [round], ...round };

const taskAt = (box: string): Task =>
  ({
    number: 2470,
    status_labels: [],
    gate_labels: [],
    place: { box, state: "waiting", since: null },
    pulls: [pull],
    decisions: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;

const stopSettings = { status: "ok", cells: { review: "stop", verify: "stop" }, presets: [] } as unknown as GateSettings;
const autoSettings = { status: "ok", cells: { review: "auto", verify: "auto" }, presets: [] } as unknown as GateSettings;

type Gate = "known" | "loading" | "failed";

async function mount(host: HTMLElement, settings: GateSettings, station: "review" | "verify", gate: Gate): Promise<void> {
  const task = taskAt(station === "review" ? "審查關卡" : "驗證關卡");
  const node: ReactNode =
    station === "review" ? (
      <Review task={task} repo="o/r" parentGate={gate} />
    ) : (
      <Verify task={task} repo="o/r" parentGate={gate} />
    );
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
}

const buttons = (host: HTMLElement, station: "review" | "verify") =>
  host.querySelector(`[data-block="${station}-decide"]`);
const part = (host: HTMLElement, station: "review" | "verify") =>
  host.querySelector(`[data-part="${station}-decided"]`);

describe.each(["review", "verify"] as const)("%s：主任務三態", (station) => {
  it("loading：寫讀取中，沒有自動核准、沒有按鈕", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const host = document.createElement("div");
    document.body.append(host);
    await mount(host, autoSettings, station, "loading");
    expect(part(host, station)?.textContent).toBe("讀取中");
    expect(part(host, station)?.getAttribute("data-unknown")).toBe("loading");
    expect(host.textContent).not.toContain("自動核准");
    expect(buttons(host, station)).toBeNull();
  });

  it("loading 換成 known 且設定是停：出現按鈕，讀取中消失", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false })));
    const host = document.createElement("div");
    document.body.append(host);
    await mount(host, stopSettings, station, "loading");
    expect(host.textContent).toContain("讀取中");
    expect(buttons(host, station)).toBeNull();
    // 換成已知
    const again = document.createElement("div");
    document.body.append(again);
    await mount(again, stopSettings, station, "known");
    expect(again.textContent).not.toContain("讀取中");
    expect(buttons(again, station)).not.toBeNull();
  });

  it("failed：寫讀不到主任務的資料，沒有按鈕、沒有自動核准", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const host = document.createElement("div");
    document.body.append(host);
    await mount(host, stopSettings, station, "failed");
    expect(part(host, station)?.textContent).toBe("讀不到主任務的資料");
    expect(part(host, station)?.getAttribute("data-unknown")).toBe("failed");
    expect(host.textContent).not.toContain("自動核准");
    expect(buttons(host, station)).toBeNull();
  });

  it("known 而整座自動：寫自動核准", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const host = document.createElement("div");
    document.body.append(host);
    await mount(host, autoSettings, station, "known");
    expect(part(host, station)?.textContent).toContain("自動核准");
    expect(part(host, station)?.getAttribute("data-unknown")).toBeNull();
    expect(buttons(host, station)).toBeNull();
  });
});
