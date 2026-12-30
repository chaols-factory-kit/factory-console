import { describe, expect, it } from "vitest";
import type { Interval } from "./time.ts";
import { weekPages } from "./weeks.ts";

// vitest 設定 TZ=UTC。2026-03-18 是星期三，那一週的週一是 3/16。
const at = (iso: string): number => Date.parse(iso);
const NOW = at("2026-03-18T12:34:00Z");
const DAY = 86_400_000;
const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const monday = (date: string): number => at(`${date}T00:00:00Z`);

const self = (row: number): number => row;
const since = (iso: string): Interval => ({ from: at(iso), to: NOW, live: true });
const rows = (...isos: string[]): number[] => isos.map(at);

// 三週有資料：3/16、3/2、2/23。3/9 那一週整週沒有。
const ROWS = rows("2026-03-17T10:00:00Z", "2026-03-16T00:00:00Z", "2026-03-04T10:00:00Z", "2026-02-27T10:00:00Z", "2026-02-25T10:00:00Z");
const ALL = since("2026-02-25T06:00:00Z");

describe("weekPages", () => {
  it("時段在 7 天以內，全部列出、沒有換頁", () => {
    const short = rows("2026-03-17T10:00:00Z", "2026-03-12T10:00:00Z");
    expect(weekPages(short, self, { from: NOW - 7 * DAY, to: NOW, live: true }, null)).toEqual({ rows: short, pager: null });
  });

  it("超過 7 天但只剩一週有資料，沒有換頁", () => {
    const one = rows("2026-03-17T10:00:00Z", "2026-03-16T10:00:00Z");
    expect(weekPages(one, self, ALL, null)).toEqual({ rows: one, pager: null });
    expect(weekPages([], self, ALL, null)).toEqual({ rows: [], pager: null });
  });

  it("打開是最新一週；週一開始", () => {
    const edge = rows("2026-03-16T00:00:00Z", "2026-03-15T23:59:00Z");
    const page = weekPages(edge, self, ALL, null);
    expect(page.rows).toEqual(rows("2026-03-16T00:00:00Z"));
    expect(page.pager).toMatchObject({ week: monday("2026-03-16"), count: 1, newer: null, older: monday("2026-03-09") });
  });

  it("整週沒有的跳過", () => {
    const newest = weekPages(ROWS, self, ALL, null);
    expect(newest.pager).toMatchObject({ week: monday("2026-03-16"), count: 2, newer: null, older: monday("2026-03-02") });
    const middle = weekPages(ROWS, self, ALL, monday("2026-03-02"));
    expect(middle.rows).toEqual(rows("2026-03-04T10:00:00Z"));
    expect(middle.pager).toMatchObject({ newer: monday("2026-03-16"), older: monday("2026-02-23") });
    const oldest = weekPages(ROWS, self, ALL, monday("2026-02-23"));
    expect(oldest.rows).toEqual(rows("2026-02-27T10:00:00Z", "2026-02-25T10:00:00Z"));
    expect(oldest.pager).toMatchObject({ count: 2, newer: monday("2026-03-02"), older: null });
  });

  it("記住的週不見了，落在比它舊的最近一週", () => {
    expect(weekPages(ROWS, self, ALL, monday("2026-03-09")).pager?.week).toBe(monday("2026-03-02"));
  });

  it("記住的週比全部都舊，落在最舊的一週", () => {
    expect(weekPages(ROWS, self, ALL, monday("2026-01-05")).pager?.week).toBe(monday("2026-02-23"));
  });

  it("換頁寫的起訖是週一到週日，不超出時段", () => {
    const span = (week: string): string[] => {
      const { pager } = weekPages(ROWS, self, ALL, monday(week));
      return [day(pager!.from), day(pager!.to)];
    };
    expect(span("2026-03-02")).toEqual(["2026-03-02", "2026-03-08"]);
    // 時段從 2/25 開始
    expect(span("2026-02-23")).toEqual(["2026-02-25", "2026-03-01"]);
    // 時段到今天
    expect(span("2026-03-16")).toEqual(["2026-03-16", "2026-03-18"]);
  });

  it("固定的一段結束在 0:00，換頁不寫到那一天", () => {
    const fixed = { from: at("2026-03-01T00:00:00Z"), to: at("2026-03-18T00:00:00Z"), live: false };
    const inside = rows("2026-03-16T10:00:00Z", "2026-03-04T10:00:00Z");
    expect(day(weekPages(inside, self, fixed, null).pager!.to)).toBe("2026-03-17");
  });

  it("比「現在」晚的一筆讓起訖跟到那一天，但不超過週日", () => {
    const ahead = rows("2026-03-19T01:00:00Z", "2026-03-04T10:00:00Z");
    expect(day(weekPages(ahead, self, ALL, null).pager!.to)).toBe("2026-03-19");
    const beyond = rows("2026-03-23T01:00:00Z", "2026-03-04T10:00:00Z");
    expect(day(weekPages(beyond, self, ALL, monday("2026-03-23")).pager!.to)).toBe("2026-03-23");
    const sunday = weekPages(beyond, self, { ...ALL, to: at("2026-03-23T02:00:00Z") }, monday("2026-03-02"));
    expect(day(sunday.pager!.to)).toBe("2026-03-08");
  });
});
