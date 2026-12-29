import { appendFileSync, closeSync, lstatSync, mkdtempSync, openSync, readSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMachineLogReader, readMachineLog } from "./machine-log.ts";
import { MAX_BYTES, type DispatchOps } from "./timeline-rounds.ts";

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "machine-log-"));
  file = join(dir, "machines.jsonl");
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const line = (o: Record<string, unknown>): string => `${JSON.stringify(o)}\n`;
const AT1 = "2026-12-29T11:56:00Z";
const AT2 = "2026-12-29T11:57:00Z";

function counting() {
  const stats = { bytes: 0, reads: [] as { pos: number; len: number }[] };
  const ops: DispatchOps = {
    lstatSync: (p) => lstatSync(p),
    openSync: (p) => openSync(p, "r"),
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

const rowsOf = (): unknown[] => {
  const r = readMachineLog(file);
  if (r.state !== "ok") throw new Error("not ok");
  return r.rows;
};

describe("readMachineLog：欄位", () => {
  it("時間、名稱、連不連得上、CPU、記憶體百分比", () => {
    writeFileSync(file, line({ at: AT1, name: "zz-a", reachable: true, cpu_percent: 37.5, memory_used: 2, memory_total: 8 }));
    expect(rowsOf()).toEqual([{ at: Date.parse(AT1), name: "zz-a", reachable: true, cpu: 37.5, mem: 25 }]);
  });

  it("reachable 缺或不是布林是 null；沒有數字是 null；超過範圍夾在 0 到 100", () => {
    writeFileSync(
      file,
      line({ at: AT1, name: "zz-a", cpu_percent: null, memory_used: 1, memory_total: 0 }) +
        line({ at: AT2, name: "zz-a", reachable: "yes", cpu_percent: 250, memory_used: -4, memory_total: 8 }),
    );
    expect(rowsOf()).toEqual([
      { at: Date.parse(AT1), name: "zz-a", reachable: null, cpu: null, mem: null },
      { at: Date.parse(AT2), name: "zz-a", reachable: null, cpu: 100, mem: 0 },
    ]);
  });

  it("reachable 是 false 的那一行，cpu 與 mem 當沒有", () => {
    writeFileSync(file, line({ at: AT1, name: "zz-a", reachable: false, cpu_percent: 50, memory_used: 4, memory_total: 8 }));
    expect(rowsOf()).toEqual([{ at: Date.parse(AT1), name: "zz-a", reachable: false, cpu: null, mem: null }]);
  });

  it("壞行、缺 at、缺 name 的行略過", () => {
    writeFileSync(
      file,
      line({ name: "zz-a" }) +
        line({ at: "not a time", name: "zz-a" }) +
        line({ at: AT1 }) +
        line({ at: AT1, name: "" }) +
        line({ at: AT1, name: 3 }) +
        "{壞掉\n" +
        line({ at: AT2, name: "zz-a", reachable: true }),
    );
    expect(rowsOf()).toEqual([{ at: Date.parse(AT2), name: "zz-a", reachable: true, cpu: null, mem: null }]);
  });
});

describe("readMachineLog：ok、none、failed", () => {
  it("三種分得出來", () => {
    expect(readMachineLog(file)).toEqual({ state: "none" });
    writeFileSync(file, line({ at: AT1, name: "zz-a" }));
    expect(readMachineLog(file).state).toBe("ok");
    expect(readMachineLog(dir)).toEqual({ state: "failed" });
  });

  it("符號連結不跟；整份不是 JSON 行是 failed", () => {
    writeFileSync(file, line({ at: AT1, name: "zz-a" }));
    const link = join(dir, "link.jsonl");
    symlinkSync(file, link);
    expect(readMachineLog(link)).toEqual({ state: "failed" });
    const junk = join(dir, "junk.jsonl");
    writeFileSync(junk, "垃圾\n更多垃圾\n");
    expect(readMachineLog(junk)).toEqual({ state: "failed" });
  });

  it("超過 64 MB 是 failed，不開檔", () => {
    const ops: DispatchOps = {
      lstatSync: () => ({ size: MAX_BYTES + 1, mtimeMs: 1, isFile: () => true, isSymbolicLink: () => false }),
      openSync: () => {
        throw new Error("不該開檔");
      },
      readSync: () => 0,
      closeSync: () => {},
    };
    expect(createMachineLogReader(ops)(file)).toEqual({ state: "failed" });
  });
});

describe("readMachineLog：增量讀", () => {
  it("檔案沒變時第二次讀 0 個位元組；多一行時只讀開頭那一行與新的部分", () => {
    const { ops, stats } = counting();
    const read = createMachineLogReader(ops);
    const first = line({ at: AT1, name: "zz-a" }) + line({ at: AT1, name: "zz-b" });
    writeFileSync(file, first);
    read(file);
    stats.bytes = 0;
    read(file);
    expect(stats.bytes).toBe(0);

    const added = line({ at: AT2, name: "zz-a" });
    appendFileSync(file, added);
    stats.reads.length = 0;
    const r = read(file);
    if (r.state !== "ok") throw new Error("not ok");
    expect(r.rows).toHaveLength(3);
    const headLen = Buffer.byteLength(first.slice(0, first.indexOf("\n") + 1));
    expect(stats.reads).toEqual([
      { pos: 0, len: headLen },
      { pos: Buffer.byteLength(first), len: Buffer.byteLength(added) },
    ]);
  });
});
