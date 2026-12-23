import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSeedIssues } from "./seed-data.ts";

// 預覽情境「待決定：題目很長」：seed 裡那一筆與合約宣告的登記要對得上。
const ROOT = join(import.meta.dirname, "..", "..", "..");

type Issue = { number: number; state: string; labels: string[]; timeline?: { type: string; body?: string }[] };
const issues = readSeedIssues(join(ROOT, "seed")) as unknown as Issue[];
const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
  preview: { scenarios: { name: string; how: string }[] };
};

describe("待決定：題目很長", () => {
  const scenario = contract.preview.scenarios.find((s) => s.name === "待決定：題目很長");

  it("合約宣告有登記，how 寫的編號在 seed 裡", () => {
    expect(scenario).toBeDefined();
    const n = Number(/#\/task\/(\d+)/.exec(scenario?.how ?? "")?.[1]);
    expect(issues.some((i) => i.number === n)).toBe(true);
  });

  it("那一筆開著、待裁決、沒有 parked，題目有 30 個", () => {
    const n = Number(/#\/task\/(\d+)/.exec(scenario?.how ?? "")?.[1]);
    const t = issues.find((i) => i.number === n);
    expect(t?.state).toBe("open");
    expect(t?.labels).toContain("fac-needs-decision");
    expect(t?.labels).not.toContain("parked");
    const ask = (t?.timeline ?? []).find((e) => e.type === "commented" && e.body?.includes("要廠主決定"));
    expect(ask?.body?.match(/^### 問題 \d+/gm)).toHaveLength(30);
  });
});
