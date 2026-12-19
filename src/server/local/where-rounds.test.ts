import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFsCache } from "./fs-cache.ts";
import { readWhereRounds, readWhereRoundsSigned } from "./where-rounds.ts";

let dir: string;
let seq = 0;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "where-rounds-"));
  seq = 0;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface SpanOpts {
  at?: number | null;
  id?: string;
  cost?: number;
  tokens?: number;
  task?: number;
  skill?: string;
  turns?: number;
  prompt?: number;
  cacheRead?: number;
  parent?: string;
  end?: number; // 結束時間，毫秒
}

function span(o: SpanOpts) {
  seq += 1;
  const attributes: unknown[] = [];
  const int = (key: string, v: number | undefined) => {
    if (v !== undefined) attributes.push({ key, value: { intValue: String(v) } });
  };
  if (o.cost !== undefined) attributes.push({ key: "llm.cost.total", value: { doubleValue: o.cost } });
  int("llm.token_count.total", o.tokens);
  int("fac.task", o.task);
  int("fac.num_turns", o.turns);
  int("llm.token_count.prompt", o.prompt);
  int("llm.token_count.prompt_details.cache_read", o.cacheRead);
  if (o.skill !== undefined) attributes.push({ key: "fac.skill", value: { stringValue: o.skill } });
  const at = o.at === undefined ? 1000 : o.at;
  return {
    spanId: o.id ?? `s${seq}`,
    ...(o.parent ? { parentSpanId: o.parent } : {}),
    ...(at === null ? {} : { startTimeUnixNano: String(BigInt(at) * 1_000_000n) }),
    ...(o.end === undefined ? {} : { endTimeUnixNano: String(BigInt(o.end) * 1_000_000n) }),
    attributes,
  };
}

function writeTrace(name: string, spans: unknown[], d = dir): void {
  writeFileSync(join(d, name), JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }));
}

function countingCache() {
  const reads: string[] = [];
  const cache = createFsCache({
    fs: {
      readFileSync: ((p: string, ...rest: unknown[]) => {
        reads.push(String(p));
        return (readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
      }) as typeof readFileSync,
    },
  });
  return { cache, reads };
}

describe("readWhereRounds：ms", () => {
  it("結束減開始；缺結束時間是 null；結束早於開始是 null", () => {
    writeTrace("a.json", [
      span({ id: "ok", at: 1000, end: 4500 }),
      span({ id: "noend", at: 2000 }),
      span({ id: "rev", at: 3000, end: 2000 }),
      span({ id: "zero", at: 5000, end: 5000 }),
    ]);
    const r = readWhereRounds([dir], createFsCache());
    const by = new Map(r.rounds.map((x) => [x.id, x.ms]));
    expect(by.get("ok")).toBe(3500);
    expect(by.get("noend")).toBeNull();
    expect(by.get("rev")).toBeNull();
    expect(by.get("zero")).toBe(0);
  });
});

describe("readWhereRounds", () => {
  it("缺 token、金額、站別、任務編號的輪都收，缺的欄位是 null", () => {
    writeTrace("a.json", [
      span({ at: 1000, cost: 1, tokens: 10, task: 1, skill: "fac-implement" }),
      span({ at: 2000, cost: 1, task: 1, skill: "fac-implement" }),
      span({ at: 3000, tokens: 5, task: 1, skill: "fac-implement" }),
      span({ at: 4000, cost: 1, tokens: 5, task: 1 }),
      span({ at: 5000, cost: 1, tokens: 5, skill: "fac-implement" }),
    ]);
    const r = readWhereRounds([dir], createFsCache());
    expect(r.ok).toBe(true);
    expect(r.rounds.map((x) => x.at)).toEqual([1000, 2000, 3000, 4000, 5000]);
    expect(r.rounds[0]).toMatchObject({ tokens: 10, cost: 1, task: 1, station: "實作" });
    expect(r.rounds[1].tokens).toBeNull();
    expect(r.rounds[2].cost).toBeNull();
    expect(r.rounds[3].station).toBeNull();
    expect(r.rounds[4].task).toBeNull();
  });

  it("讀出來回次數、輸入 token 與重讀量", () => {
    writeTrace("a.json", [span({ at: 1000, turns: 7, prompt: 100, cacheRead: 40 })]);
    const [round] = readWhereRounds([dir], createFsCache()).rounds;
    expect(round).toMatchObject({ turns: 7, prompt: 100, cache_read: 40 });
  });

  it("fac-monitor 的輪被收，站別是 null，skill 留著", () => {
    writeTrace("a.json", [span({ at: 1000, skill: "fac-monitor", tokens: 3 })]);
    const [round] = readWhereRounds([dir], createFsCache()).rounds;
    expect(round.skill).toBe("fac-monitor");
    expect(round.task).toBeNull();
  });

  it("沒有開始時間的輪略過；有 parentSpanId 的子 span 不算", () => {
    writeTrace("a.json", [
      span({ at: null, tokens: 1 }),
      span({ at: 1000, tokens: 2, id: "root" }),
      span({ at: 2000, tokens: 3, parent: "root" }),
    ]);
    expect(readWhereRounds([dir], createFsCache()).rounds.map((x) => x.at)).toEqual([1000]);
  });

  it("同一個 spanId 只算一次，跨檔與跨目錄都是", () => {
    const other = join(dir, "other");
    mkdirSync(other);
    writeTrace("a.json", [span({ at: 1000, id: "dup" })]);
    writeTrace("b.json", [span({ at: 2000, id: "dup" })]);
    writeTrace("c.json", [span({ at: 3000, id: "dup" })], other);
    const r = readWhereRounds([dir, other], createFsCache());
    expect(r.rounds.map((x) => x.at)).toEqual([1000]);
  });

  it("沒有 spanId 的輪用「檔名:序號」當 id", () => {
    writeTrace("a.json", [
      { startTimeUnixNano: String(1000n * 1_000_000n), attributes: [] },
      { startTimeUnixNano: String(2000n * 1_000_000n), attributes: [] },
    ]);
    expect(readWhereRounds([dir], createFsCache()).rounds.map((x) => x.id)).toEqual(["a.json:0", "a.json:1"]);
  });

  it("成敗用任務頁同一個判法", () => {
    const attrs = (result: string, exit?: number) => [
      { key: "fac.result", value: { stringValue: result } },
      ...(exit === undefined ? [] : [{ key: "fac.exit_code", value: { intValue: String(exit) } }]),
    ];
    const t = (n: number) => String(BigInt(n) * 1_000_000n);
    writeTrace("a.json", [
      { spanId: "a", startTimeUnixNano: t(1), attributes: attrs("success", 0) },
      { spanId: "b", startTimeUnixNano: t(2), attributes: attrs("success", 1) },
      { spanId: "c", startTimeUnixNano: t(3), attributes: attrs("error") },
      { spanId: "d", startTimeUnixNano: t(4), attributes: [] },
    ]);
    expect(readWhereRounds([dir], createFsCache()).rounds.map((x) => x.result)).toEqual([
      "success",
      "failure",
      "failure",
      "other",
    ]);
  });

  it("壞檔略過，其他檔照算", () => {
    writeFileSync(join(dir, "bad.json"), "{nope");
    writeFileSync(join(dir, "weird.json"), JSON.stringify({ foo: 1 }));
    writeTrace("good.json", [span({ at: 1000 })]);
    expect(readWhereRounds([dir], createFsCache()).rounds).toHaveLength(1);
  });

  it("目錄讀不到回 ok: false 且不快取，下一次重讀", () => {
    const cache = createFsCache();
    const later = join(dir, "later");
    expect(readWhereRounds([later], cache)).toEqual({ ok: false, rounds: [] });
    mkdirSync(later);
    writeTrace("a.json", [span({ at: 1000 })], later);
    const r = readWhereRounds([later], cache);
    expect(r.ok).toBe(true);
    expect(r.rounds).toHaveLength(1);
  });

  it("兩個目錄其中一個讀不到就是 ok: false", () => {
    writeTrace("a.json", [span({ at: 1000 })]);
    expect(readWhereRounds([dir, join(dir, "nope")], createFsCache())).toEqual({ ok: false, rounds: [] });
  });

  it("空目錄回 ok: true、沒有輪", () => {
    const empty = join(dir, "empty");
    mkdirSync(empty);
    expect(readWhereRounds([empty], createFsCache())).toEqual({ ok: true, rounds: [] });
  });

  it("簽名沒變時第二次呼叫不再讀檔，回同一份清單", () => {
    writeTrace("a.json", [span({ at: 1000 })]);
    writeTrace("b.json", [span({ at: 2000 })]);
    const { cache, reads } = countingCache();
    const first = readWhereRounds([dir], cache);
    expect(first.rounds).toHaveLength(2);
    expect(reads.length).toBe(2);
    reads.length = 0;
    const second = readWhereRounds([dir], cache);
    expect(second.rounds).toBe(first.rounds);
    expect(reads.length).toBe(0);
  });

  it("簽名變了才重整，而且沒變的檔仍不重讀", () => {
    writeTrace("a.json", [span({ at: 1000 })]);
    const { cache, reads } = countingCache();
    readWhereRounds([dir], cache);
    writeTrace("b.json", [span({ at: 2000 })]);
    reads.length = 0;
    const r = readWhereRounds([dir], cache);
    expect(r.rounds).toHaveLength(2);
    expect(reads.map((p) => p.endsWith("b.json"))).toEqual([true]);
  });

  // 讀檔快取的上限比總量小：快取會洗掉檔，所以重讀數要靠按檔記住，不靠讀檔快取。
  function smallCache() {
    const reads: string[] = [];
    const cache = createFsCache({
      limitBytes: 3 * 300,
      fs: {
        readFileSync: ((p: string, ...rest: unknown[]) => {
          reads.push(String(p));
          return (readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readFileSync,
      },
    });
    return { reads, cache };
  }

  for (const n of [20, 40]) {
    it(`總量超過讀檔快取上限（兩個目錄共 ${n} 個檔）：新增一個檔只多讀 1 個，沒變讀 0 個`, () => {
      const other = join(dir, "other");
      mkdirSync(other);
      for (let i = 0; i < n; i++) {
        writeTrace(`f${String(i).padStart(4, "0")}.json`, [span({ at: 1000 + i })], i % 2 === 0 ? dir : other);
      }
      const { reads, cache } = smallCache();
      readWhereRounds([dir, other], cache);
      expect(reads.length).toBe(n);
      reads.length = 0;
      readWhereRounds([dir, other], cache);
      expect(reads.length).toBe(0);
      writeTrace("zzzz.json", [span({ at: 9000 })], other);
      const r = readWhereRounds([dir, other], cache);
      expect(r.rounds).toHaveLength(n + 1);
      expect(reads.length).toBe(1);
      console.log(`量到：where ${n} 個檔，新增一個後重讀 ${reads.length} 個`);
    });
  }

  it("改一個、刪一個之後，結果與全新建立的相同，signature 也相同；沒有 spanId 的 id 用檔名:序號", () => {
    const other = join(dir, "other");
    mkdirSync(other);
    for (let i = 0; i < 10; i++) writeTrace(`f${i}.json`, [span({ at: 1000 + i })], i % 2 === 0 ? dir : other);
    writeTrace("nid.json", [{ startTimeUnixNano: String(77n * 1_000_000n), attributes: [] }]);
    writeTrace("dup1.json", [span({ at: 5, id: "dup" })]);
    writeTrace("dup2.json", [span({ at: 6, id: "dup" })], other);
    const { cache } = smallCache();
    readWhereRounds([dir, other], cache);
    writeTrace("f2.json", [span({ at: 4242, cost: 5, tokens: 50 })]);
    rmSync(join(other, "f3.json"));
    const incremental = readWhereRoundsSigned([dir, other], cache);
    const fresh = readWhereRoundsSigned([dir, other], createFsCache());
    expect(incremental).toEqual(fresh);
    expect(incremental.rounds.map((x) => x.id)).toContain("nid.json:0");
    expect(incremental.rounds.filter((x) => x.id === "dup")).toHaveLength(1);
  });
});
