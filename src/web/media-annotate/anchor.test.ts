import { describe, expect, it } from "vitest";
import { ANCHOR_EDGE, ANCHOR_GAP, anchor } from "./anchor.ts";

const frame = { left: 10, top: 20, width: 1000, height: 600 };
const card = { w: 280, h: 160 };

describe("anchor：卡片放在框旁邊", () => {
  it("右邊放得下就放右邊，回的是相對光箱左上角的位置", () => {
    const box = { left: 210, top: 220, width: 100, height: 50 };
    expect(anchor(box, frame, card)).toEqual({ x: 300 + ANCHOR_GAP, y: 200 });
  });

  it("右邊放不下放左邊", () => {
    const box = { left: 810, top: 220, width: 100, height: 50 };
    expect(anchor(box, frame, card)).toEqual({ x: 800 - ANCHOR_GAP - 280, y: 200 });
  });

  it("兩邊都放不下就夾在光箱裡；上下也夾在光箱裡", () => {
    const wide = { left: 20, top: 590, width: 980, height: 50 };
    expect(anchor(wide, frame, card)).toEqual({ x: ANCHOR_EDGE, y: 600 - 160 - ANCHOR_EDGE });
  });

  it("框在標題列後面時，卡片停在標題列下面", () => {
    const box = { left: 210, top: -100, width: 100, height: 50 };
    expect(anchor(box, frame, card, 56).y).toBe(56 + ANCHOR_EDGE);
  });
});
