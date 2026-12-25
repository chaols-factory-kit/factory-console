// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { all, settings, stubMatchMedia } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StepContent } from "./MobileStepper.tsx";

// 手機任務頁的審查與驗證那一步，主任務三態（specs/gate-parent-loading/design.md 6 的 B4）。

beforeAll(stubMatchMedia);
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

const child = (box: string): Task =>
  ({
    number: 2470,
    title: "子任務",
    state: "open",
    status_labels: [],
    gate_labels: [],
    line: { waiting: [], waiting_items: [] },
    place: { box, state: "waiting", since: null },
    pulls: [pull],
    decisions: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;

const parent = (over: Partial<Task> = {}): Task =>
  ({ number: 100, title: "主任務", state: "open", status_labels: [], gate_labels: ["fac-gate-engineer"], ...over }) as unknown as Task;

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});

// 工廠預設全自動；子任務沒標籤，靠主任務的工程師模式才停。
const autoFactory = settings({ preset: "autopilot", cells: all("auto") });

async function mount(station: "review" | "verify", relations: RelationsState, tasks: Task[]): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false })));
  const task = child(station === "review" ? "審查關卡" : "驗證關卡");
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <GateSettingsContext.Provider value={autoFactory}>
          <StepContent
            task={task}
            tasks={tasks}
            states={{ stations: [], current: station } as never}
            relation={relationOf(relations, task.number)}
            relations={relations}
            repo="o/r"
            specs={[]}
            selected={station}
            now="2026-12-01T02:00:00Z"
          />
        </GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

const loaded = (r: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations: r });
const decided = (host: HTMLElement, station: string): Element | null => host.querySelector(`[data-part="${station}-decided"]`);
const buttons = (host: HTMLElement, station: string): Element | null => host.querySelector(`[data-block="${station}-decide"]`);

describe.each(["review", "verify"] as const)("手機 %s：主任務三態", (station) => {
  it("known：用主任務的工程師模式算，子任務沒標籤也停，有按鈕", async () => {
    const host = await mount(station, loaded({ 2470: rel({ parent: 100 }) }), [parent()]);
    expect(host.textContent).not.toContain("自動核准");
    expect(buttons(host, station)).not.toBeNull();
  });

  it("loading：寫讀取中，沒有自動核准、沒有按鈕", async () => {
    const host = await mount(station, { phase: "loading" }, []);
    expect(decided(host, station)?.textContent).toBe("讀取中");
    expect(host.textContent).not.toContain("自動核准");
    expect(buttons(host, station)).toBeNull();
  });

  it("主任務只有卡片（沒有關卡標籤）：還是讀取中", async () => {
    const card = parent({ gate_labels: undefined } as never);
    const host = await mount(station, loaded({ 2470: rel({ parent: 100 }) }), [card]);
    expect(decided(host, station)?.getAttribute("data-unknown")).toBe("loading");
    expect(host.textContent).not.toContain("自動核准");
  });

  it("failed：寫讀不到主任務的資料，沒有自動核准、沒有按鈕", async () => {
    const host = await mount(station, { phase: "failed", reason: "x" } as never, []);
    expect(decided(host, station)?.textContent).toBe("讀不到主任務的資料");
    expect(host.textContent).not.toContain("自動核准");
    expect(buttons(host, station)).toBeNull();
  });

  it("沒有主任務、整座自動：寫自動核准", async () => {
    const host = await mount(station, loaded({ 2470: rel() }), []);
    expect(decided(host, station)?.textContent).toContain("自動核准");
  });
});
