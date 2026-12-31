import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSeedIssues } from "./source/seed-data.ts";

// 預覽情境「抽屜：四種任務」（specs/drawer-side-by-side 1.3）：一筆早就關掉的任務，內文連到四種任務。
const ROOT = join(import.meta.dirname, "..", "..");
const LINKED = [9400, 9404, 9130, 9132];
const SCENARIOS = join(ROOT, ".factory", "scenarios");
const scenario = (file: string): { name?: string; tasks?: unknown; how?: string; from?: string } => JSON.parse(readFileSync(join(SCENARIOS, file), "utf8"));

describe("抽屜：四種任務", () => {
  const issues = readSeedIssues(join(ROOT, "seed"));
  const one = issues.find((i) => i.number === 9965);

  it("#9965 是早就關掉的任務，內文有四個任務連結，四個編號都在初始資料裡", () => {
    expect(one?.state).toBe("closed");
    expect(Date.parse(one?.closed_at ?? "")).toBeLessThan(Date.parse("2026-09-01T00:00:00Z"));
    for (const n of LINKED) {
      expect(one?.body).toContain(`[#${n}](#/task/${n})`);
      expect(issues.some((i) => i.number === n), `#${n}`).toBe(true);
    }
  });

  it("情境檔有 name、tasks、how、from，名稱沒有重複", () => {
    const mine = scenario("3518-drawer-cases.json");
    expect(mine).toMatchObject({ name: "抽屜：四種任務", tasks: "all", from: "specs/drawer-side-by-side/" });
    expect(mine.how).toContain("#/task/9965/body");
    const names = readdirSync(SCENARIOS)
      .filter((f) => f.endsWith(".json"))
      .map((f) => scenario(f).name);
    expect(names.filter((n) => n === mine.name)).toHaveLength(1);
  });
});
