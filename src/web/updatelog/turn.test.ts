// 自己轉橫的座標換算。見 specs/lightbox-phone-landscape/design.md 6.4。
import { describe, expect, it } from "vitest";
import { localBox, localPoint } from "./turn.ts";

// 手機直拿 390×844；光箱轉 90 度之後自己是 844×390
const VW = 390;

describe("localPoint", () => {
  it("四個角：光箱的左上在手機的右上", () => {
    expect(localPoint({ x: 390, y: 0 }, true, VW)).toEqual({ x: 0, y: 0 });
    expect(localPoint({ x: 390, y: 844 }, true, VW)).toEqual({ x: 844, y: 0 });
    expect(localPoint({ x: 0, y: 844 }, true, VW)).toEqual({ x: 844, y: 390 });
    expect(localPoint({ x: 0, y: 0 }, true, VW)).toEqual({ x: 0, y: 390 });
  });

  it("沒轉就是原來的點", () => {
    expect(localPoint({ x: 12, y: 34 }, false, VW)).toEqual({ x: 12, y: 34 });
  });
});

describe("localBox", () => {
  it("四個角的框：寬高互換，左上角跟著轉", () => {
    const size = { width: 10, height: 20 };
    // 螢幕上的框 10 寬 20 高，在光箱裡是 20 寬 10 高
    const turned = { width: 20, height: 10 };
    expect(localBox({ left: 380, top: 0, ...size }, true, VW)).toEqual({ left: 0, top: 0, ...turned });
    expect(localBox({ left: 380, top: 824, ...size }, true, VW)).toEqual({ left: 824, top: 0, ...turned });
    expect(localBox({ left: 0, top: 824, ...size }, true, VW)).toEqual({ left: 824, top: 380, ...turned });
    expect(localBox({ left: 0, top: 0, ...size }, true, VW)).toEqual({ left: 0, top: 380, ...turned });
  });

  it("沒轉就是原來的框", () => {
    const box = { left: 1, top: 2, width: 3, height: 4 };
    expect(localBox(box, false, VW)).toEqual(box);
  });
});
