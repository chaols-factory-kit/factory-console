import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 請求預算：列表一次最多讀的目錄數。上限寫死，超過就紅。
// 老形狀：PR 資料夾本身加 shots、run1。新形狀：PR 資料夾加每個 commit 資料夾底下的 shots、run1、run2、script。
const MAX_DIR_READS = 3;
const MAX_DIR_READS_COMMIT = 5;

const dirReads: string[] = [];
vi.mock("./fs-cache.ts", async (orig) => {
  const real = await orig<typeof import("./fs-cache.ts")>();
  return {
    ...real,
    listDirCached: (p: string) => {
      dirReads.push(p);
      return real.listDirCached(p);
    },
  };
});

const { createLocalEvidence } = await import("./evidence-files.ts");

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "evbudget-"));
  dirReads.length = 0;
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe("證據列表的請求預算", () => {
  it(`一次列表最多讀 ${MAX_DIR_READS} 個目錄，檔案再多也一樣`, () => {
    const ev = join(tmp, ".factory", "evidence", "pr-9");
    for (const sub of ["shots", "run1", "other"]) {
      mkdirSync(join(ev, sub), { recursive: true });
      for (let i = 0; i < 20; i++) writeFileSync(join(ev, sub, `f${i}.png`), "x");
    }
    const files = createLocalEvidence({ localPath: tmp }).list(9);
    expect(files.length).toBe(40);
    expect(dirReads.length).toBeGreaterThan(0);
    expect(dirReads.length).toBeLessThanOrEqual(MAX_DIR_READS);
  });

  it(`新形狀：一個 commit 資料夾最多讀 ${MAX_DIR_READS_COMMIT} 個目錄，檔案再多也一樣`, () => {
    const ev = join(tmp, ".factory", "evidence", "pr-9", "abc1234");
    for (const sub of ["shots", "run1", "run2", "script", "other"]) {
      mkdirSync(join(ev, sub), { recursive: true });
      for (let i = 0; i < 20; i++) writeFileSync(join(ev, sub, `f${i}.png`), "x");
    }
    const files = createLocalEvidence({ localPath: tmp }).list(9);
    expect(files.length).toBe(80);
    expect(dirReads.length).toBeLessThanOrEqual(MAX_DIR_READS_COMMIT);
  });
});
