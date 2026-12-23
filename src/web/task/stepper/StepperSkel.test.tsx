// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { StepperSkel } from "./StepperSkel.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<StepperSkel />);
  });
  return host;
}

describe("StepperSkel", () => {
  it("外層是讀取中的 status", async () => {
    const host = await mount();
    const el = host.querySelector("[role=status]");
    expect(el?.getAttribute("aria-label")).toBe("讀取中");
  });

  it("一個輪數、四個步驟，每個有圓點、標題、時間", async () => {
    const host = await mount();
    expect(host.querySelectorAll("[data-skel-round]").length).toBe(1);
    const steps = host.querySelectorAll("[data-skel-step]");
    expect(steps.length).toBe(4);
    for (const s of steps) {
      expect(s.querySelector("[data-skel-dot]")).not.toBeNull();
      expect(s.querySelector("[data-skel-title]")).not.toBeNull();
      expect(s.querySelector("[data-skel-time]")).not.toBeNull();
    }
  });

  it("最後一步下面有幾行長短不同的字", async () => {
    const host = await mount();
    const steps = host.querySelectorAll("[data-skel-step]");
    const lines = [...steps[3].querySelectorAll<HTMLElement>("[data-skel-line]")];
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(new Set(lines.map((l) => l.style.width)).size).toBeGreaterThan(1);
    expect(steps[0].querySelector("[data-skel-line]")).toBeNull();
  });
});
