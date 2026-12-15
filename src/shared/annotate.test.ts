import { describe, expect, it } from "vitest";
import { MAX_SELECTOR, MAX_TEXT, parseMessage } from "./annotate.ts";

const rect = { x: 1, y: 2, w: 30, h: 40 };
const viewport = { w: 800, h: 600 };
const pick = { type: "annotate:pick", selector: "body > p:nth-of-type(1)", text: "hi", rect, viewport };

describe("parseMessage：合法的四種", () => {
  it("annotate:mode", () => {
    expect(parseMessage({ type: "annotate:mode", mode: "element" })).toEqual({ type: "annotate:mode", mode: "element" });
    expect(parseMessage({ type: "annotate:mode", mode: "off" })).toEqual({ type: "annotate:mode", mode: "off" });
  });
  it("annotate:pick", () => {
    expect(parseMessage(pick)).toEqual(pick);
  });
  it("annotate:region", () => {
    const m = { type: "annotate:region", rect, viewport };
    expect(parseMessage(m)).toEqual(m);
  });
  it("annotate:pins", () => {
    const m = { type: "annotate:pins", pins: [{ n: 1, rect }, { n: 2, rect }] };
    expect(parseMessage(m)).toEqual(m);
    expect(parseMessage({ type: "annotate:pins", pins: [] })).toEqual({ type: "annotate:pins", pins: [] });
  });
  it("多出來的欄位不帶走", () => {
    expect(parseMessage({ ...pick, evil: "x", rect: { ...rect, z: 1 } })).toEqual(pick);
  });
});

describe("parseMessage：壞的一律 null", () => {
  it("不是物件、沒有 type、type 不認得", () => {
    for (const v of [null, undefined, 1, "x", [], {}, { type: "other" }, { type: 5 }]) expect(parseMessage(v)).toBeNull();
  });
  it("缺欄位", () => {
    for (const k of ["selector", "text", "rect", "viewport"]) {
      const m: Record<string, unknown> = { ...pick };
      delete m[k];
      expect(parseMessage(m), k).toBeNull();
    }
    expect(parseMessage({ type: "annotate:mode" })).toBeNull();
    expect(parseMessage({ type: "annotate:region", rect })).toBeNull();
    expect(parseMessage({ type: "annotate:pins" })).toBeNull();
  });
  it("型別錯", () => {
    expect(parseMessage({ ...pick, selector: 5 })).toBeNull();
    expect(parseMessage({ ...pick, text: null })).toBeNull();
    expect(parseMessage({ ...pick, rect: "x" })).toBeNull();
    expect(parseMessage({ ...pick, rect: { ...rect, x: "1" } })).toBeNull();
    expect(parseMessage({ type: "annotate:mode", mode: "zoom" })).toBeNull();
    expect(parseMessage({ type: "annotate:pins", pins: [{ n: "1", rect }] })).toBeNull();
    expect(parseMessage({ type: "annotate:pins", pins: [{ n: 0, rect }] })).toBeNull();
    expect(parseMessage({ type: "annotate:pins", pins: "x" })).toBeNull();
  });
  it("字串過長", () => {
    expect(parseMessage({ ...pick, text: "a".repeat(MAX_TEXT + 1) })).toBeNull();
    expect(parseMessage({ ...pick, text: "a".repeat(MAX_TEXT) })).not.toBeNull();
    expect(parseMessage({ ...pick, selector: "a".repeat(MAX_SELECTOR + 1) })).toBeNull();
    expect(parseMessage({ ...pick, selector: "" })).toBeNull();
  });
  it("rect 含 NaN、Infinity、負的寬高", () => {
    expect(parseMessage({ ...pick, rect: { ...rect, w: NaN } })).toBeNull();
    expect(parseMessage({ ...pick, rect: { ...rect, x: Infinity } })).toBeNull();
    expect(parseMessage({ ...pick, viewport: { w: NaN, h: 1 } })).toBeNull();
    expect(parseMessage({ type: "annotate:region", rect: { ...rect, h: -1 }, viewport })).toBeNull();
    expect(parseMessage({ type: "annotate:pins", pins: [{ n: 1, rect: { ...rect, y: NaN } }] })).toBeNull();
  });
  it("pins 太多", () => {
    const pins = Array.from({ length: 201 }, (_, i) => ({ n: i + 1, rect }));
    expect(parseMessage({ type: "annotate:pins", pins })).toBeNull();
  });
});
