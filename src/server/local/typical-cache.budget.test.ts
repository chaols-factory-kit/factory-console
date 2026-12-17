import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTypicalCache, type ReadLite } from "./typical-cache.ts";
import { readTraceLite } from "./traces.ts";

// 退步測試：各站平常的請求預算。合成小檔，量的是結構（讀幾個檔），不是磁碟。
const FILES = 1300;
const TIME_LIMIT_MS = 2000;
// 上限寫死。沒變 0 次，新增一檔 1 次。
const READS_UNCHANGED = 0;
const READS_ONE_NEW = 1;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "typical-budget-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function trace(name: string, task: number, ms: number) {
  const start = 1_767_225_600_000n * 1_000_000n;
  const end = start + BigInt(ms) * 1_000_000n;
  const attr = (key: string, value: object) => ({ key, value });
  const doc = {
    resourceSpans: [
      {
        scopeSpans: [
          {
            spans: [
              {
                spanId: name,
                startTimeUnixNano: start.toString(),
                endTimeUnixNano: end.toString(),
                attributes: [
                  attr("fac.task", { intValue: String(task) }),
                  attr("fac.skill", { stringValue: "fac-implement" }),
                  attr("fac.result", { stringValue: "success" }),
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(doc));
}

function seed() {
  for (let i = 0; i < FILES; i++) trace(`t${String(i).padStart(5, "0")}`, i, 60_000 + (i % 7) * 1000);
}

function counting() {
  const state = { calls: 0 };
  const read: ReadLite = (d, name) => {
    state.calls += 1;
    return readTraceLite(d, name);
  };
  return { state, read };
}

function timed<T>(fn: () => T): { value: T; ms: number } {
  const t0 = performance.now();
  const value = fn();
  return { value, ms: performance.now() - t0 };
}

describe("各站平常：請求預算", () => {
  it("約 1300 檔：第一個請求在 2 秒內", () => {
    seed();
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    const { value, ms } = timed(() => cache.get());
    expect(state.calls).toBe(FILES);
    expect(value["實作"]).toBeGreaterThan(0);
    expect(ms).toBeLessThan(TIME_LIMIT_MS);
  });

  it("約 1300 檔：新增一檔後的下一個請求在 2 秒內，且只讀那一檔", () => {
    seed();
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    cache.get();
    state.calls = 0;
    trace("t99999", 99999, 600_000);
    const { ms } = timed(() => cache.get());
    expect(state.calls).toBe(READS_ONE_NEW);
    expect(ms).toBeLessThan(TIME_LIMIT_MS);
  });

  it("沒變時第二個請求讀檔 0 次；新增一檔後 1 次", () => {
    seed();
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    cache.get();
    state.calls = 0;
    cache.get();
    expect(state.calls).toBeLessThanOrEqual(READS_UNCHANGED);
    trace("t99998", 99998, 90_000);
    cache.get();
    expect(state.calls).toBeLessThanOrEqual(READS_ONE_NEW);
    expect(state.calls).toBe(1);
  });
});
