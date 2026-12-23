// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { activeClockCount, useNow } from "./useNow.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 23, 12, 0, 0));
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function Probe({ active }: { active: boolean }) {
  const now = useNow(active);
  return <span data-now>{now}</span>;
}

async function mount(active: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Probe active={active} />);
  });
  return { host, root };
}

describe("useNow", () => {
  it("active 時每秒更新一次", async () => {
    const { host } = await mount(true);
    const first = host.textContent;
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(Number(host.textContent) - Number(first)).toBe(3000);
  });

  it("不 active 就不起計時器", async () => {
    await mount(false);
    expect(activeClockCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("卸載就停", async () => {
    const { root } = await mount(true);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(activeClockCount()).toBe(0);
  });

  it("多個使用者共用一個計時器", async () => {
    await mount(true);
    await mount(true);
    expect(vi.getTimerCount()).toBe(1);
  });
});
