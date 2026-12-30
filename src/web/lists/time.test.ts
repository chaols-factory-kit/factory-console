import { afterEach, describe, expect, it } from "vitest";
import { dayAt, inInterval, intervalOf, presetPhrase, rangeText, toMinute, type Preset, type TimeSelection } from "./time.ts";

// vitest 設定 TZ=UTC。
const at = (iso: string): number => Date.parse(iso);
const NOW = at("2026-03-18T12:34:00Z");
const HOUR = 3_600_000;
const MINUTE = 60_000;

const pick = (o: Partial<TimeSelection> = {}): TimeSelection => ({ preset: "24h", custom: null, zoom: null, ...o });

describe("intervalOf", () => {
  it.each<[Preset, number]>([
    ["1h", 1],
    ["3h", 3],
    ["8h", 8],
    ["24h", 24],
    ["48h", 48],
    ["7d", 168],
    ["30d", 720],
  ])("%s 從現在往回推 %d 小時", (preset, hours) => {
    expect(intervalOf(pick({ preset }), NOW, null)).toEqual({ from: NOW - hours * HOUR, to: NOW, live: true });
  });

  it("按鈕那一段兩端一起跟著時間走", () => {
    const later = intervalOf(pick({ preset: "1h" }), NOW + MINUTE, null);
    expect(later).toEqual({ from: NOW + MINUTE - HOUR, to: NOW + MINUTE, live: true });
  });

  it("全部從最早一筆那天的 0:00 起算，只有結束跟著時間走", () => {
    const earliest = at("2026-02-03T17:20:00Z");
    expect(intervalOf(pick({ preset: "all" }), NOW, earliest)).toEqual({ from: at("2026-02-03T00:00:00Z"), to: NOW, live: true });
    expect(intervalOf(pick({ preset: "all" }), NOW + MINUTE, earliest)).toEqual({ from: at("2026-02-03T00:00:00Z"), to: NOW + MINUTE, live: true });
  });

  it("沒有資料時，全部從今天 0:00 起算", () => {
    expect(intervalOf(pick({ preset: "all" }), NOW, null)).toEqual({ from: at("2026-03-18T00:00:00Z"), to: NOW, live: true });
  });

  it("拖出來的一段蓋過自訂，自訂蓋過按鈕", () => {
    const custom = { from: at("2026-03-10T08:00:00Z"), to: at("2026-03-11T08:00:00Z") };
    const zoom = { from: at("2026-03-10T09:00:00Z"), to: at("2026-03-10T10:00:00Z") };
    expect(intervalOf(pick({ custom }), NOW, null)).toEqual({ ...custom, live: false });
    expect(intervalOf(pick({ custom, zoom }), NOW, null)).toEqual({ ...zoom, live: false });
  });

  it("固定的一段時間往後也不動", () => {
    const custom = { from: at("2026-03-10T08:00:00Z"), to: at("2026-03-11T08:00:00Z") };
    expect(intervalOf(pick({ custom }), NOW + HOUR, null)).toEqual({ ...custom, live: false });
  });

  it.each(["custom", "zoom"] as const)("%s 碰到現在的一段，現在往後一分鐘仍然是 live，只有結束跟著走", (key) => {
    const from = at("2026-03-18T09:00:00Z");
    const selection = pick({ [key]: { from, to: null } });
    expect(intervalOf(selection, NOW, null)).toEqual({ from, to: NOW, live: true });
    expect(intervalOf(selection, NOW + MINUTE, null)).toEqual({ from, to: NOW + MINUTE, live: true });
  });
});

describe("dayAt：分日照本機時間", () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it("換日光節約時間的那一天，昨天是 23 小時", () => {
    process.env.TZ = "America/New_York";
    const now = at("2026-03-09T16:00:00Z");
    expect(dayAt(now, -1)).toBe(at("2026-03-08T05:00:00Z"));
    expect(dayAt(now, 0)).toBe(at("2026-03-09T04:00:00Z"));
  });
});

describe("inInterval", () => {
  const from = at("2026-03-10T00:00:00Z");
  const to = at("2026-03-11T00:00:00Z");

  it("固定的一段左端含、右端不含", () => {
    const i = { from, to, live: false };
    expect(inInterval(from - 1, i)).toBe(false);
    expect(inInterval(from, i)).toBe(true);
    expect(inInterval(to - 1, i)).toBe(true);
    expect(inInterval(to, i)).toBe(false);
  });

  it("live 的一段沒有上限", () => {
    const i = { from, to, live: true };
    expect(inInterval(to, i)).toBe(true);
    expect(inInterval(to + 48 * HOUR, i)).toBe(true);
    expect(inInterval(from - 1, i)).toBe(false);
  });
});

describe("rangeText", () => {
  it("到現在的寫「現在」", () => {
    expect(rangeText({ from: at("2026-12-29T21:47:00Z"), to: at("2026-12-30T21:47:00Z"), live: true })).toEqual({ from: "12/29 21:47", to: "現在" });
  });

  it("固定而同一天的只寫一次日期", () => {
    expect(rangeText({ from: at("2026-12-30T08:00:00Z"), to: at("2026-12-30T15:00:00Z"), live: false })).toEqual({ from: "12/30 8:00", to: "15:00" });
  });

  it("固定而跨天的兩端都寫日期，結束在 0:00 算那一天", () => {
    expect(rangeText({ from: at("2026-12-29T08:00:00Z"), to: at("2026-12-30T15:00:00Z"), live: false })).toEqual({ from: "12/29 8:00", to: "12/30 15:00" });
    expect(rangeText({ from: at("2026-12-29T00:00:00Z"), to: at("2026-12-30T00:00:00Z"), live: false })).toEqual({ from: "12/29 0:00", to: "12/30 0:00" });
  });
});

describe("presetPhrase", () => {
  it.each<[Preset, string]>([
    ["1h", "最近 1 小時"],
    ["3h", "最近 3 小時"],
    ["8h", "最近 8 小時"],
    ["24h", "最近 24 小時"],
    ["48h", "最近 48 小時"],
    ["7d", "最近 7 天"],
    ["30d", "最近 30 天"],
    ["all", "全部時間"],
  ])("%s 是「%s」", (preset, phrase) => {
    expect(presetPhrase(preset)).toBe(phrase);
  });
});

describe("toMinute", () => {
  it("秒與毫秒歸零", () => {
    expect(toMinute("2026-03-18T12:34:56.789Z")).toBe("2026-03-18T12:34:00.000Z");
  });

  it("讀不懂的字串回空字串", () => {
    expect(toMinute("")).toBe("");
    expect(toMinute("不是時間")).toBe("");
  });
});
