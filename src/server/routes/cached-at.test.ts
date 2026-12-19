import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import { SEED_CACHE_AT } from "./read.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

function make(source: "seed" | "github" = "seed") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => true,
    webRoot: "/nonexistent",
    reader: createSeedSource(seedDir),
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}
const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

const seeded = (JSON.parse(readFileSync(join(seedDir, "issues.json"), "utf8")) as { issues: { number: number }[] }).issues;
const N = seeded[0]!.number;
const M = seeded[1]!.number;

describe("cached_at", () => {
  it("沒帶參數時 GET /api/tasks/:number 沒有 cached_at 這個鍵", async () => {
    const one = await (await get(make(), `/api/tasks/${N}`)).json();
    expect("cached_at" in (one as object)).toBe(false);
  });

  it("seed 模式帶 ?seed-cache=<編號>：那一筆有 cached_at、其他筆沒有", async () => {
    const { tasks } = (await (await get(make(), `/api/tasks?seed-cache=${N}`)).json()) as { tasks: Task[] };
    expect(tasks.find((t) => t.number === N)!.cached_at).toBe(SEED_CACHE_AT);
    expect(tasks.filter((t) => t.number !== N).every((t) => !("cached_at" in t))).toBe(true);
    const one = (await (await get(make(), `/api/tasks/${N}?seed-cache=${N}`)).json()) as Task;
    expect(one.cached_at).toBe(SEED_CACHE_AT);
    const other = (await (await get(make(), `/api/tasks/${M}?seed-cache=${N}`)).json()) as Task;
    expect("cached_at" in other).toBe(false);
  });

  it("github 模式帶同一個參數時沒有", async () => {
    const { tasks } = (await (await get(make("github"), `/api/tasks?seed-cache=${N}`)).json()) as { tasks: Task[] };
    expect(tasks.every((t) => !("cached_at" in t))).toBe(true);
  });

  it("contract.json 登記一條 from 是 specs/github-read-cache/，how 與 seed-cache 同一組寫法", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/github-read-cache/");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.name).not.toBe("");
    expect(mine[0]!.how).toMatch(/\?seed-cache=<任務編號>/);
  });
});
