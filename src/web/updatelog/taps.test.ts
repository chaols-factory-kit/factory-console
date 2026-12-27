// @vitest-environment jsdom
// 手機點錄影的判定。一條對 specs/lightbox-phone-landscape/design.md 6.2 點擊判定表的一列。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAIN_MS, SKIP_SECONDS, TAP_WAIT_MS, createVideoTaps } from "./taps.ts";

const onSingle = vi.fn();
const onSkip = vi.fn();
const make = (): ReturnType<typeof createVideoTaps> => createVideoTaps({ onSingle, onSkip });
const wait = (ms: number): void => void vi.advanceTimersByTime(ms);

beforeEach(() => {
  vi.useFakeTimers();
  onSingle.mockClear();
  onSkip.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("點擊判定", () => {
  it("常數照設計", () => {
    expect([TAP_WAIT_MS, CHAIN_MS, SKIP_SECONDS]).toEqual([260, 600, 3]);
  });

  it("第一次點：等 260ms，沒有第二次就當點一下", () => {
    make().tap(1);
    wait(TAP_WAIT_MS - 1);
    expect(onSingle).not.toHaveBeenCalled();
    wait(1);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("260ms 內同一邊又點：不算點一下，跳 3 秒", () => {
    const t = make();
    t.tap(-1);
    wait(TAP_WAIT_MS - 1);
    t.tap(-1);
    expect(onSkip.mock.calls).toEqual([[-1, 3]]);
    wait(1000);
    expect(onSingle).not.toHaveBeenCalled();
  });

  it("上一次跳之後 600ms 內同一邊再點：再跳，秒數累積；過了就從頭算", () => {
    const t = make();
    t.tap(1);
    t.tap(1);
    wait(CHAIN_MS - 1);
    t.tap(1);
    wait(CHAIN_MS - 1);
    t.tap(1);
    expect(onSkip.mock.calls).toEqual([
      [1, 3],
      [1, 6],
      [1, 9],
    ]);
    wait(CHAIN_MS);
    t.tap(1);
    expect(onSkip).toHaveBeenCalledTimes(3);
    wait(TAP_WAIT_MS);
    expect(onSingle).toHaveBeenCalledTimes(1);
  });

  it("換邊點：丟掉前面那一串，當第一次點", () => {
    const t = make();
    t.tap(-1);
    t.tap(1);
    expect(onSkip).not.toHaveBeenCalled();
    wait(TAP_WAIT_MS);
    expect(onSingle).toHaveBeenCalledTimes(1);
    // 跳過一串之後換邊也一樣
    t.tap(1);
    t.tap(1);
    t.tap(-1);
    t.tap(-1);
    expect(onSkip.mock.calls).toEqual([
      [1, 3],
      [-1, 3],
    ]);
  });

  it("cancel：等著的點一下與累積的一串都丟掉", () => {
    const t = make();
    t.tap(1);
    t.cancel();
    wait(1000);
    expect(onSingle).not.toHaveBeenCalled();
    t.tap(1);
    t.tap(1);
    t.cancel();
    expect(vi.getTimerCount()).toBe(0);
    t.tap(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
