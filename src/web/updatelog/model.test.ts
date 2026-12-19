import { describe, expect, it } from "vitest";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { buildDays, dayLabel, isFiltering, itemHref, listHref, localDay, matchesText, parseQuery, queryString } from "./model.ts";

const at = (y: number, mo: number, d: number, h: number, mi = 0): string => new Date(y, mo - 1, d, h, mi).toISOString();

function item(issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return {
    issue,
    title: `標題${issue}`,
    summary: `說明${issue}`,
    kind: "feature",
    tier: null,
    severity: null,
    shipped_at: at(2026, 12, 15, 12),
    spec: null,
    minor: false,
    missing: false,
    evidence: [],
    ...over,
  };
}

describe("localDay：廠主本機時區分日", () => {
  it("跨午夜的兩個時間分在不同天", () => {
    expect(localDay(at(2026, 12, 15, 23, 59))).toBe("2026-12-15");
    expect(localDay(at(2026, 12, 16, 0, 1))).toBe("2026-12-16");
  });
  it("壞的時間回空字串，標題寫日期不明", () => {
    expect(localDay("不是時間")).toBe("");
    expect(dayLabel("")).toBe("日期不明");
  });
  it("日期標題：月、日、星期", () => {
    expect(dayLabel("2026-12-16")).toBe("12 月 16 日（三）");
  });
});

describe("buildDays", () => {
  const items = [
    item(5, { shipped_at: at(2026, 12, 16, 0, 30) }),
    item(4, { shipped_at: at(2026, 12, 15, 23, 30), minor: true, kind: "bug" }),
    item(3, { shipped_at: at(2026, 12, 15, 10), kind: "bug" }),
  ];
  it("分日、一般的則與小事分開、順序照輸入", () => {
    const d = buildDays(items, { kind: "all", q: "" });
    expect(d.map((g) => g.day)).toEqual(["2026-12-16", "2026-12-15"]);
    expect(d[1]!.regular.map((i) => i.issue)).toEqual([3]);
    expect(d[1]!.minor.map((i) => i.issue)).toEqual([4]);
  });
  it("類型篩選同時作用在一般的則與小事；沒有符合的那天不出現", () => {
    const d = buildDays(items, { kind: "bug", q: "" });
    expect(d.map((g) => g.day)).toEqual(["2026-12-15"]);
    expect(d[0]!.regular.map((i) => i.issue)).toEqual([3]);
    expect(d[0]!.minor.map((i) => i.issue)).toEqual([4]);
  });
  it("搜尋同時作用在一般的則與小事", () => {
    const d = buildDays(items, { kind: "all", q: "標題4" });
    expect(d).toHaveLength(1);
    expect(d[0]!.regular).toEqual([]);
    expect(d[0]!.minor.map((i) => i.issue)).toEqual([4]);
  });
  it("沒有一則符合是空陣列", () => {
    expect(buildDays(items, { kind: "all", q: "不存在的字" })).toEqual([]);
  });
});

describe("matchesText", () => {
  const i = item(1402, { title: "橫幅分三級", summary: "重、中、輕" });
  it("比對標題、說明、編號（可帶 #）", () => {
    expect(matchesText(i, "橫幅")).toBe(true);
    expect(matchesText(i, "輕")).toBe(true);
    expect(matchesText(i, "1402")).toBe(true);
    expect(matchesText(i, "#1402")).toBe(true);
    expect(matchesText(i, "找不到")).toBe(false);
  });
  it("空白與只有 # 都算沒字、全部符合", () => {
    expect(matchesText(i, "  ")).toBe(true);
    expect(matchesText(i, "")).toBe(true);
  });
  it("大小寫不分", () => {
    expect(matchesText(item(1, { title: "Banner" }), "bAnNeR")).toBe(true);
  });
});

describe("查詢參數", () => {
  it("來回一致；預設不寫進網址", () => {
    expect(queryString({ kind: "all", q: "" })).toBe("");
    expect(parseQuery(listHref({ kind: "bug", q: "字 一" }))).toEqual({ kind: "bug", q: "字 一" });
    expect(itemHref(7, { kind: "copy", q: "" })).toBe("#/update-log/7?kind=copy");
  });
  it("壞的類型當全部", () => {
    expect(parseQuery("#/update-log?kind=x")).toEqual({ kind: "all", q: "" });
    expect(parseQuery("#/update-log")).toEqual({ kind: "all", q: "" });
  });
  it("isFiltering", () => {
    expect(isFiltering({ kind: "all", q: " " })).toBe(false);
    expect(isFiltering({ kind: "bug", q: "" })).toBe(true);
    expect(isFiltering({ kind: "all", q: "a" })).toBe(true);
  });
});
