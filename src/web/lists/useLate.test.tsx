// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useLate } from "./useLate.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanupTestRoots();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

// 每一次重畫都記下 [waiting, 回傳值]：畫面上閃過一格也抓得到。
async function probe(waiting: boolean, ms?: number) {
  const seen: [boolean, boolean][] = [];
  function Probe(props: { waiting: boolean }): ReactNode {
    seen.push([props.waiting, useLate(props.waiting, ms)]);
    return null;
  }
  const root = createTestRoot(document.body.appendChild(document.createElement("div")));
  const set = async (next: boolean): Promise<void> => {
    await act(async () => root.render(<Probe waiting={next} />));
  };
  await set(waiting);
  const late = (): boolean => seen.at(-1)![1];
  const pass = async (time: number): Promise<void> => {
    await act(async () => vi.advanceTimersByTime(time));
  };
  return { seen, set, late, pass, root };
}

describe("useLate", () => {
  it("299 毫秒回假，300 回真", async () => {
    const { late, pass } = await probe(true);
    expect(late()).toBe(false);
    await pass(299);
    expect(late()).toBe(false);
    await pass(1);
    expect(late()).toBe(true);
  });

  it("變假馬上回假，沒有一次重畫是「沒在等卻回真」", async () => {
    const { seen, set, late, pass } = await probe(true);
    await pass(300);
    await set(false);
    expect(late()).toBe(false);
    expect(seen.filter(([waiting, value]) => !waiting && value)).toEqual([]);
  });

  it("再等一次要重新數 300", async () => {
    const { seen, set, late, pass } = await probe(true);
    await pass(300);
    await set(false);
    seen.length = 0;
    await set(true);
    expect(seen.map(([, value]) => value)).not.toContain(true);
    await pass(299);
    expect(late()).toBe(false);
    await pass(1);
    expect(late()).toBe(true);
  });

  it("中途不等了，之前數的不算", async () => {
    const { set, late, pass } = await probe(true);
    await pass(200);
    await set(false);
    await set(true);
    await pass(200);
    expect(late()).toBe(false);
    await pass(100);
    expect(late()).toBe(true);
  });

  it("沒在等就一直是假", async () => {
    const { late, pass } = await probe(false);
    await pass(10_000);
    expect(late()).toBe(false);
  });

  it("毫秒數可以自己給", async () => {
    const { late, pass } = await probe(true, 1000);
    await pass(999);
    expect(late()).toBe(false);
    await pass(1);
    expect(late()).toBe(true);
  });

  it("卸載時清掉計時", async () => {
    const { root } = await probe(true);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
  });
});
