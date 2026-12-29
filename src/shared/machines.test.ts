import { describe, expect, it } from "vitest";
import { machineLabel } from "./machines.ts";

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
