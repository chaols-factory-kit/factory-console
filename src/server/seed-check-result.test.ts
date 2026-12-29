// specs/check-result-rename/design.md 第 6 節 A 的初始資料與情境。
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { adviceOf } from "../shared/check-note.ts";
import type { HistoryResponse } from "../shared/history.ts";
import type { Task } from "../shared/model.ts";
import { levelOfNote } from "./line/no-screen.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, standingDirs, usageDirs } from "./main.ts";
import { checkScenarios } from "./scenario-tasks.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { readSeedIssues } from "./source/seed-data.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const NOW = readSeedNow(SEED);
const LIST = "seed-tasks=9970,9971,9972";

const config = { source: "seed" as const, local_path: ROOT };
const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
const app = createConsoleApp({
  port: 4870,
  repo: "a/b",
  source: "seed",
  hasCredential: () => false,
  webRoot: join(ROOT, "nonexistent"),
  reader: built.reader!,
  scopedReader: built.scopedReader!,
  line: createLineContext(config, ROOT),
  seedDir: SEED,
  standing: standingDirs(config, ROOT),
  usage: usageDirs(config, ROOT),
  now: () => NOW,
  startedAt: NOW,
});

async function json<T>(path: string): Promise<T> {
  const res = await app.request(path, { headers: { Host: "127.0.0.1:4870" } });
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}

async function task(n: number): Promise<Task> {
  const { tasks } = await json<{ tasks: Task[] }>(`/api/tasks?${LIST}`);
  return tasks.find((t) => t.number === n)!;
}

describe("程式檢查結果的初始資料", () => {
  it("#9970：舊、新兩輪，停在審查關卡，有建議", async () => {
    const t = await task(9970);
    expect(t.place?.box).toBe("審查關卡");
    const [pull] = t.pulls;
    expect(pull!.number).toBe(9895);
    expect(pull!.rounds!.map((r) => r.risk_note!.body.includes("## 程式檢查結果 — "))).toEqual([true, false]);
    const body = pull!.risk_note!.body;
    expect(body.startsWith("<!-- fac-station: fac-review -->\n")).toBe(true);
    expect(pull!.head_sha.startsWith(pull!.risk_note!.commit)).toBe(true);
    expect(adviceOf(body)).toMatch(/^建議：退回。/);
    expect(body).toContain("## 超出需求的部分");
    expect(levelOfNote(body)).toEqual({ reversibility: "好撤銷", scope: "大範圍" });
    expect(pull!.impersonated_notes.map((n) => n.kind)).toEqual(["程式檢查結果"]);
  });

  it("#9970：歷史列出兩則", async () => {
    const history = await json<HistoryResponse>(`/api/tasks/9970/history?${LIST}`);
    expect(history.entries.filter((e) => e.source === "pr" && e.text.startsWith("PR #9895 程式檢查結果"))).toHaveLength(2);
  });

  it("#9971：沒有東西要看", async () => {
    const t = await task(9971);
    expect(t.pulls.map((p) => p.number)).toEqual([9896]);
    expect(adviceOf(t.pulls[0]!.risk_note!.body)).toBe("建議：通過。沒有要你看的");
  });

  it("#9972：只有冒充的新標題，不算說明", async () => {
    const t = await task(9972);
    expect(t.place?.box).toBe("審查關卡");
    expect(t.pulls.map((p) => p.number)).toEqual([9897]);
    expect(t.pulls[0]!.risk_note).toBeNull();
    expect(t.pulls[0]!.impersonated_notes).toHaveLength(1);
  });

  it("三筆都帶 fac-gate-engineer", () => {
    const mine = readSeedIssues(SEED).filter((i) => [9970, 9971, 9972].includes(i.number));
    expect(mine.map((i) => i.labels.includes("fac-gate-engineer"))).toEqual([true, true, true]);
  });

  it("情境檔寫了三筆，網址只帶這三筆", () => {
    const row = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3311-check-result-note.json"), "utf8")) as {
      name: string;
      how: string;
      tasks: number[];
    };
    expect(row.name).toBe("程式檢查結果：新舊兩種說明與建議");
    expect(row.tasks).toEqual([9970, 9971, 9972]);
    expect(checkScenarios([row], [], new Set(readSeedIssues(SEED).map((i) => i.number)))).toEqual([]);
  });
});
