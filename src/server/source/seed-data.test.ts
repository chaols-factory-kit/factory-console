import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSeedIssues, readSeedPullDetail, readSeedPulls, writeSeedIssues, writeSeedPulls } from "./seed-data.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "seed-data-"));
const issue = (number: number) => ({ number, title: `範例：${number}`, body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [] });
const pull = (number: number) => ({ number, title: "t", body: "", branch: `task/${number}`, state: "open", head_sha: "a".repeat(40), ci: "none", reviews: [], comments: [], diff: "" });

describe("seed-data：排序", () => {
  it("任務照編號由小到大，不照寫入的順序", () => {
    const dir = tmp();
    writeSeedIssues(dir, [issue(186), issue(160), issue(9), issue(1000)]);
    expect(readSeedIssues(dir).map((i) => i.number)).toEqual([9, 160, 186, 1000]);
  });

  it("PR 照編號由小到大", () => {
    const dir = tmp();
    writeSeedPulls(dir, [pull(300), pull(20), pull(100)]);
    expect(readSeedPulls(dir).map((p) => p.number)).toEqual([20, 100, 300]);
  });

  it("數字排序，不是字串排序（9 在 10 前面）", () => {
    const dir = tmp();
    writeSeedIssues(dir, [issue(10), issue(9)]);
    expect(readSeedIssues(dir).map((i) => i.number)).toEqual([9, 10]);
  });

  it("真的 seed/：回來的順序是編號由小到大", () => {
    const numbers = readSeedIssues(join(import.meta.dirname, "..", "..", "..", "seed")).map((i) => i.number);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  });
});

describe("seed-data：壞檔", () => {
  it("缺檔：丟錯，訊息帶檔名", () => {
    expect(() => readSeedIssues(tmp())).toThrow(/issues\.json/);
    expect(() => readSeedPulls(tmp())).toThrow(/pulls\.json/);
  });

  it("壞 JSON：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    writeFileSync(join(dir, "issues.json"), "{壞掉");
    writeFileSync(join(dir, "pulls.json"), "{壞掉");
    writeFileSync(join(dir, "pull-details.json"), "{壞掉");
    expect(() => readSeedIssues(dir)).toThrow(/issues\.json/);
    expect(() => readSeedPulls(dir)).toThrow(/pulls\.json/);
    expect(() => readSeedPullDetail(dir, 1)).toThrow(/pull-details\.json/);
  });

  it("沒有 issues 陣列：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    writeFileSync(join(dir, "issues.json"), JSON.stringify({ rows: [] }));
    expect(() => readSeedIssues(dir)).toThrow(/issues\.json/);
  });

  it("某一筆的 number 不是整數：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    writeFileSync(join(dir, "issues.json"), JSON.stringify({ issues: [issue(1), { ...issue(2), number: "2" }] }));
    expect(() => readSeedIssues(dir)).toThrow(/issues\.json.*number/);
  });

  it("編號重複：丟錯，訊息帶檔名與編號", () => {
    const dir = tmp();
    writeSeedPulls(dir, [pull(5), pull(5)]);
    expect(() => readSeedPulls(dir)).toThrow(/pulls\.json.*5/);
  });
});

describe("seed-data：PR 細節與每次重讀", () => {
  it("沒有那一筆回 undefined；沒有檔也回 undefined", () => {
    const dir = tmp();
    expect(readSeedPullDetail(dir, 1)).toBeUndefined();
    writeFileSync(join(dir, "pull-details.json"), JSON.stringify({ details: { "7": { body: "說明" } } }));
    expect(readSeedPullDetail(dir, 7)).toEqual({ body: "說明" });
    expect(readSeedPullDetail(dir, 8)).toBeUndefined();
  });

  it("每一次呼叫重讀：寫了新的就讀到新的", () => {
    const dir = tmp();
    writeSeedIssues(dir, [issue(1)]);
    expect(readSeedIssues(dir)).toHaveLength(1);
    writeSeedIssues(dir, [issue(1), issue(2)]);
    expect(readSeedIssues(dir)).toHaveLength(2);
  });
});
