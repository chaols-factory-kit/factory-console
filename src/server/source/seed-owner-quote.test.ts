import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readSeedIssues } from "./seed-data.ts";

// 預覽的初始資料裡要有兩種引用，驗證站才錄得到名牌列與一條線的差別。
describe("seed：廠主的引用", () => {
  const issues = readSeedIssues(fileURLToPath(new URL("../../../seed", import.meta.url))) as unknown as {
    body: string;
    timeline: { body?: string }[];
  }[];
  const texts = issues.flatMap((i) => [i.body, ...i.timeline.map((t) => t.body ?? "")]);
  const quotes = texts.flatMap((t) => t.split(/\n{2,}/).filter((b) => b.startsWith(">")));

  it("至少一個帶記號的引用", () => {
    expect(quotes.filter((q) => /^> —— 廠主，\S/m.test(q) && q.split("\n").at(-1)?.startsWith("> —— 廠主，")).length).toBeGreaterThanOrEqual(1);
  });

  it("至少一個不帶記號的引用", () => {
    expect(quotes.filter((q) => !q.includes("—— 廠主，")).length).toBeGreaterThanOrEqual(1);
  });
});
