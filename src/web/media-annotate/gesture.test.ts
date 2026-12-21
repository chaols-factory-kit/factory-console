// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLongPress, LONG_PRESS_MS } from "./gesture.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function make() {
  const onPress = vi.fn();
  const onDrag = vi.fn();
  const onEnd = vi.fn();
  return { lp: createLongPress({ onPress, onDrag, onEnd }), onPress, onDrag, onEnd };
}

describe("長按", () => {
  it("滿 500 毫秒才出框", () => {
    const { lp, onPress } = make();
    lp.down(1, { x: 10, y: 10 });
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(onPress).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onPress).toHaveBeenCalledWith({ x: 10, y: 10 });
    expect(lp.fired()).toBe(true);
  });

  it("未滿就放手不出框", () => {
    const { lp, onPress } = make();
    lp.down(1, { x: 0, y: 0 });
    vi.advanceTimersByTime(300);
    lp.up(1);
    vi.advanceTimersByTime(1000);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("移動超過 10 像素取消，10 像素以內不取消", () => {
    const a = make();
    a.lp.down(1, { x: 0, y: 0 });
    a.lp.move(1, { x: 10, y: 0 });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(a.onPress).toHaveBeenCalledTimes(1);

    const b = make();
    b.lp.down(1, { x: 0, y: 0 });
    b.lp.move(1, { x: 11, y: 0 });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(b.onPress).not.toHaveBeenCalled();
  });

  it("第二指落下取消，兩指都放開後下一次照常", () => {
    const { lp, onPress } = make();
    lp.down(1, { x: 0, y: 0 });
    lp.down(2, { x: 50, y: 50 });
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(onPress).not.toHaveBeenCalled();
    lp.up(1);
    lp.up(2);
    lp.down(3, { x: 5, y: 5 });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("長按再拖：回報起點與現在的點，放手回 onEnd", () => {
    const { lp, onDrag, onEnd } = make();
    lp.down(1, { x: 20, y: 20 });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    lp.move(1, { x: 80, y: 90 });
    expect(onDrag).toHaveBeenLastCalledWith({ x: 20, y: 20 }, { x: 80, y: 90 });
    lp.up(1);
    expect(onEnd).toHaveBeenCalledWith({ x: 20, y: 20 }, { x: 80, y: 90 });
    expect(lp.fired()).toBe(false);
  });

  it("沒按滿就拖不會畫框", () => {
    const { lp, onDrag } = make();
    lp.down(1, { x: 0, y: 0 });
    lp.move(1, { x: 100, y: 100 });
    expect(onDrag).not.toHaveBeenCalled();
  });

  it("cancel 之後計時作廢", () => {
    const { lp, onPress } = make();
    lp.down(1, { x: 0, y: 0 });
    lp.cancel();
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(onPress).not.toHaveBeenCalled();
  });
});
