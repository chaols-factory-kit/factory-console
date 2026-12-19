import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFsCache } from "./fs-cache.ts";
import { readUsageRounds, usageOf } from "./usage-rounds.ts";

let dir: string;
let seq = 0;
const origTz = process.env.TZ;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "usage-rounds-"));
  seq = 0;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (origTz === undefined) delete process.env.TZ;
  else process.env.TZ = origTz;
});

interface SpanOpts {
  at: number;
  cost?: number | null;
  tokens?: number | null;
  task?: number;
  parent?: string;
}

function span(o: SpanOpts) {
  seq += 1;
  const attributes: unknown[] = [];
  if (o.cost !== undefined && o.cost !== null) attributes.push({ key: "llm.cost.total", value: { doubleValue: o.cost } });
  if (o.tokens !== undefined && o.tokens !== null)
    attributes.push({ key: "llm.token_count.total", value: { intValue: String(o.tokens) } });
  if (o.task !== undefined) attributes.push({ key: "fac.task", value: { intValue: String(o.task) } });
  return {
    spanId: `s${seq}`,
    ...(o.parent ? { parentSpanId: o.parent } : {}),
    startTimeUnixNano: String(BigInt(o.at) * 1_000_000n),
    attributes,
  };
}

function writeTrace(name: string, spans: unknown[], d = dir): void {
  writeFileSync(join(d, name), JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }));
}

const L = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

describe("usageOf", () => {
  it("今天以本機日 00:00 為界，前後各一輪分在兩邊", () => {
    process.env.TZ = "Asia/Taipei";
    const now = L(2026, 12, 4, 12);
    const rounds = [
      { at: L(2026, 12, 3, 23, 59), cost: 1, tokens: 10 },
      { at: L(2026, 12, 4, 0, 0), cost: 2, tokens: 20 },
    ];
    const u = usageOf(rounds, now);
    expect(u.today).toEqual({ cost: 2, tokens: 20 });
    expect(u.avg7).toEqual({ cost: 1 / 7, tokens: 10 / 7 });
  });

  it("夏令時間：前 7 天的起點是本機日 00:00，不是減 86400 秒", () => {
    process.env.TZ = "America/New_York";
    // 2026-03-08 美東夏令開始。今天 03-15，前 7 天是 03-08 至 03-14。
    const now = L(2026, 3, 15, 12);
    const rounds = [
      { at: L(2026, 3, 7, 23, 30), cost: 100, tokens: 1000 }, // 前 8 天，不算
      { at: L(2026, 3, 8, 0, 30), cost: 7, tokens: 70 },
    ];
    const u = usageOf(rounds, now);
    expect(u.today).toEqual({ cost: 0, tokens: 0 });
    expect(u.avg7).toEqual({ cost: 1, tokens: 10 });
  });

  it("夏令時間那一天本身：00:30 算今天，前一天 23:30 不算", () => {
    process.env.TZ = "America/New_York";
    const now = L(2026, 3, 8, 12);
    const u = usageOf(
      [
        { at: L(2026, 3, 7, 23, 30), cost: 5, tokens: 50 },
        { at: L(2026, 3, 8, 0, 30), cost: 3, tokens: 30 },
      ],
      now,
    );
    expect(u.today).toEqual({ cost: 3, tokens: 30 });
  });

  it("前 7 天都沒有輪：avg7 是 null；今天沒有輪回 0", () => {
    process.env.TZ = "Asia/Taipei";
    const now = L(2026, 12, 4, 12);
    expect(usageOf([], now)).toEqual({ today: { cost: 0, tokens: 0 }, avg7: null });
    const u = usageOf([{ at: L(2026, 12, 4, 1), cost: 2, tokens: 5 }], now);
    expect(u.avg7).toBeNull();
    expect(u.today).toEqual({ cost: 2, tokens: 5 });
  });

  it("有輪時平均是 7 日合計除以 7，沒有紀錄的日子算 0", () => {
    process.env.TZ = "Asia/Taipei";
    const now = L(2026, 12, 4, 12);
    const u = usageOf(
      [
        { at: L(2026, 12, 3, 12), cost: 3.5, tokens: 700 },
        { at: L(2026, 12, 3, 13), cost: 3.5, tokens: 700 },
        { at: L(2026, 11, 27, 12), cost: 7, tokens: 0 },
      ],
      now,
    );
    expect(u.avg7).toEqual({ cost: 2, tokens: 200 });
  });
});

describe("readUsageRounds", () => {
  it("缺 cost 或缺 token 的輪整輪跳過", () => {
    writeTrace("a.json", [
      span({ at: 1000, cost: 1, tokens: 10 }),
      span({ at: 2000, cost: 2, tokens: null }),
      span({ at: 3000, cost: null, tokens: 30 }),
    ]);
    const r = readUsageRounds(dir, createFsCache());
    expect(r).toEqual({ ok: true, rounds: [{ at: 1000, cost: 1, tokens: 10 }] });
  });

  it("沒有 fac.task 的根 span 也算；有 parentSpanId 的子 span 不算", () => {
    writeTrace("a.json", [
      span({ at: 1000, cost: 1, tokens: 10 }),
      span({ at: 2000, cost: 2, tokens: 20, task: 5 }),
      span({ at: 3000, cost: 4, tokens: 40, parent: "s1" }),
    ]);
    const r = readUsageRounds(dir, createFsCache());
    expect(r.rounds.map((x) => x.at).sort()).toEqual([1000, 2000]);
  });

  it("沒有合法開始時間的根 span 略過", () => {
    writeTrace("a.json", [
      { spanId: "x", attributes: [{ key: "llm.cost.total", value: { doubleValue: 1 } }, { key: "llm.token_count.total", value: { intValue: "1" } }] },
    ]);
    expect(readUsageRounds(dir, createFsCache())).toEqual({ ok: true, rounds: [] });
  });

  it("壞檔略過，其他檔照算", () => {
    writeFileSync(join(dir, "bad.json"), "{nope");
    writeFileSync(join(dir, "weird.json"), JSON.stringify({ foo: 1 }));
    writeTrace("good.json", [span({ at: 1000, cost: 1, tokens: 10 })]);
    expect(readUsageRounds(dir, createFsCache())).toEqual({ ok: true, rounds: [{ at: 1000, cost: 1, tokens: 10 }] });
  });

  it("目錄讀不到回 ok: false；空目錄回 ok: true、沒有輪", () => {
    expect(readUsageRounds(join(dir, "nope"), createFsCache())).toEqual({ ok: false, rounds: [] });
    const empty = join(dir, "empty");
    mkdirSync(empty);
    expect(readUsageRounds(empty, createFsCache())).toEqual({ ok: true, rounds: [] });
  });

  it("目錄沒變時第二次呼叫不再 readFileSync 任何動作紀錄檔", () => {
    writeTrace("a.json", [span({ at: 1000, cost: 1, tokens: 10 })]);
    writeTrace("b.json", [span({ at: 2000, cost: 2, tokens: 20 })]);
    const reads: string[] = [];
    const cache = createFsCache({
      fs: {
        readFileSync: ((p: string, ...rest: unknown[]) => {
          reads.push(String(p));
          return (readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readFileSync,
      },
    });
    const first = readUsageRounds(dir, cache);
    expect(first.rounds).toHaveLength(2);
    expect(reads.length).toBe(2);
    reads.length = 0;
    const second = readUsageRounds(dir, cache);
    expect(second).toEqual(first);
    expect(reads.length).toBe(0);
  });

  it("目錄變了才重讀，而且沒變的檔仍不重讀", () => {
    writeTrace("a.json", [span({ at: 1000, cost: 1, tokens: 10 })]);
    const reads: string[] = [];
    const cache = createFsCache({
      fs: {
        readFileSync: ((p: string, ...rest: unknown[]) => {
          reads.push(String(p));
          return (readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readFileSync,
      },
    });
    readUsageRounds(dir, cache);
    writeTrace("b.json", [span({ at: 2000, cost: 2, tokens: 20 })]);
    reads.length = 0;
    const r = readUsageRounds(dir, cache);
    expect(r.rounds).toHaveLength(2);
    expect(reads.map((p) => p.endsWith("b.json"))).toEqual([true]);
  });

  // 讀檔快取的上限比總量小：快取會洗掉檔，所以重讀數要靠按檔記住，不靠讀檔快取。
  function countingSmallCache(files: number) {
    const reads: string[] = [];
    const cache = createFsCache({
      limitBytes: 3 * 300, // 約三個檔的量，總量遠超過
      fs: {
        readFileSync: ((p: string, ...rest: unknown[]) => {
          reads.push(String(p));
          return (readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readFileSync,
      },
    });
    for (let i = 0; i < files; i++) {
      writeTrace(`f${String(i).padStart(4, "0")}.json`, [span({ at: 1000 + i, cost: 1, tokens: 10 })]);
    }
    return { reads, cache };
  }

  for (const n of [20, 40]) {
    it(`總量超過讀檔快取上限（${n} 個檔）：新增一個檔只多讀 1 個，沒變讀 0 個`, () => {
      const { reads, cache } = countingSmallCache(n);
      readUsageRounds(dir, cache);
      expect(reads.length).toBe(n);
      reads.length = 0;
      readUsageRounds(dir, cache);
      expect(reads.length).toBe(0);
      writeTrace("zzzz.json", [span({ at: 9000, cost: 2, tokens: 20 })]);
      const r = readUsageRounds(dir, cache);
      expect(r.rounds).toHaveLength(n + 1);
      expect(reads.length).toBe(1);
      console.log(`量到：usage ${n} 個檔，新增一個後重讀 ${reads.length} 個`);
    });
  }

  it("改一個、刪一個之後，結果與全新建立的相同；同 spanId 取檔名較前的", () => {
    const { cache } = countingSmallCache(10);
    writeTrace("a-dup.json", [{ ...span({ at: 500, cost: 7, tokens: 70 }), spanId: "dup" }]);
    writeTrace("z-dup.json", [{ ...span({ at: 600, cost: 8, tokens: 80 }), spanId: "dup" }]);
    readUsageRounds(dir, cache);
    writeTrace("f0003.json", [span({ at: 4242, cost: 5, tokens: 50 })]);
    rmSync(join(dir, "f0005.json"));
    const incremental = readUsageRounds(dir, cache);
    const fresh = readUsageRounds(dir, createFsCache());
    expect(incremental).toEqual(fresh);
    expect(incremental.rounds.some((x) => x.cost === 8)).toBe(false);
  });
});
