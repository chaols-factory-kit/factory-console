import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSeedIssue, readSeedIssues, readSeedPull, readSeedPullDetail, readSeedPulls, writeSeedIssues, writeSeedPulls } from "./seed-data.ts";
import { createSeedSource } from "./seed.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "seed-data-"));
const issue = (number: number) => ({ number, title: `範例：${number}`, body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [] });
const pull = (number: number) => ({ number, title: "t", body: "", branch: `task/${number}`, state: "open", head_sha: "a".repeat(40), ci: "none", reviews: [], comments: [], diff: "" });
const put = (dir: string, sub: string, name: string, body: string) => {
  mkdirSync(join(dir, sub), { recursive: true });
  writeFileSync(join(dir, sub, name), body);
};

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
    expect(numbers.length).toBeGreaterThan(0);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  });
});

describe("seed-data：目錄與壞檔", () => {
  it("目錄不存在：回空陣列", () => {
    expect(readSeedIssues(tmp())).toEqual([]);
    expect(readSeedPulls(tmp())).toEqual([]);
  });

  it("壞 JSON：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    put(dir, "issues", "1.json", "{壞掉");
    put(dir, "pulls", "2.json", "{壞掉");
    put(dir, "pull-details", "3.json", "{壞掉");
    expect(() => readSeedIssues(dir)).toThrow(/1\.json/);
    expect(() => readSeedPulls(dir)).toThrow(/2\.json/);
    expect(() => readSeedPullDetail(dir, 3)).toThrow(/3\.json/);
  });

  it("number 不是整數：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    put(dir, "issues", "2.json", JSON.stringify({ ...issue(2), number: "2" }));
    expect(() => readSeedIssues(dir)).toThrow(/2\.json.*number/);
  });

  it("檔名與檔內 number 不一致：丟錯，訊息帶檔名", () => {
    const dir = tmp();
    put(dir, "issues", "5.json", JSON.stringify(issue(6)));
    expect(() => readSeedIssues(dir)).toThrow(/5\.json.*number/);
  });

  it("檔名不是 <數字>.json 的不讀", () => {
    const dir = tmp();
    writeSeedIssues(dir, [issue(1)]);
    put(dir, "issues", "notes.json", "{壞掉");
    put(dir, "issues", "2.txt", "{壞掉");
    expect(readSeedIssues(dir).map((i) => i.number)).toEqual([1]);
  });
});

describe("seed-data：PR 細節與每次重讀", () => {
  it("沒有那一筆回 undefined；沒有目錄也回 undefined", () => {
    const dir = tmp();
    expect(readSeedPullDetail(dir, 1)).toBeUndefined();
    put(dir, "pull-details", "7.json", JSON.stringify({ body: "說明" }));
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

describe("seed-data：只讀一筆", () => {
  it("有就回那一筆，沒有那一筆或沒有目錄回 undefined，改了檔案就讀到新的", () => {
    const dir = tmp();
    expect(readSeedIssue(dir, 1)).toBeUndefined();
    expect(readSeedPull(dir, 1)).toBeUndefined();
    writeSeedIssues(dir, [issue(1)]);
    writeSeedPulls(dir, [pull(1)]);
    expect(readSeedIssue(dir, 1)?.title).toBe("範例：1");
    expect(readSeedPull(dir, 1)?.branch).toBe("task/1");
    expect(readSeedIssue(dir, 2)).toBeUndefined();
    put(dir, "issues", "1.json", JSON.stringify({ ...issue(1), title: "範例：改過的標題" }));
    expect(readSeedIssue(dir, 1)?.title).toBe("範例：改過的標題");
  });

  it("檔內 number 跟檔名不一致：丟錯並指出檔名", () => {
    const dir = tmp();
    put(dir, "issues", "5.json", JSON.stringify(issue(6)));
    expect(() => readSeedIssue(dir, 5)).toThrow(/5\.json.*跟檔名不一致/);
  });

  // 每問一筆就掃整個目錄，檢查 seed 的測試會慢好幾倍。別筆壞掉而這一筆照樣讀得到，就表示沒有去碰別筆。
  it("來源照編號問一筆時不碰別筆的檔案", async () => {
    const dir = tmp();
    writeSeedIssues(dir, [issue(1)]);
    writeSeedPulls(dir, [pull(1)]);
    put(dir, "issues", "2.json", "{壞");
    put(dir, "pulls", "2.json", "{壞");
    const source = createSeedSource(dir);
    expect((await source.getTask(1)).kind).toBe("found");
    expect(await source.getTimeline(1)).toEqual([]);
    expect((await source.getRelations(1)).sub_issues).toEqual([]);
    expect((await source.getPull(1))?.number).toBe(1);
    expect(await source.getDiff(1)).toBe("");
  });
});
