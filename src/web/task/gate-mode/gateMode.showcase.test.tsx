// @vitest-environment jsdom
// 展示版的「決定模式」只能看：不讀關卡狀態，只畫模式與五關的值。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../../Providers.tsx";
import { GateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { settings, stubMatchMedia, task } from "../../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { InfoRail } from "../InfoRail.tsx";

vi.mock("../../showcase/flag.ts", () => ({ SHOWCASE: true }));

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

describe("展示版", () => {
  it("只能看：不發請求，開關換成值，來源與模式按不動", async () => {
    const fetched = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetched);
    const host = document.createElement("div");
    document.body.append(host);
    const t = task(7, { decisions: [], line: { waiting: [], waiting_items: [] } } as never);
    const relation = { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as never;
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <GateSettingsContext.Provider value={settings()}>
            <InfoRail task={t} tasks={[t]} relation={relation} relations={{ phase: "loaded", status: "ok", relations: { 7: relation } }} queueCache={{ current: null }} />
          </GateSettingsContext.Provider>
        </Providers>,
      );
    });
    await act(async () => host.querySelector<HTMLButtonElement>("dd[data-gate-mode] button")!.click());
    const panel = document.querySelector<HTMLElement>('[data-part="gate-mode-panel"]')!;
    expect(panel.querySelector("[aria-label='模式']")).not.toBeNull();
    expect([...panel.querySelectorAll("input")].every((i) => i.disabled)).toBe(true);
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) {
      const row = panel.querySelector<HTMLElement>(`[data-gate="${id}"]`)!;
      expect(row.querySelector("input"), id).toBeNull();
      expect(row.textContent, id).toContain("人決定");
    }
    expect(fetched).not.toHaveBeenCalled();
  });
});
