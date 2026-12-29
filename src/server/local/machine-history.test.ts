import { describe, expect, it } from "vitest";
import type { TimelineRange } from "../../shared/model.ts";
import { GAP_MS } from "../../shared/timeline.ts";
import { buildHelpers } from "./machine-history.ts";
import type { MachineLogRead, MachineLogRow } from "./machine-log.ts";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const NOW = Date.parse("2026-12-29T12:00:00Z");
const ago = (min: number): number => NOW - min * MIN;
const iso = (ms: number): string => new Date(ms).toISOString();

function row(at: number, o: Partial<MachineLogRow> = {}): MachineLogRow {
  return { at, name: "zz-a", reachable: true, cpu: 10, mem: 20, ...o };
}
const down = (at: number, o: Partial<MachineLogRow> = {}): MachineLogRow => row(at, { reachable: false, cpu: null, mem: null, ...o });
const ok = (rows: MachineLogRow[]): MachineLogRead => ({ state: "ok", rows });

const ONE = [{ name: "zz-a" }];
const TWO = [{ name: "zz-a" }, { name: "zz-b" }];

function one(rows: MachineLogRow[], range: TimelineRange = "24h") {
  return buildHelpers(ok(rows), ONE, { range, nowMs: NOW })[0]!;
}
const cpus = (rows: MachineLogRow[]) => one(rows).points.map((p) => (p === null ? "gap" : p.cpu));

describe("buildHelpers：稱呼與紀錄的狀態", () => {
  it("照登記順序給 key 與稱呼，不帶名稱", () => {
    const r = buildHelpers(ok([row(ago(1))]), TWO, { range: "24h", nowMs: NOW });
    expect(r.map((h) => [h.key, h.label])).toEqual([["h0", "輔機 A"], ["h1", "輔機 B"]]);
    expect(one([row(ago(1))]).label).toBe("輔機");
    expect(JSON.stringify(r)).not.toContain("zz-");
  });

  it("沒有登記回空陣列", () => {
    expect(buildHelpers(ok([row(ago(1))]), [], { range: "24h", nowMs: NOW })).toEqual([]);
  });

  it("一行紀錄都沒有（沒有這個檔或空檔）：每一台 empty、沒有點、沒有時段", () => {
    for (const read of [{ state: "none" } as const, ok([])]) {
      for (const h of buildHelpers(read, TWO, { range: "24h", nowMs: NOW })) {
        expect(h).toMatchObject({ log: "empty", points: [], outages: [], outage_count: 0 });
      }
    }
  });

  it("讀失敗是 failed", () => {
    const [h] = buildHelpers({ state: "failed" }, ONE, { range: "24h", nowMs: NOW });
    expect(h).toMatchObject({ log: "failed", points: [], outages: [], outage_count: 0 });
  });

  it("範圍內沒有這一台的行、也沒有重疊的時段是 empty；all 讀得到", () => {
    const rows = [down(ago(3000)), row(ago(2999))];
    expect(one(rows)).toMatchObject({ log: "empty", points: [], outages: [] });
    expect(one(rows, "all").log).toBe("ok");
    expect(one(rows, "7d").outages).toHaveLength(1);
  });

  it("兩台交錯的行各算各的", () => {
    const rows = [
      down(ago(4), { name: "zz-a" }),
      row(ago(4), { name: "zz-b", cpu: 70 }),
      row(ago(3), { name: "zz-a", cpu: 30 }),
      down(ago(3), { name: "zz-b" }),
      row(ago(2), { name: "zz-other" }),
    ];
    const [a, b] = buildHelpers(ok(rows), TWO, { range: "24h", nowMs: NOW });
    expect(a!.outages).toEqual([{ from: iso(ago(4)), to: iso(ago(3)), end: "recovered" }]);
    expect(b!.outages).toEqual([{ from: iso(ago(3)), to: null, end: "ongoing" }]);
    expect(a!.points.map((p) => p?.cpu)).toEqual([null, 30]);
    expect(b!.points.map((p) => p?.cpu)).toEqual([70, null]);
  });
});

describe("buildHelpers：連不上的時段", () => {
  it("false 開一段（後面的 false 不重開），true 收掉是 recovered", () => {
    const h = one([row(ago(5)), down(ago(4)), down(ago(3)), row(ago(2))]);
    expect(h.outages).toEqual([{ from: iso(ago(4)), to: iso(ago(2)), end: "recovered" }]);
    expect(h.outage_count).toBe(1);
  });

  it("reachable 是 null 的行不開也不收", () => {
    const h = one([row(ago(5), { reachable: null }), down(ago(4)), row(ago(3), { reachable: null }), row(ago(2))]);
    expect(h.outages).toEqual([{ from: iso(ago(4)), to: iso(ago(2)), end: "recovered" }]);
  });

  it("有時段時相隔超過 GAP_MS：收在上一行、unasked，這一行是 true 就沒有新的", () => {
    const h = one([down(ago(40)), down(ago(39)), row(ago(20)), row(ago(1))]);
    expect(h.outages).toEqual([{ from: iso(ago(40)), to: iso(ago(39)), end: "unasked" }]);
  });

  it("超過 GAP_MS 之後這一行還是 false：另開一段", () => {
    const h = one([down(ago(40)), down(ago(39)), down(ago(2)), row(ago(1))]);
    expect(h.outages).toEqual([
      { from: iso(ago(40)), to: iso(ago(39)), end: "unasked" },
      { from: iso(ago(2)), to: iso(ago(1)), end: "recovered" },
    ]);
  });

  it("剛好差 10 分鐘不算斷開", () => {
    const h = one([down(ago(11)), row(ago(11) + GAP_MS)]);
    expect(h.outages).toEqual([{ from: iso(ago(11)), to: iso(ago(1)), end: "recovered" }]);
    expect(h.points).not.toContain(null);
    const over = one([down(ago(11)), row(ago(11) + GAP_MS + 1)]);
    expect(over.outages).toEqual([{ from: iso(ago(11)), to: iso(ago(11)), end: "unasked" }]);
    expect(over.points).toContain(null);
  });

  it("讀完還開著，最後一行距現在不超過 GAP_MS 是 ongoing", () => {
    expect(one([down(ago(30)), down(ago(25)), down(ago(18)), down(ago(10))]).outages).toEqual([
      { from: iso(ago(30)), to: null, end: "ongoing" },
    ]);
  });

  it("讀完還開著，超過 GAP_MS 是 unasked，終點是最後一行", () => {
    expect(one([down(ago(30)), down(ago(25))]).outages).toEqual([{ from: iso(ago(30)), to: iso(ago(25)), end: "unasked" }]);
  });

  it("只有一行", () => {
    const h = one([down(ago(1))]);
    expect(h.log).toBe("ok");
    expect(h.outages).toEqual([{ from: iso(ago(1)), to: null, end: "ongoing" }]);
    expect(h.points).toEqual([{ at: iso(ago(1)), cpu: null, mem: null }]);
    expect(one([row(ago(1))]).points).toEqual([{ at: iso(ago(1)), cpu: 10, mem: 20 }]);
  });

  it("起點早於範圍照實寫；早就結束的不列", () => {
    const rows: MachineLogRow[] = [down(ago(3000)), row(ago(2999))];
    for (let m = 1445; m >= 1430; m -= 5) rows.push(down(ago(m)));
    rows.push(row(ago(1425)));
    const h = one(rows);
    expect(h.outages).toEqual([{ from: iso(ago(1445)), to: iso(ago(1425)), end: "recovered" }]);
    expect(h.outage_count).toBe(1);
  });

  it("超過 300 次只回最新的 300 筆，次數照算", () => {
    const rows: MachineLogRow[] = [];
    for (let i = 320; i >= 1; i -= 1) rows.push(down(ago(i * 2)), row(ago(i * 2 - 1)));
    const h = one(rows);
    expect(h.outage_count).toBe(320);
    expect(h.outages).toHaveLength(300);
    expect(h.outages[0]!.from).toBe(iso(ago(600)));
    expect(h.outages[299]!.from).toBe(iso(ago(2)));
  });
});

describe("buildHelpers：線的點", () => {
  // 24 小時切 240 格，一格 6 分鐘。12、11、10 分鐘前同一格。
  it("同一格取最高值，時間用第一行的", () => {
    const h = one([row(ago(12), { cpu: 10, mem: 60 }), row(ago(11), { cpu: 50, mem: 20 }), row(ago(10), { cpu: 30, mem: 40 })]);
    expect(h.points).toEqual([{ at: iso(ago(12)), cpu: 50, mem: 60 }]);
  });

  it("單次問不到：線斷，沒有時段", () => {
    const rows = [row(ago(12), { cpu: 40 }), row(ago(11), { cpu: null, mem: null }), row(ago(10), { cpu: 30 })];
    expect(cpus(rows)).toEqual([40, null, 30]);
    expect(one(rows).outages).toEqual([]);
  });

  it("cpu、mem 分開看", () => {
    const h = one([row(ago(12), { cpu: 40, mem: 50 }), row(ago(11), { cpu: null, mem: 70 }), row(ago(10), { cpu: 30, mem: 60 })]);
    expect(h.points.map((p) => [p!.cpu, p!.mem])).toEqual([[40, 50], [null, 70], [30, 60]]);
  });

  it("相鄰兩行差超過 GAP_MS，中間放 null", () => {
    expect(cpus([row(ago(40)), row(ago(1))])).toEqual([10, "gap", 10]);
  });

  it("範圍外與比現在晚的行不畫", () => {
    expect(one([row(ago(1500)), row(ago(1)), row(NOW + MIN)]).points).toEqual([{ at: iso(ago(1)), cpu: 10, mem: 20 }]);
  });

  it("一整天每分鐘一行降成 240 點；亂序的紀錄照時間排", () => {
    const rows = Array.from({ length: 1440 }, (_, i) => row(NOW - DAY + (i + 1) * MIN));
    expect(one(rows).points).toHaveLength(240);
    expect(one([...rows].reverse()).points).toEqual(one(rows).points);
  });

  it("沒數字的段超過 240 段，留最長的", () => {
    const rows: MachineLogRow[] = [];
    // 300 段各一行，加一段連續 5 行。
    for (let i = 605; i > 5; i -= 2) rows.push(row(ago(i + 1)), row(ago(i), { cpu: null, mem: null }));
    for (let i = 5; i >= 1; i -= 1) rows.push(row(ago(i), { cpu: null, mem: null }));
    rows.splice(rows.length - 5, 0, row(ago(5.5)));
    const points = one(rows).points;
    let runs = 0;
    points.forEach((p, i) => {
      if (p !== null && p.cpu === null && points[i - 1]?.cpu !== null) runs += 1;
    });
    expect(runs).toBe(240);
    // 最長的那一段還在：線的結尾是斷的。
    expect(points[points.length - 1]).toMatchObject({ cpu: null, mem: null });
  });
});
