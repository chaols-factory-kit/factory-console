import { describe, expect, it } from "vitest";
import type { SeverityLevel } from "../../shared/severity.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import type { Interval } from "../lists/time.ts";
import { axisEvery, buildLevelChart, cellName } from "./levelChart.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;

// 本機時間造時間，跟分格同一個時區。
const at = (m: number, d: number, h = 0, min = 0): number => new Date(2026, m - 1, d, h, min).getTime();
const span = (from: number, to: number, live = true): Interval => ({ from, to, live });

let seq = 0;
function item(shipped: number, severity: SeverityLevel | null = "normal"): UpdateLogItem {
  seq += 1;
  return { issue: seq, title: `標題${seq}`, summary: "", kind: "feature", tier: null, severity, shipped_at: new Date(shipped).toISOString(), spec: null, minor: false, missing: false, evidence: [] };
}

const NOW = at(12, 30, 21, 47);
const last = (hours: number): Interval => span(NOW - hours * HOUR, NOW);

describe("一格多長", () => {
  it.each([
    ["1 小時", 1, { minutes: 5 }, { minutes: 10 }],
    ["3 小時", 3, { minutes: 10 }, { minutes: 30 }],
    ["8 小時", 8, { minutes: 30 }, { minutes: 60 }],
    ["24 小時", 24, { minutes: 60 }, { minutes: 180 }],
    ["48 小時", 48, { minutes: 120 }, { minutes: 360 }],
    ["7 天", 168, { minutes: 360 }, { days: 1 }],
  ])("%s：電腦版最多 32 格、手機版最多 10 格", (_name, hours, desk, phone) => {
    const a = buildLevelChart([], last(hours), 32);
    const b = buildLevelChart([], last(hours), 10);
    expect([a.step, b.step]).toEqual([desk, phone]);
    expect(a.cells.length).toBeLessThanOrEqual(32);
    expect(b.cells.length).toBeLessThanOrEqual(10);
  });

  it("24 小時在電腦版一小時一格，從整點對齊", () => {
    const c = buildLevelChart([], last(24), 32);
    expect(c.cells).toHaveLength(25);
    expect(c.cells[0]!.start).toBe(at(12, 29, 21));
    expect(c.cells[0]!.from).toBe(at(12, 29, 21, 47));
    expect(c.cells[1]!.start).toBe(at(12, 29, 22));
    expect(c.cells[24]!.start).toBe(at(12, 30, 21));
    expect(c.cells[24]!.to).toBe(NOW);
  });

  it("30 天在電腦版一天一格", () => {
    const c = buildLevelChart([], last(720), 32);
    expect(c.step).toEqual({ days: 1 });
    expect(c.cells).toHaveLength(31);
    expect(c.cells[0]!.start).toBe(at(11, 30));
    expect(c.cells[30]!.start).toBe(at(12, 30));
  });

  it("超過 7 天一格放得下的量，用 7 的整數倍", () => {
    const long = span(new Date(2025, 0, 1).getTime(), NOW);
    for (const max of [32, 10]) {
      const c = buildLevelChart([], long, max);
      const days = (c.step as { days: number }).days;
      expect(days).toBeGreaterThan(7);
      expect(days % 7).toBe(0);
      expect(c.cells.length).toBeLessThanOrEqual(max);
      // 取最短的一種：少 7 天就超過上限
      expect(Math.ceil((at(12, 31) - long.from) / ((days - 7) * 24 * HOUR))).toBeGreaterThan(max);
    }
  });

  it("起訖相同也有一格", () => {
    expect(buildLevelChart([], span(at(12, 30, 10), at(12, 30, 10), false), 32).cells).toHaveLength(1);
    expect(buildLevelChart([], span(at(12, 30), at(12, 30), false), 32).cells).toHaveLength(1);
  });
});

describe("一天以上的對齊", () => {
  it("最後一格停在時段訖之後最近的 0:00，往前每 N 天一格蓋到起", () => {
    // 29 天多，手機 3 天一格
    const c = buildLevelChart([], span(at(12, 2), NOW), 10);
    expect(c.step).toEqual({ days: 3 });
    expect(c.cells.map((x) => x.start)).toEqual([at(12, 1), at(12, 4), at(12, 7), at(12, 10), at(12, 13), at(12, 16), at(12, 19), at(12, 22), at(12, 25), at(12, 28)]);
    expect(c.cells[0]!.from).toBe(at(12, 2));
  });

  it("時段訖剛好是 0:00，最後一格就停在那裡", () => {
    const c = buildLevelChart([], span(at(11, 11), at(12, 11), false), 32);
    expect(c.step).toEqual({ days: 1 });
    expect(c.cells).toHaveLength(30);
    expect(c.cells[c.cells.length - 1]!.start).toBe(at(12, 10));
    expect(c.cells[c.cells.length - 1]!.to).toBe(at(12, 11));
  });

  it("時段起點附近的則不漏", () => {
    // 起在下午：天數不到整數倍，最早那幾則在最前面一格
    const from = at(12, 1, 20);
    const rows = [item(at(12, 30, 9)), item(at(12, 1, 21)), item(from)];
    const c = buildLevelChart(rows, span(from, at(12, 30, 10)), 10);
    expect(c.cells[0]!.items.normal).toHaveLength(2);
    expect(c.cells.reduce((n, x) => n + x.items.normal.length, 0)).toBe(3);
  });
});

describe("放進哪一格與統計", () => {
  it("放進最後一個起不晚於上線時間的那一格；比現在晚的算在最後一格；順序照輸入", () => {
    const rows = [item(at(12, 30, 23)), item(at(12, 30, 21, 5)), item(at(12, 30, 21)), item(at(12, 30, 20, 59))];
    const c = buildLevelChart(rows, last(24), 32);
    const n = c.cells.length;
    expect(c.cells[n - 1]!.items.normal.map((i) => i.issue)).toEqual(rows.slice(0, 3).map((i) => i.issue));
    expect(c.cells[n - 2]!.items.normal.map((i) => i.issue)).toEqual([rows[3]!.issue]);
  });

  it("四列總數加起來等於有等級的則數；沒有等級的另外算、不進格子", () => {
    const rows = [
      item(at(12, 30, 1), "major"),
      item(at(12, 30, 2), "important"),
      item(at(12, 30, 3), "notice"),
      item(at(12, 30, 4), "notice"),
      item(at(12, 30, 5), "normal"),
      item(at(12, 30, 6), null),
      // 展示版舊快照沒有這一欄
      { ...item(at(12, 30, 7)), severity: undefined as unknown as null },
    ];
    const c = buildLevelChart(rows, last(24), 32);
    expect(c.totals).toEqual({ major: 1, important: 1, notice: 2, normal: 1 });
    expect(c.count).toBe(7);
    expect(c.unrated).toBe(2);
    const inCells = c.cells.reduce((s, x) => s + Object.values(x.items).reduce((a, l) => a + l.length, 0), 0);
    expect(inCells).toBe(5);
  });
});

describe("格子的日期", () => {
  it("不到一天寫對齊的起訖；一天寫那一天；多天寫切過的起訖", () => {
    const hourly = buildLevelChart([], last(24), 32);
    expect(cellName(hourly.cells[0]!, hourly.step)).toBe("12/29 21:00 – 22:00");
    const daily = buildLevelChart([], last(720), 32);
    expect(cellName(daily.cells[0]!, daily.step)).toBe("11/30");
    const three = buildLevelChart([], span(at(12, 2), NOW), 10);
    expect(cellName(three.cells[0]!, three.step)).toBe("12/2 – 12/3");
    expect(cellName(three.cells[9]!, three.step)).toBe("12/28 – 12/30");
  });
});

describe("時間軸", () => {
  it("隔幾格寫一個：手機 4 個以內、電腦 10 個以內", () => {
    expect([axisEvery(25, false), axisEvery(31, false), axisEvery(10, true), axisEvery(9, true), axisEvery(1, false)]).toEqual([3, 4, 3, 3, 1]);
  });
});
