import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readSeedIssues } from "./seed-data.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");

describe("gate-parent-loading 的初始資料與情境", () => {
  const issues = readSeedIssues(join(ROOT, "seed"));
  const child = issues.find((i) => i.number === 9736);

  it("子任務停在驗證關卡：只帶 fac-evidence，沒有模式標籤", () => {
    expect(child?.labels).toContain("fac-evidence");
    expect(child?.labels.some((l) => l.startsWith("fac-gate-"))).toBe(false);
  });
  it("它的主任務帶 fac-gate-engineer，而且在任務清單裡（開著）", () => {
    const parent = issues.find((i) => i.number === child?.relations?.parent);
    expect(parent?.labels).toContain("fac-gate-engineer");
    expect(parent?.state).toBe("open");
    expect(parent?.hidden_until).toBeUndefined();
  });
  it("contract.json 合法，且有「驗證站：主任務還沒讀到」，三個欄位都有值", () => {
    const doc = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8"));
    const s = doc.preview.scenarios.find((x: { name: string }) => x.name === "驗證站：主任務還沒讀到");
    expect(s?.how).toContain("seed-relations-slow=");
    expect(s?.from).toBe("specs/gate-parent-loading/");
  });
});
