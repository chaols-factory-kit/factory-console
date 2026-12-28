import { describe, expect, it } from "vitest";
import { clampLeft } from "./clampLeft.ts";

describe("clampLeft：左緣夾在欄內", () => {
  it("靠右緣：往左推到整張在欄裡", () => {
    expect(clampLeft(900, 340, 1000)).toBe(660);
  });

  it("靠左緣：不小於 0，欄裡的位置不動", () => {
    expect(clampLeft(-20, 340, 1000)).toBe(0);
    expect(clampLeft(120, 340, 1000)).toBe(120);
  });

  it("欄比卡片窄：回 0", () => {
    expect(clampLeft(50, 340, 300)).toBe(0);
  });
});
