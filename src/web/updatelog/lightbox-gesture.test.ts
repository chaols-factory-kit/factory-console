import { describe, expect, it } from "vitest";
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_PX,
  DOUBLE_TAP_ZOOM,
  SWIPE_MIN_PX,
  TAP_MAX_PX,
  decideSwipe,
  isDoubleTap,
  thumbScrollLeft,
} from "./lightbox-gesture.ts";

describe("常數", () => {
  it("起始值照設計", () => {
    expect(SWIPE_MIN_PX).toBe(48);
    expect(DOUBLE_TAP_MS).toBe(300);
    expect(DOUBLE_TAP_PX).toBe(30);
    expect(TAP_MAX_PX).toBe(10);
    expect(DOUBLE_TAP_ZOOM).toBe(3);
  });
});

describe("decideSwipe", () => {
  const base = { dy: 0, zoom: 1, index: 1, count: 3 };

  it("向左滑剛好 48px 換下一張", () => {
    expect(decideSwipe({ ...base, dx: -48 })).toBe(1);
  });
  it("向右滑剛好 48px 換上一張", () => {
    expect(decideSwipe({ ...base, dx: 48 })).toBe(-1);
  });
  it("不到 48px 不換", () => {
    expect(decideSwipe({ ...base, dx: -47 })).toBe(0);
    expect(decideSwipe({ ...base, dx: 47 })).toBe(0);
  });
  it("橫位移不大於直位移回 0", () => {
    expect(decideSwipe({ ...base, dx: -60, dy: 60 })).toBe(0);
    expect(decideSwipe({ ...base, dx: -60, dy: -80 })).toBe(0);
    expect(decideSwipe({ ...base, dx: -60, dy: 59 })).toBe(1);
  });
  it("zoom > 1 回 0", () => {
    expect(decideSwipe({ ...base, dx: -100, zoom: 1.01 })).toBe(0);
    expect(decideSwipe({ ...base, dx: -100, zoom: 3 })).toBe(0);
  });
  it("第一張向右回 0", () => {
    expect(decideSwipe({ ...base, dx: 100, index: 0 })).toBe(0);
  });
  it("最後一張向左回 0", () => {
    expect(decideSwipe({ ...base, dx: -100, index: 2 })).toBe(0);
  });
  it("只有一張回 0", () => {
    expect(decideSwipe({ ...base, dx: -100, index: 0, count: 1 })).toBe(0);
    expect(decideSwipe({ ...base, dx: 100, index: 0, count: 1 })).toBe(0);
  });
});

describe("isDoubleTap", () => {
  const prev = { x: 100, y: 100, t: 1000 };

  it("沒有上一次為 false", () => {
    expect(isDoubleTap(null, { x: 100, y: 100, t: 1100 })).toBe(false);
    expect(isDoubleTap(undefined, { x: 100, y: 100, t: 1100 })).toBe(false);
  });
  it("剛好 300ms 且 30px 內為 true", () => {
    expect(isDoubleTap(prev, { x: 130, y: 100, t: 1300 })).toBe(true);
  });
  it("間隔超過 300ms 為 false", () => {
    expect(isDoubleTap(prev, { x: 100, y: 100, t: 1301 })).toBe(false);
  });
  it("距離超過 30px 為 false", () => {
    expect(isDoubleTap(prev, { x: 131, y: 100, t: 1100 })).toBe(false);
    expect(isDoubleTap(prev, { x: 125, y: 125, t: 1100 })).toBe(false);
  });
});

describe("thumbScrollLeft", () => {
  it("已完整在可見範圍內不動", () => {
    expect(thumbScrollLeft({ itemLeft: 120, itemWidth: 80, viewWidth: 300, current: 100 })).toBe(100);
  });
  it("在右邊外會置中", () => {
    expect(thumbScrollLeft({ itemLeft: 500, itemWidth: 80, viewWidth: 300, current: 0 })).toBe(390);
  });
  it("在左邊外會置中", () => {
    expect(thumbScrollLeft({ itemLeft: 200, itemWidth: 80, viewWidth: 300, current: 400 })).toBe(90);
  });
  it("第一張夾在 0", () => {
    expect(thumbScrollLeft({ itemLeft: 0, itemWidth: 80, viewWidth: 300, current: 50 })).toBe(0);
  });
  it("只有一張回 current", () => {
    expect(thumbScrollLeft({ itemLeft: 0, itemWidth: 80, viewWidth: 300, current: 0 })).toBe(0);
  });
});
