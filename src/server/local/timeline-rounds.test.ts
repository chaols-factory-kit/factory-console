import {
  appendFileSync,
  closeSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDispatchReader, createRowReader, MAX_BYTES, readDispatchRows, type DispatchOps } from "./timeline-rounds.ts";

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "timeline-rounds-"));
  file = join(dir, "rounds.jsonl");
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function line(o: Record<string, unknown>): string {
  return `${JSON.stringify(o)}\n`;
}

const AT1 = "2026-12-04T11:56:00Z";
const AT2 = "2026-12-04T11:57:00Z";
const AT3 = "2026-12-04T11:58:00Z";

// 數底層被叫了幾次、讀了幾個位元組。
function counting() {
  const stats = { opens: 0, bytes: 0, reads: [] as { pos: number; len: number }[] };
  const ops: DispatchOps = {
    lstatSync: (p) => lstatSync(p),
    openSync: (p) => {
      stats.opens += 1;
      return openSync(p, "r");
    },
    readSync: (fd, buf, off, len, pos) => {
      const n = readSync(fd, buf, off, len, pos);
      stats.bytes += n;
      stats.reads.push({ pos, len: n });
      return n;
    },
    closeSync: (fd) => closeSync(fd),
  };
  return { ops, stats };
}

describe("readDispatchRows：欄位", () => {
  it("running 數字與陣列兩種都收", () => {
    writeFileSync(
      file,
      line({ at: AT1, running: 3 }) + line({ at: AT2, running: [101, 102] }) + line({ at: AT3, running: "x" }),
    );
    const r = readDispatchRows(file);
    expect(r.state).toBe("ok");
    if (r.state !== "ok") return;
    expect(r.rows.map((x) => x.running)).toEqual([3, 2, null]);
  });

  it("缺欄位只缺那一格，那一行其他欄位照用", () => {
    writeFileSync(
      file,
      line({
        at: AT1,
        running: [1],
        halt: "usage-limit",
        github: { graphql: { remaining: 4000, limit: 5000 } },
        machine: { cpu: { busy: 0.25 }, memory: { used: 2, total: 8 } },
      }) +
        line({ at: AT2, running: [], github: { graphql: { limit: 5000 } }, machine: { cpu: null, memory: { used: 1, total: 4 } } }) +
        line({ at: AT3 }),
    );
    const r = readDispatchRows(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows[0]).toEqual({ at: Date.parse(AT1), running: 1, halt: "usage-limit", used: 1000, limit: 5000, cpu: 25, mem: 25 });
    expect(r.rows[1]).toEqual({ at: Date.parse(AT2), running: 0, halt: null, used: null, limit: 5000, cpu: null, mem: 25 });
    expect(r.rows[2]).toEqual({ at: Date.parse(AT3), running: null, halt: null, used: null, limit: null, cpu: null, mem: null });
  });

  it("halt 空字串與 null 都是沒停，不認得的原值留著", () => {
    writeFileSync(
      file,
      line({ at: AT1, halt: "" }) + line({ at: AT2, halt: null }) + line({ at: AT3, halt: "brand-new" }),
    );
    const r = readDispatchRows(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.halt)).toEqual([null, null, "brand-new"]);
  });

  it("at 缺或不合法整行略過；壞行略過", () => {
    writeFileSync(
      file,
      line({ running: 1 }) +
        line({ at: "not a time", running: 1 }) +
        "{壞掉\n" +
        line({ at: AT1, running: 2 }) +
        "[1,2]\n",
    );
    const r = readDispatchRows(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.running).toBe(2);
  });

  it("空檔是 ok 而且沒有行", () => {
    writeFileSync(file, "");
    expect(readDispatchRows(file)).toEqual({ state: "ok", rows: [] });
  });
});

describe("createRowReader：換一行轉一列的函式", () => {
  const rowOf = (o: Record<string, unknown>) => (typeof o.who === "string" ? { who: o.who } : null);

  it("讀得到自己的欄位；回 null 的行略過；增量讀照樣用同一個函式", () => {
    const read = createRowReader(counting().ops, rowOf);
    writeFileSync(file, line({ who: "a", at: AT1 }) + line({ at: AT2 }));
    expect(read(file)).toEqual({ state: "ok", rows: [{ who: "a" }] });
    appendFileSync(file, line({ who: "b" }));
    expect(read(file)).toEqual({ state: "ok", rows: [{ who: "a" }, { who: "b" }] });
  });
});

describe("readDispatchRows：none 與 failed", () => {
  it("檔案不存在是 none", () => {
    expect(readDispatchRows(join(dir, "nope.jsonl"))).toEqual({ state: "none" });
  });

  it("不是檔案是 failed", () => {
    expect(readDispatchRows(dir)).toEqual({ state: "failed" });
  });

  it("符號連結不跟，是 failed", () => {
    writeFileSync(file, line({ at: AT1 }));
    const link = join(dir, "link.jsonl");
    symlinkSync(file, link);
    expect(readDispatchRows(link)).toEqual({ state: "failed" });
  });

  it("整份都不是 JSON 是 failed，而且不快取", () => {
    const { ops, stats } = counting();
    const read = createDispatchReader(ops);
    writeFileSync(file, "垃圾\n更多垃圾\n");
    expect(read(file)).toEqual({ state: "failed" });
    const opens = stats.opens;
    expect(read(file)).toEqual({ state: "failed" });
    expect(stats.opens).toBeGreaterThan(opens);
  });

  it("none 與 failed 不是同一個結果", () => {
    expect(readDispatchRows(join(dir, "nope.jsonl"))).not.toEqual(readDispatchRows(dir));
  });

  it("超過上限是 failed", () => {
    const ops: DispatchOps = {
      lstatSync: () => ({ size: MAX_BYTES + 1, mtimeMs: 1, isFile: () => true, isSymbolicLink: () => false }),
      openSync: () => {
        throw new Error("不該開檔");
      },
      readSync: () => 0,
      closeSync: () => {},
    };
    expect(createDispatchReader(ops)(file)).toEqual({ state: "failed" });
  });
});

describe("readDispatchRows：增量讀", () => {
  it("沒變不開檔", () => {
    const { ops, stats } = counting();
    const read = createDispatchReader(ops);
    writeFileSync(file, line({ at: AT1, running: 1 }) + line({ at: AT2, running: 2 }));
    read(file);
    const opens = stats.opens;
    const bytes = stats.bytes;
    const r = read(file);
    expect(stats.opens).toBe(opens);
    expect(stats.bytes).toBe(bytes);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows).toHaveLength(2);
  });

  it("變大只讀新增的那一段", () => {
    const { ops, stats } = counting();
    const read = createDispatchReader(ops);
    const first = line({ at: AT1, running: 1 }) + line({ at: AT2, running: 2 });
    writeFileSync(file, first);
    read(file);
    const added = line({ at: AT3, running: 3 });
    appendFileSync(file, added);
    stats.reads.length = 0;
    const r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.running)).toEqual([1, 2, 3]);
    // 沒有從頭讀整份：除了確認開頭的第一行，每一次讀都從上次的結尾以後開始。
    const headLen = first.indexOf("\n") + 1;
    for (const x of stats.reads) {
      if (x.pos === 0) expect(x.len).toBe(headLen);
      else expect(x.pos).toBeGreaterThanOrEqual(first.length);
    }
    expect(stats.bytes).toBeLessThanOrEqual(first.length + headLen + added.length);
    expect(stats.reads.some((x) => x.pos === first.length && x.len === added.length)).toBe(true);
  });

  it("半行留到下次", () => {
    const read = createDispatchReader(counting().ops);
    writeFileSync(file, line({ at: AT1, running: 1 }));
    read(file);
    const second = line({ at: AT2, running: 2 });
    appendFileSync(file, second.slice(0, 10));
    let r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows).toHaveLength(1);
    appendFileSync(file, second.slice(10));
    r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.running)).toEqual([1, 2]);
  });

  it("變小整份重讀", () => {
    const read = createDispatchReader(counting().ops);
    writeFileSync(file, line({ at: AT1, running: 1 }) + line({ at: AT2, running: 2 }) + line({ at: AT3, running: 3 }));
    read(file);
    writeFileSync(file, line({ at: AT3, running: 9 }));
    const r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.running)).toEqual([9]);
  });

  it("第一行變了（丟掉過期的行、檔案又變長）整份重讀", () => {
    const read = createDispatchReader(counting().ops);
    writeFileSync(file, line({ at: AT1, running: 1 }) + line({ at: AT2, running: 2 }));
    read(file);
    // 丟掉第一行，接上更多：大小比上次大，但開頭已經不是上次的第一行。
    writeFileSync(file, line({ at: AT2, running: 2 }) + line({ at: AT3, running: 3 }) + line({ at: AT3, running: 4 }));
    const r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.running)).toEqual([2, 3, 4]);
  });

  it("截斷成空檔再讀是空的", () => {
    const read = createDispatchReader(counting().ops);
    writeFileSync(file, line({ at: AT1, running: 1 }));
    read(file);
    truncateSync(file, 0);
    expect(read(file)).toEqual({ state: "ok", rows: [] });
  });

  it("讀完又消失是 none，再出現照常讀", () => {
    const read = createDispatchReader(counting().ops);
    writeFileSync(file, line({ at: AT1, running: 1 }));
    read(file);
    rmSync(file);
    expect(read(file)).toEqual({ state: "none" });
    writeFileSync(file, line({ at: AT2, running: 5 }));
    const r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows.map((x) => x.running)).toEqual([5]);
  });
});
