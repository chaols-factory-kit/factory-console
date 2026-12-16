import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GAP_MS } from "../../shared/timeline.ts";
import type { ConfigChange, ConfigChanges } from "./factory-changes.ts";
import type { DispatchRead, DispatchRow } from "./timeline-rounds.ts";
import { computeTimeline, type TimelineInput, type TimelineOpts } from "./timeline-stats.ts";
import type { WhereRound } from "./where-rounds.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);

let tz: string | undefined;
beforeAll(() => {
  tz = process.env.TZ;
  process.env.TZ = "UTC";
});
afterAll(() => {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
});

function round(at: number, o: Partial<WhereRound> = {}): WhereRound {
  return {
    id: `r${at}-${Math.random()}`,
    at,
    ms: null,
    task: null,
    station: null,
    skill: null,
    tokens: null,
    cost: null,
    turns: null,
    prompt: null,
    cache_read: null,
    result: "success",
    ...o,
  };
}

function row(at: number, o: Partial<DispatchRow> = {}): DispatchRow {
  return { at, running: 1, halt: null, used: null, limit: null, cpu: null, mem: null, ...o };
}

const ok = (rows: DispatchRow[]): DispatchRead => ({ state: "ok", rows });
const chg = (at: number, key = "parallel", from = "4", to = "6"): ConfigChange => ({
  at,
  items: [{ key, from, to }],
  title: "",
});
const changesOk = (...c: ConfigChange[]): ConfigChanges => ({ state: "ok", changes: c });

function run(input: Partial<TimelineInput>, o: Partial<TimelineOpts> = {}) {
  return computeTimeline(
    { rounds: [], rows: ok([]), changes: changesOk(), ...input },
    { range: "7d", compare: null, nowMs: NOW, minRemaining: 500, keepDays: 30, ...o },
  );
}

describe("範圍", () => {
  it("24h：剛好 24 小時前算在內，早一毫秒不算", () => {
    const r = run(
      { rounds: [round(NOW - DAY, { tokens: 1 }), round(NOW - DAY - 1, { tokens: 100 })] },
      { range: "24h" },
    );
    const sum = r.usage.points.reduce((a, p) => a + (p.tokens ?? 0), 0);
    expect(sum).toBe(1);
  });

  it("7d 的下限是 now - 7d；all 從各來源最早的一筆起", () => {
    const early = NOW - 20 * DAY;
    const r = run(
      { rounds: [round(early, { tokens: 5 }), round(NOW - 8 * DAY, { tokens: 7 })], rows: ok([row(NOW - 3 * DAY)]) },
      { range: "all" },
    );
    expect(r.usage.points[0]!.at).toBe(new Date(early).toISOString());
    expect(r.usage.points.reduce((a, p) => a + (p.tokens ?? 0), 0)).toBe(12);
    expect(r.sources.traces.since).toBe(new Date(early).toISOString());
    expect(r.sources.dispatch.since).toBe(new Date(NOW - 3 * DAY).toISOString());
    expect(r.sources.dispatch.keep_days).toBe(30);
    const r7 = run({ rounds: [round(early, { tokens: 5 })] });
    expect(r7.usage.state).toBe("empty");
  });

  it("回應帶 range 與 now", () => {
    const r = run({}, { range: "24h" });
    expect(r.range).toBe("24h");
    expect(r.now).toBe(new Date(NOW).toISOString());
  });
});

describe("用量長條", () => {
  it("7d 每天一桶；沒有輪的桶是 null 不是 0；缺值不加並計數", () => {
    const d1 = Date.UTC(2026, 11, 2, 10);
    const r = run({
      rounds: [
        round(d1, { cost: 1, tokens: 10 }),
        round(d1 + MIN, { cost: 2, tokens: null }),
        round(d1 + 2 * MIN, { cost: null, tokens: 5 }),
      ],
    });
    const p = r.usage.points.find((x) => x.at === new Date(Date.UTC(2026, 11, 2)).toISOString())!;
    expect(p.cost).toBe(3);
    expect(p.tokens).toBe(15);
    expect(r.usage.cost_missing).toBe(1);
    expect(r.usage.tokens_missing).toBe(1);
    expect(r.usage.bucket).toBe("day");
    const none = r.usage.points.find((x) => x.at === new Date(Date.UTC(2026, 11, 3)).toISOString())!;
    expect(none.cost).toBeNull();
    expect(none.tokens).toBeNull();
  });

  it("桶裡有輪、但全缺金額：金額是 null 不是 0", () => {
    const r = run({ rounds: [round(Date.UTC(2026, 11, 3, 1), { tokens: 4 })] });
    const p = r.usage.points.find((x) => x.tokens === 4)!;
    expect(p.cost).toBeNull();
  });

  it("24h 每小時一桶，第一桶從範圍開始算", () => {
    const r = run({ rounds: [round(NOW - 30 * MIN, { tokens: 3 })] }, { range: "24h" });
    expect(r.usage.bucket).toBe("hour");
    expect(r.usage.points[0]!.at).toBe(new Date(NOW - DAY).toISOString());
    expect(r.usage.points[1]!.at).toBe(new Date(Date.UTC(2026, 11, 3, 13)).toISOString());
    expect(r.usage.points.at(-2)!.tokens).toBe(3);
    expect(r.usage.points.at(-1)!.tokens).toBeNull();
  });

  it("範圍內沒有輪是 empty；動作紀錄讀不到是 failed", () => {
    expect(run({ rounds: [] }).usage.state).toBe("empty");
    expect(run({ rounds: null }).usage.state).toBe("failed");
    expect(run({ rounds: null }).sources.traces.state).toBe("failed");
  });

  it("all 超過 180 天每週一桶", () => {
    const r = run({ rounds: [round(NOW - 400 * DAY, { tokens: 1 }), round(NOW - DAY, { tokens: 1 })] }, { range: "all" });
    expect(r.usage.bucket).toBe("week");
    expect(r.usage.points.length).toBeLessThanOrEqual(60);
  });

  it("夏令時間那一天：每天一桶仍從本機零點起，桶數不亂", () => {
    const prev = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      const now = Date.UTC(2026, 2, 10, 15); // 夏令開始（3/8）之後
      const r = computeTimeline(
        { rounds: [round(now - 36 * HOUR, { tokens: 1 })], rows: ok([]), changes: changesOk() },
        { range: "7d", compare: null, nowMs: now, minRemaining: 500, keepDays: 30 },
      );
      const days = r.usage.points.slice(1); // 第一桶從範圍開始算
      for (const p of days) expect(new Date(p.at).getHours()).toBe(0);
      expect(r.usage.points.length).toBeGreaterThanOrEqual(8);
      expect(r.usage.points.length).toBeLessThanOrEqual(9);
    } finally {
      process.env.TZ = prev;
    }
  });
});

describe("工人數階梯與斷開", () => {
  it("running 有值的行進階梯，null 的不進", () => {
    const r = run({ rows: ok([row(NOW - 3 * MIN, { running: 2 }), row(NOW - 2 * MIN, { running: null }), row(NOW - MIN, { running: 0 })]) });
    expect(r.workers.points).toEqual([
      { at: new Date(NOW - 3 * MIN).toISOString(), running: 2 },
      { at: new Date(NOW - MIN).toISOString(), running: 0 },
    ]);
  });

  it("相隔超過 10 分鐘斷開成 null 點，剛好 10 分鐘不斷", () => {
    const a = NOW - 60 * MIN;
    const r = run({ rows: ok([row(a), row(a + GAP_MS), row(a + GAP_MS + GAP_MS + 1)]) });
    expect(r.workers.points.map((p) => (p === null ? null : p.running))).toEqual([1, 1, null, 1]);
  });

  it("4 萬行：每張圖的點數 ≤ 240，取每份的最大值", () => {
    const rows: DispatchRow[] = [];
    const start = NOW - 7 * DAY;
    const step = (7 * DAY) / 40_000;
    for (let i = 0; i < 40_000; i += 1) {
      rows.push(row(Math.floor(start + i * step), { running: i % 1000 === 0 ? 9 : 1, used: i % 500, limit: 5000, cpu: 10, mem: 20 }));
    }
    const r = run({ rows: ok(rows) });
    expect(r.workers.points.length).toBeLessThanOrEqual(240);
    expect(r.quota.points.length).toBeLessThanOrEqual(240);
    expect(r.machine.points.length).toBeLessThanOrEqual(240);
    expect(Math.max(...r.workers.points.map((p) => p?.running ?? 0))).toBe(9);
    expect(r.quota.max_used).toBe(499);
    expect(JSON.stringify(r).length).toBeLessThan(200 * 1024);
  });

  it("很多斷開時點數（含 null）仍 ≤ 240", () => {
    const rows: DispatchRow[] = [];
    for (let i = 0; i < 1000; i += 1) rows.push(row(NOW - 6 * DAY + i * 20 * MIN));
    const r = run({ rows: ok(rows) });
    expect(r.workers.points.length).toBeLessThanOrEqual(240);
  });

  it("派工紀錄 none、failed、範圍內沒有行各有明確結果", () => {
    expect(run({ rows: { state: "none" } }).workers.state).toBe("empty");
    expect(run({ rows: { state: "none" } }).sources.dispatch.state).toBe("none");
    expect(run({ rows: { state: "failed" } }).workers.state).toBe("failed");
    expect(run({ rows: { state: "failed" } }).sources.dispatch.state).toBe("failed");
    const empty = run({ rows: ok([row(NOW - 20 * DAY)]) });
    expect(empty.workers.state).toBe("empty");
    expect(empty.sources.dispatch.state).toBe("ok");
    expect(run({ rows: ok([row(NOW - MIN)]) }).workers.state).toBe("ok");
  });
});

describe("停派時段", () => {
  it("連續同值合成一段，to 是下一個不同值的行", () => {
    const t = NOW - 30 * MIN;
    const r = run({
      rows: ok([row(t), row(t + MIN, { halt: "usage-limit" }), row(t + 2 * MIN, { halt: "usage-limit" }), row(t + 3 * MIN, { halt: "github-quota" }), row(t + 4 * MIN)]),
    });
    expect(r.workers.halts).toEqual([
      { from: new Date(t + MIN).toISOString(), to: new Date(t + 3 * MIN).toISOString(), reason: "usage-limit", raw: null },
      { from: new Date(t + 3 * MIN).toISOString(), to: new Date(t + 4 * MIN).toISOString(), reason: "github-quota", raw: null },
    ]);
    expect(r.workers.halt_truncated).toBe(false);
  });

  it("不認得的 halt 是 other 並保留原值", () => {
    const t = NOW - 10 * MIN;
    const r = run({ rows: ok([row(t, { halt: "brand-new" }), row(t + MIN)]) });
    expect(r.workers.halts[0]).toMatchObject({ reason: "other", raw: "brand-new" });
  });

  it("斷開處：那一段在最後一行加 60 秒結束，不拉到下一行", () => {
    const t = NOW - 60 * MIN;
    const r = run({ rows: ok([row(t, { halt: "docker-down" }), row(t + MIN, { halt: "docker-down" }), row(t + 40 * MIN)]) });
    expect(r.workers.halts[0]).toMatchObject({
      from: new Date(t).toISOString(),
      to: new Date(t + 2 * MIN).toISOString(),
      reason: "docker-down",
    });
  });

  it("最後一段還沒結束，to 是現在", () => {
    const t = NOW - 5 * MIN;
    const r = run({ rows: ok([row(t, { halt: "max-starts" }), row(t + MIN, { halt: "max-starts" })]) });
    expect(r.workers.halts[0]!.to).toBe(new Date(NOW).toISOString());
  });

  it("超過 300 段保留最長的 300 段，halt_truncated 為 true", () => {
    const rows: DispatchRow[] = [];
    let t = NOW - 6 * DAY;
    for (let i = 0; i < 400; i += 1) {
      // 第 i 段停 (i % 7) + 1 行，之後一行沒停。
      const n = (i % 7) + 1;
      for (let k = 0; k < n; k += 1) {
        rows.push(row(t, { halt: "github-quota" }));
        t += MIN;
      }
      rows.push(row(t));
      t += MIN;
    }
    const r = run({ rows: ok(rows) });
    expect(r.workers.halts).toHaveLength(300);
    expect(r.workers.halt_truncated).toBe(true);
    const sorted = r.workers.halts.map((h) => h.from);
    expect([...sorted].sort()).toEqual(sorted);
    // 最短的 1 行那些先被丟掉。
    expect(Math.min(...r.workers.halts.map((h) => Date.parse(h.to) - Date.parse(h.from)))).toBeGreaterThanOrEqual(2 * MIN);
  });
});

describe("已使用量與門檻", () => {
  it("used、limit、threshold = limit - minRemaining、最高", () => {
    const t = NOW - 10 * MIN;
    const r = run({ rows: ok([row(t, { used: 100, limit: 5000 }), row(t + MIN, { used: 300, limit: 5000 }), row(t + 2 * MIN, { used: null, limit: null })]) });
    expect(r.quota.points).toEqual([
      { at: new Date(t).toISOString(), used: 100 },
      { at: new Date(t + MIN).toISOString(), used: 300 },
    ]);
    expect(r.quota.limit).toBe(5000);
    expect(r.quota.threshold).toBe(4500);
    expect(r.quota.max_used).toBe(300);
    expect(r.quota.over_count).toBe(0);
  });

  it("連續超過算一次", () => {
    const t = NOW - 20 * MIN;
    const used = [4600, 4700, 100, 4600, 100, 4999];
    const r = run({ rows: ok(used.map((u, i) => row(t + i * MIN, { used: u, limit: 5000 }))) });
    expect(r.quota.over_count).toBe(3);
  });

  it("沒有 limit 時不算超過幾次（null），門檻也是 null", () => {
    const r = run({ rows: ok([row(NOW - MIN, { used: null, limit: null })]) });
    expect(r.quota.limit).toBeNull();
    expect(r.quota.threshold).toBeNull();
    expect(r.quota.over_count).toBeNull();
    expect(r.quota.max_used).toBeNull();
  });

  it("limit 取範圍內最後一個有值的；minRemaining 用傳進來的", () => {
    const t = NOW - 5 * MIN;
    const r = run({ rows: ok([row(t, { used: 1, limit: 5000 }), row(t + MIN, { used: 2, limit: 12500 }), row(t + 2 * MIN, { used: null, limit: null })]) }, { minRemaining: 1000 });
    expect(r.quota.limit).toBe(12500);
    expect(r.quota.threshold).toBe(11500);
  });
});

describe("機器", () => {
  it("缺一邊只缺那一條線", () => {
    const t = NOW - 5 * MIN;
    const r = run({ rows: ok([row(t, { cpu: 10, mem: null }), row(t + MIN, { cpu: null, mem: 40 }), row(t + 2 * MIN, { cpu: null, mem: null })]) });
    expect(r.machine.points).toEqual([
      { at: new Date(t).toISOString(), cpu: 10, mem: null },
      { at: new Date(t + MIN).toISOString(), cpu: null, mem: 40 },
    ]);
  });

  it("降點取最大值，不取平均", () => {
    const rows: DispatchRow[] = [];
    for (let i = 0; i < 1000; i += 1) rows.push(row(NOW - 2 * DAY + i * MIN, { cpu: i === 500 ? 99 : 1, mem: 5 }));
    const r = run({ rows: ok(rows) });
    expect(r.machine.points.length).toBeLessThanOrEqual(240);
    expect(Math.max(...r.machine.points.map((p) => p?.cpu ?? 0))).toBe(99);
  });
});

describe("5 小時上限", () => {
  it("連續 usage-limit 算一次，時間是停派時段的長度，不混別的原因", () => {
    const t = NOW - 5 * HOUR;
    const rows = [
      row(t, { halt: "usage-limit" }),
      row(t + 10 * MIN, { halt: "usage-limit" }),
      row(t + 20 * MIN, { halt: "github-quota" }),
      row(t + 30 * MIN),
      row(t + 40 * MIN, { halt: "usage-limit" }),
      row(t + 45 * MIN),
    ];
    const r = run({ rows: ok(rows) });
    expect(r.limit_hits.state).toBe("ok");
    expect(r.limit_hits.count).toBe(2);
    expect(r.limit_hits.total_ms).toBe(20 * MIN + 5 * MIN);
    expect(r.limit_hits.hits[0]).toEqual({ from: new Date(t).toISOString(), ms: 20 * MIN, before_range: false, ongoing: false });
  });

  it("範圍開始之前就在停：從範圍開始算，before_range", () => {
    const from = NOW - 24 * HOUR;
    const rows = [row(from - 2 * MIN, { halt: "usage-limit" }), row(from + MIN, { halt: "usage-limit" }), row(from + 2 * MIN)];
    const r = run({ rows: ok(rows) }, { range: "24h" });
    expect(r.limit_hits.count).toBe(1);
    expect(r.limit_hits.hits[0]).toMatchObject({ from: new Date(from).toISOString(), ms: 2 * MIN, before_range: true });
  });

  it("還沒結束算到現在，ongoing", () => {
    const rows = [row(NOW - 2 * MIN, { halt: "usage-limit" }), row(NOW - MIN, { halt: "usage-limit" })];
    const r = run({ rows: ok(rows) });
    expect(r.limit_hits.hits[0]).toMatchObject({ ms: 2 * MIN, ongoing: true });
  });

  it("沒有就是 count 0，state 仍是 ok；沒有派工紀錄是 empty；讀不到是 failed", () => {
    expect(run({ rows: ok([row(NOW - MIN)]) }).limit_hits).toMatchObject({ state: "ok", count: 0, total_ms: 0, hits: [] });
    expect(run({ rows: { state: "none" } }).limit_hits.state).toBe("empty");
    expect(run({ rows: { state: "failed" } }).limit_hits.state).toBe("failed");
  });

  it("hits 只留最近 50 次，count 與總時間照全部算", () => {
    const rows: DispatchRow[] = [];
    let t = NOW - 6 * DAY;
    for (let i = 0; i < 80; i += 1) {
      rows.push(row(t, { halt: "usage-limit" }), row(t + MIN));
      t += 2 * MIN;
    }
    const r = run({ rows: ok(rows) });
    expect(r.limit_hits.count).toBe(80);
    expect(r.limit_hits.hits).toHaveLength(50);
    expect(r.limit_hits.total_ms).toBe(80 * MIN);
    expect(r.limit_hits.hits.at(-1)!.from).toBe(new Date(t - 2 * MIN).toISOString());
  });
});

describe("設定改動標線", () => {
  it("範圍內的全部回，label 前 3 項、超過加等 N 項，full 全部", () => {
    const c: ConfigChange = {
      at: NOW - DAY,
      items: [
        { key: "parallel", from: "4", to: "6" },
        { key: "a", from: null, to: "1" },
        { key: "b", from: "x", to: null },
        { key: "c", from: null, to: null },
      ],
      title: "",
    };
    const r = run({ changes: changesOk(chg(NOW - 20 * DAY), c) });
    expect(r.changes.marks).toHaveLength(1);
    const m = r.changes.marks[0]!;
    expect(m.label).toContain("parallel 4 → 6");
    expect(m.label).toContain("等 4 項");
    expect(m.label).not.toContain("c");
    expect(m.full).toContain("c");
    expect(m.fallback_title).toBeNull();
  });

  it("解析不出：fallback_title 是 commit 標題", () => {
    const r = run({ changes: changesOk({ at: NOW - DAY, items: [], title: "改了一些" }) });
    expect(r.changes.marks[0]!.fallback_title).toBe("改了一些");
  });

  it("沒有改動是 ok 而且 marks 空；讀不到是 failed", () => {
    expect(run({}).changes).toEqual({ state: "ok", marks: [] });
    expect(run({ changes: { state: "failed" } }).changes).toEqual({ state: "failed", marks: [] });
  });

  it("all 範圍包含比 7 天更早的改動", () => {
    const r = run({ changes: changesOk(chg(NOW - 20 * DAY)) }, { range: "all" });
    expect(r.changes.marks).toHaveLength(1);
  });
});

describe("前後比較", () => {
  const C1 = NOW - 6 * DAY;
  const C2 = NOW - 3 * DAY;

  function rounds(): WhereRound[] {
    const out: WhereRound[] = [];
    for (let d = 0; d < 7; d += 1) {
      const t = NOW - (7 - d) * DAY + 5 * HOUR;
      out.push(round(t, { task: 100 + d, station: "實作", tokens: 100 * (d + 1), ms: 1000 * (d + 1) }));
    }
    return out;
  }

  it("預設選範圍內最近一次，options 是範圍內的全部", () => {
    const r = run({ rounds: rounds(), rows: ok([row(NOW - 7 * DAY)]), changes: changesOk(chg(C1), chg(C2)) });
    expect(r.compare.state).toBe("ok");
    if (r.compare.state !== "ok") return;
    expect(r.compare.at).toBe(new Date(C2).toISOString());
    expect(r.compare.options.map((o) => o.at)).toEqual([new Date(C1).toISOString(), new Date(C2).toISOString()]);
  });

  it("compare 指到清單裡的一次就選它；不在清單裡退回最近一次", () => {
    const input = { rounds: rounds(), rows: ok([row(NOW - 7 * DAY)]), changes: changesOk(chg(C1), chg(C2)) };
    const a = run(input, { compare: C1 });
    expect(a.compare.state === "ok" && a.compare.at).toBe(new Date(C1).toISOString());
    const b = run(input, { compare: 12345 });
    expect(b.compare.state === "ok" && b.compare.at).toBe(new Date(C2).toISOString());
  });

  it("範圍內沒有改動：no-change", () => {
    expect(run({ rounds: rounds(), changes: changesOk(chg(NOW - 20 * DAY)) }).compare).toEqual({ state: "no-change" });
    expect(run({ rounds: rounds(), changes: changesOk() }).compare).toEqual({ state: "no-change" });
  });

  it("設定歷史或動作紀錄讀不到：failed", () => {
    expect(run({ changes: { state: "failed" } }).compare).toEqual({ state: "failed" });
    expect(run({ rounds: null, changes: changesOk(chg(C2)) }).compare).toEqual({ state: "failed" });
  });

  it("兩邊同長，改之前不跨過再前一次改動，縮短就 shortened", () => {
    // C1 在 6 天前，C2 在 3 天前。選 C2：改之後長 L = 3 天（到現在），改之前最多回到 C1（3 天）。
    const r1 = run({ rounds: rounds(), rows: ok([row(NOW - 7 * DAY)]), changes: changesOk(chg(C1), chg(C2)) });
    if (r1.compare.state !== "ok") throw new Error("not ok");
    expect(r1.compare.shortened).toBe(false);
    expect(Date.parse(r1.compare.after.to) - Date.parse(r1.compare.after.from)).toBe(3 * DAY);
    expect(r1.compare.before.from).toBe(new Date(C1).toISOString());
    expect(r1.compare.before.to).toBe(new Date(C2).toISOString());

    // 再前一次更近（2 天前）：兩邊都縮成 1 天。
    const near = NOW - 4 * DAY;
    const r2 = run({ rounds: rounds(), rows: ok([row(NOW - 7 * DAY)]), changes: changesOk(chg(near), chg(C2)) });
    if (r2.compare.state !== "ok") throw new Error("not ok");
    expect(r2.compare.shortened).toBe(true);
    expect(r2.compare.before.from).toBe(new Date(near).toISOString());
    expect(Date.parse(r2.compare.after.to) - Date.parse(r2.compare.after.from)).toBe(DAY);
  });

  it("改之後最長 7 天", () => {
    const c = NOW - 10 * DAY;
    const r = run({ rounds: [round(NOW - 20 * DAY, { tokens: 1 })], rows: ok([row(NOW - 20 * DAY)]), changes: changesOk(chg(c)) }, { range: "all" });
    if (r.compare.state !== "ok") throw new Error("not ok");
    expect(Date.parse(r.compare.after.to) - Date.parse(r.compare.after.from)).toBe(7 * DAY);
    expect(Date.parse(r.compare.before.to) - Date.parse(r.compare.before.from)).toBe(7 * DAY);
  });

  it("再與資料有的範圍取交集，縮到比 1 小時短是 too-short", () => {
    const c = NOW - 2 * DAY;
    const tooShort = run({ rounds: [round(c - 30 * MIN, { tokens: 1 })], changes: changesOk(chg(c)) });
    expect(tooShort.compare).toEqual({ state: "too-short" });
    const shorter = run({ rounds: [round(c - 6 * HOUR, { tokens: 1 })], changes: changesOk(chg(c)) });
    if (shorter.compare.state !== "ok") throw new Error("not ok");
    expect(shorter.compare.shortened).toBe(true);
    expect(Date.parse(shorter.compare.before.to) - Date.parse(shorter.compare.before.from)).toBe(6 * HOUR);
    expect(Date.parse(shorter.compare.after.to) - Date.parse(shorter.compare.after.from)).toBe(6 * HOUR);
  });

  it("每筆任務 token 中位數（偶數個取中間兩個平均）、沒有 task 的不進、缺的不加", () => {
    const c = NOW - 4 * DAY;
    const before = c - HOUR;
    const rs = [
      round(before, { task: 1, tokens: 10 }),
      round(before + MIN, { task: 1, tokens: 20 }), // task 1 = 30
      round(before + 2 * MIN, { task: 2, tokens: 50 }), // task 2 = 50
      round(before + 3 * MIN, { task: null, tokens: 9999 }),
      round(before + 4 * MIN, { task: 3, tokens: null }), // 全缺，不進
      round(c - 5 * HOUR, {}), // 讓資料最早的時間夠早，兩邊各 5 小時
      round(c + HOUR, { task: 4, tokens: 7 }),
    ];
    const r = run({ rounds: rs, rows: ok([row(c - 5 * DAY)]), changes: changesOk(chg(c)) });
    if (r.compare.state !== "ok") throw new Error("not ok");
    expect(r.compare.before.task_tokens_median).toBe(40);
    expect(r.compare.after.task_tokens_median).toBe(7);
  });

  it("沒有任務是 null", () => {
    const c = NOW - 4 * DAY;
    const r = run({ rounds: [round(c - HOUR, { tokens: 5 })], rows: ok([row(c - 5 * DAY)]), changes: changesOk(chg(c)) });
    if (r.compare.state !== "ok") throw new Error("not ok");
    expect(r.compare.before.task_tokens_median).toBeNull();
    expect(r.compare.after.task_tokens_median).toBeNull();
  });

  it("每站每輪時間中位數；其中一邊沒有輪是 null 不是 0", () => {
    const c = NOW - 4 * DAY;
    const rs = [
      round(c - 2 * HOUR, { station: "實作", ms: 1000 }),
      round(c - HOUR, { station: "實作", ms: 3000 }),
      round(c - HOUR, { station: "審查", ms: null }),
      round(c + HOUR, { station: "實作", ms: 500 }),
    ];
    const r = run({ rounds: rs, rows: ok([row(c - 5 * DAY)]), changes: changesOk(chg(c)) });
    if (r.compare.state !== "ok") throw new Error("not ok");
    const by = (side: "before" | "after", s: string) => r.compare.state === "ok" ? r.compare[side].stations.find((x) => x.station === s)!.median_ms : undefined;
    expect(by("before", "實作")).toBe(2000);
    expect(by("after", "實作")).toBe(500);
    expect(by("after", "審查")).toBeNull();
    expect(by("before", "審查")).toBeNull();
    expect(r.compare.before.stations.map((x) => x.station)).toEqual(["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"]);
  });

  it("停派時間：任何原因都算，與 5 小時上限分開；派工紀錄壞了是 null", () => {
    const c = NOW - 4 * DAY;
    const rows = [
      row(c - 3 * HOUR, { halt: "github-quota" }),
      row(c - 3 * HOUR + 5 * MIN, { halt: "github-quota" }),
      row(c - 3 * HOUR + 10 * MIN), // 上一段 10 分鐘
      row(c - 3 * HOUR + 20 * MIN, { halt: "usage-limit" }),
      row(c - 3 * HOUR + 30 * MIN, { halt: "usage-limit" }),
      row(c - 3 * HOUR + 40 * MIN), // 這一段 20 分鐘
      row(c + 5 * MIN),
    ];
    const input = { rounds: [round(c - 3 * HOUR, { tokens: 1 })], rows: ok(rows), changes: changesOk(chg(c)) };
    // 兩邊同長：資料最早是 c - 3h，所以兩邊各縮成 3 小時。
    const r = run(input);
    if (r.compare.state !== "ok") throw new Error("not ok");
    expect(r.compare.before.halt_ms).toBe(30 * MIN);
    expect(r.compare.after.halt_ms).toBe(0);
    const bad = run({ ...input, rows: { state: "failed" } });
    if (bad.compare.state !== "ok") throw new Error("not ok");
    expect(bad.compare.before.halt_ms).toBeNull();
    expect(bad.compare.after.halt_ms).toBeNull();
    const none = run({ ...input, rows: { state: "none" } });
    if (none.compare.state !== "ok") throw new Error("not ok");
    expect(none.compare.before.halt_ms).toBeNull();
  });

  it("label 與 full 帶出改動內容", () => {
    const c = NOW - 4 * DAY;
    const r = run({ rounds: [round(c - 2 * DAY, { tokens: 1 })], rows: ok([row(c - 5 * DAY)]), changes: changesOk(chg(c)) });
    if (r.compare.state !== "ok") throw new Error("not ok");
    expect(r.compare.label).toContain("parallel 4 → 6");
    expect(r.compare.full).toContain("parallel");
  });
});

describe("純函式", () => {
  it("同樣的輸入同樣的輸出，不改輸入", () => {
    const rounds = [round(NOW - HOUR, { tokens: 1 })];
    const rows = ok([row(NOW - 2 * MIN), row(NOW - MIN)]);
    const snap = JSON.stringify([rounds, rows]);
    const a = run({ rounds, rows });
    const b = run({ rounds, rows });
    expect(a).toEqual(b);
    expect(JSON.stringify([rounds, rows])).toBe(snap);
  });

  it("沒排序的派工紀錄也算對", () => {
    const a = row(NOW - 3 * MIN, { running: 1 });
    const b = row(NOW - 2 * MIN, { running: 2 });
    const r = run({ rows: ok([b, a]) });
    expect(r.workers.points.map((p) => p?.running)).toEqual([1, 2]);
  });
});

describe("很大的資料", () => {
  it("輪與派工紀錄各 20 萬筆、範圍選全部，不丟 RangeError，最小最大值正確", () => {
    const N = 200_000;
    const rounds: WhereRound[] = [];
    const rows: DispatchRow[] = [];
    for (let i = 0; i < N; i++) {
      rounds.push(round(NOW - (N - i) * MIN, { tokens: 1, cost: 1 }));
      rows.push(row(NOW - (N - i) * MIN, { used: i, limit: 5000 }));
    }
    const r = run({ rounds, rows: ok(rows), changes: changesOk(chg(NOW - 100 * DAY)) }, { range: "all", compare: null });
    expect(r.quota.max_used).toBe(N - 1);
    expect(r.sources.traces.since).toBe(new Date(NOW - N * MIN).toISOString());
    expect(r.usage.state).toBe("ok");
    expect(r.compare.state).not.toBe("failed");
  });
});
