// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { hitTest, paint, rangeFor, release } from "./highlights.ts";

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function dom(): HTMLElement {
  document.body.innerHTML = '<div id="r"><p data-src="1-1">第一句。第二句。</p><p data-src="3-3">第 三 句</p></div>';
  return document.getElementById("r") as HTMLElement;
}

describe("rangeFor", () => {
  it("只選半句：範圍是那幾個字", () => {
    const r = rangeFor(dom(), { lines: [1, 1], selected: "第二句" });
    expect(r?.toString()).toBe("第二句");
  });
  it("整段（selected 為 null）：範圍是整個區塊的字", () => {
    expect(rangeFor(dom(), { lines: [1, 1], selected: null })?.toString()).toBe("第一句。第二句。");
  });
  it("選的字不比空白", () => {
    expect(rangeFor(dom(), { lines: [3, 3], selected: "三句" })?.toString()).toBe("三 句");
  });
  it("找不到選的字：退成整個區塊；行號沒有對到區塊：null", () => {
    expect(rangeFor(dom(), { lines: [1, 1], selected: "不存在" })?.toString()).toBe("第一句。第二句。");
    expect(rangeFor(dom(), { lines: [9, 9], selected: null })).toBeNull();
  });
});

describe("hitTest", () => {
  it("沒有矩形（jsdom）時不命中，也不丟錯", () => {
    const r = rangeFor(dom(), { lines: [1, 1], selected: null }) as Range;
    expect(hitTest(new Map([["a", r]]), 1, 1)).toBeNull();
  });
});

describe("paint", () => {
  it("沒有 CSS.highlights 時不倒；有時合併各元件的範圍，全部放掉後移除", () => {
    const o = {};
    paint(o, "notes", []);
    release(o);
    const reg = new Map<string, unknown>();
    vi.stubGlobal("CSS", { highlights: reg });
    vi.stubGlobal("Highlight", class {
      priority = 0;
      constructor(..._r: Range[]) {}
    });
    const r = rangeFor(dom(), { lines: [1, 1], selected: null }) as Range;
    const a = {};
    const b = {};
    paint(a, "notes", [r]);
    paint(b, "notes", [r]);
    expect(reg.has("notes")).toBe(true);
    release(a);
    expect(reg.has("notes")).toBe(true);
    release(b);
    expect(reg.has("notes")).toBe(false);
  });
});
