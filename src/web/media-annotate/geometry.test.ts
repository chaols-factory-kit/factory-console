import { describe, expect, it } from "vitest";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { activeAt, clampRect, clock, formatTime, lanes, minSide, resizeCorner, toNatural, toScreen, type View } from "./geometry.ts";

const size = { w: 800, h: 450 };
const view = (over: Partial<View> = {}): View => ({
  pan: { x: 0, y: 0 },
  zoom: 1,
  box: { left: 100, top: 50, width: 400, height: 225 },
  size,
  ...over,
});

describe("toNatural", () => {
  it("倍率 1 沒位移：box 左上是原圖 0,0，右下是原圖尺寸", () => {
    expect(toNatural({ x: 100, y: 50 }, view())).toEqual({ x: 0, y: 0 });
    expect(toNatural({ x: 500, y: 275 }, view())).toEqual({ x: 800, y: 450 });
  });

  it("放大與位移之後，同一個原圖點換出來的畫面點再換回，座標不變", () => {
    const p = { x: 321, y: 123 };
    for (const v of [view({ zoom: 3, pan: { x: -140, y: 22 } }), view({ zoom: 0.5, pan: { x: 30, y: -8 } })]) {
      const back = toNatural(toScreen(p, v), v);
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it("放大後，同一個畫面點對到的原圖點會變（沒有被倍率吃掉）", () => {
    const pt = { x: 300, y: 200 };
    expect(toNatural(pt, view({ zoom: 2 })).x).not.toBe(toNatural(pt, view()).x);
  });
});

describe("clampRect", () => {
  it("留在原圖內", () => {
    expect(clampRect({ x: -20, y: -5, w: 100, h: 50 }, size)).toEqual({ x: 0, y: 0, w: 100, h: 50 });
    expect(clampRect({ x: 780, y: 440, w: 100, h: 50 }, size)).toEqual({ x: 700, y: 400, w: 100, h: 50 });
  });
  it("寬高至少 8 像素", () => {
    expect(clampRect({ x: 10, y: 10, w: 1, h: 0 }, size)).toEqual({ x: 10, y: 10, w: 8, h: 8 });
  });
  it("大過原圖就縮成原圖", () => {
    expect(clampRect({ x: 5, y: 5, w: 9999, h: 9999 }, size)).toEqual({ x: 0, y: 0, w: 800, h: 450 });
  });
  it("貼著右下邊的最小框仍在範圍內", () => {
    const r = clampRect({ x: 799, y: 449, w: 1, h: 1 }, size);
    expect(r.x + r.w).toBeLessThanOrEqual(800);
    expect(r.y + r.h).toBeLessThanOrEqual(450);
    expect(r.w).toBe(8);
  });
});

describe("resizeCorner", () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  it("右下角：左上不動", () => {
    expect(resizeCorner(r, "se", { x: 400, y: 260 }, size)).toEqual({ x: 100, y: 100, w: 300, h: 160 });
  });
  it("左上角：右下不動", () => {
    expect(resizeCorner(r, "nw", { x: 50, y: 70 }, size)).toEqual({ x: 50, y: 70, w: 250, h: 130 });
  });
  it("拖過對面的角停在最小寬高，不翻轉", () => {
    expect(resizeCorner(r, "se", { x: 0, y: 0 }, size)).toEqual({ x: 100, y: 100, w: 8, h: 8 });
    expect(resizeCorner(r, "nw", { x: 900, y: 900 }, size)).toEqual({ x: 292, y: 192, w: 8, h: 8 });
  });
  it("拖出原圖外被夾回", () => {
    expect(resizeCorner(r, "se", { x: 5000, y: 5000 }, size)).toEqual({ x: 100, y: 100, w: 700, h: 350 });
    expect(resizeCorner(r, "nw", { x: -50, y: -50 }, size)).toEqual({ x: 0, y: 0, w: 300, h: 200 });
  });
  it("只有 nw 與 se 兩個角（型別上別的角編譯不過）", () => {
    // @ts-expect-error ne 不是可以拖的角
    resizeCorner(r, "ne", { x: 0, y: 0 }, size);
  });
});

describe("最小尺寸（照畫面上看到的大小）", () => {
  // 原圖 800×450 在畫面上寬 400：每畫面像素 2 個原圖像素
  const min = minSide(24, size, 400);

  it("畫面像素換成原圖像素", () => {
    expect(min).toEqual({ w: 48, h: 48 });
    expect(minSide(44, size, 400)).toEqual({ w: 88, h: 88 });
  });

  it("角拖到對角停在最小尺寸", () => {
    const r = { x: 100, y: 100, w: 200, h: 100 };
    expect(resizeCorner(r, "se", { x: 0, y: 0 }, size, min)).toEqual({ x: 100, y: 100, w: 48, h: 48 });
    expect(resizeCorner(r, "nw", { x: 800, y: 450 }, size, min)).toEqual({ x: 252, y: 152, w: 48, h: 48 });
  });

  it("靠邊放不下就整個往內移，寬高保住最小尺寸", () => {
    expect(clampRect({ x: 795, y: 448, w: 1, h: 1 }, size, min)).toEqual({ x: 752, y: 402, w: 48, h: 48 });
    expect(resizeCorner({ x: 790, y: 440, w: 10, h: 10 }, "se", { x: 800, y: 450 }, size, min)).toEqual({ x: 752, y: 402, w: 48, h: 48 });
    expect(resizeCorner({ x: 0, y: 0, w: 10, h: 10 }, "nw", { x: 5, y: 5 }, size, min)).toEqual({ x: 0, y: 0, w: 48, h: 48 });
  });

  it("放大之後，畫面上一樣大，原圖像素比較少", () => {
    // 倍率 3：圖在畫面上寬 1200
    expect(minSide(24, size, 1200)).toEqual({ w: 16, h: 16 });
  });

  it("圖比最小尺寸小：最多就是整張圖", () => {
    const tiny = { w: 20, h: 10 };
    const m = minSide(44, tiny, 20);
    expect(m).toEqual({ w: 20, h: 10 });
    expect(clampRect({ x: 5, y: 5, w: 1, h: 1 }, tiny, m)).toEqual({ x: 0, y: 0, w: 20, h: 10 });
  });

  it("量不到圖在畫面上的寬：用原本的下限", () => {
    expect(minSide(24, size, 0)).toEqual({ w: 8, h: 8 });
  });
});

describe("lanes", () => {
  const t = (start: number, end: number): { t: { start: number; end: number } } => ({ t: { start, end } });
  it("不重疊一排", () => {
    expect(lanes([t(0, 2), t(3, 5), t(6, 6)])).toEqual([0, 0, 0]);
  });
  it("重疊兩排", () => {
    expect(lanes([t(0, 5), t(3, 8)])).toEqual([0, 1]);
  });
  it("三段：第三段與第一段不重疊就回到第一排", () => {
    expect(lanes([t(0, 5), t(3, 8), t(6, 9)])).toEqual([0, 1, 0]);
  });
  it("三段全部互相重疊要三排", () => {
    expect(lanes([t(0, 10), t(1, 9), t(2, 8)])).toEqual([0, 1, 2]);
  });
  it("回傳順序是傳進來的順序，不是時間順序", () => {
    expect(lanes([t(3, 8), t(0, 5)])).toEqual([1, 0]);
  });
  it("一個時刻落在一段時間裡換排；落在外面不換", () => {
    expect(lanes([t(0, 5), t(2, 2)])).toEqual([0, 1]);
    expect(lanes([t(0, 5), t(7, 7)])).toEqual([0, 0]);
  });
  it("端點相碰算有交集", () => {
    expect(lanes([t(0, 5), t(5, 8)])).toEqual([0, 1]);
  });
  it("空清單", () => {
    expect(lanes([])).toEqual([]);
  });
});

describe("activeAt", () => {
  const m = (id: string, t: MediaAnnotation["t"]): MediaAnnotation => ({
    kind: "media",
    id,
    doc: "media:1",
    place: "v.webm",
    file: "v.webm",
    rect: { x: 0, y: 0, w: 10, h: 10 },
    size,
    t,
    note: "",
  });
  const list = [m("range", { start: 2, end: 6 }), m("moment", { start: 10, end: 10 }), m("img", null)];

  it("時間段：頭尾都算", () => {
    expect(activeAt(list, 2)).toEqual(["range"]);
    expect(activeAt(list, 6)).toEqual(["range"]);
    expect(activeAt(list, 4)).toEqual(["range"]);
    expect(activeAt(list, 1.99)).toEqual([]);
    expect(activeAt(list, 6.01)).toEqual([]);
  });
  it("一個時刻：前後 0.25 秒內亮起，含邊界", () => {
    expect(activeAt(list, 9.75)).toEqual(["moment"]);
    expect(activeAt(list, 10.25)).toEqual(["moment"]);
    expect(activeAt(list, 9.7)).toEqual([]);
    expect(activeAt(list, 10.3)).toEqual([]);
  });
  it("圖片標註（沒有時間）永遠不亮", () => {
    expect(activeAt([m("img", null)], 0)).toEqual([]);
  });
});

describe("clock", () => {
  it("m:ss，無條件捨去；無效的數字當 0", () => {
    expect(clock(6)).toBe("0:06");
    expect(clock(9.99)).toBe("0:09");
    expect(clock(75.25)).toBe("1:15");
    expect(clock(Number.NaN)).toBe("0:00");
    expect(clock(-3)).toBe("0:00");
  });
});

describe("formatTime", () => {
  it("m:ss.s", () => {
    expect(formatTime(4.5)).toBe("0:04.5");
    expect(formatTime(14)).toBe("0:14.0");
    expect(formatTime(75.25)).toBe("1:15.3");
    expect(formatTime(0)).toBe("0:00.0");
  });
  it("無效的數字當 0", () => {
    expect(formatTime(Number.NaN)).toBe("0:00.0");
    expect(formatTime(-3)).toBe("0:00.0");
  });
});
