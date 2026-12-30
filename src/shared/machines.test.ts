import { describe, expect, it } from "vitest";
import { machineLabel, RESERVED_WORKERS, totalWorkers } from "./machines.ts";

describe("totalWorkers", () => {
  it("固定留 1 個", () => {
    expect(RESERVED_WORKERS).toBe(1);
  });

  it.each([
    [1, 2],
    [4, 5],
    [32, 33],
  ])("parallel %i → 總數 %i", (parallel, total) => {
    expect(totalWorkers(parallel)).toBe(total);
  });

  it.each([[0], [-1], [2.5], ["4"], [null], [undefined], [Number.NaN], [2 ** 53]])("parallel 是 %s → null", (v) => {
    expect(totalWorkers(v)).toBeNull();
  });
});

describe("machineLabel", () => {
  it("一台輔機回「輔機」", () => {
    expect(machineLabel(0, 1)).toBe("輔機");
  });

  it("兩台以上照登記順序用英文字母分", () => {
    expect(machineLabel(0, 2)).toBe("輔機 A");
    expect(machineLabel(1, 2)).toBe("輔機 B");
    expect(machineLabel(2, 3)).toBe("輔機 C");
  });

  it("超過 26 台接著用兩個字母，不出現符號", () => {
    expect(machineLabel(25, 40)).toBe("輔機 Z");
    expect(machineLabel(26, 40)).toBe("輔機 AA");
  });
});
