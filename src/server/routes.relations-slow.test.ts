import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createSeedSource } from "./source/seed.ts";
import type { Source } from "./config.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function make(source: Source) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    table,
    reader: createSeedSource(join(ROOT, "seed")),
  } as Parameters<typeof createApp>[0]);
}

async function timed(source: Source, query: string): Promise<{ ms: number; status: number }> {
  const app = make(source);
  const t0 = Date.now();
  const res = await app.request(`/api/relations${query}`, { headers: { Host: HOST } });
  return { ms: Date.now() - t0, status: res.status };
}

describe("GET /api/relations：seed-relations-slow", () => {
  it("seed 模式帶 300：晚於 300 毫秒才回", async () => {
    const r = await timed("seed", "?numbers=1&seed-relations-slow=300");
    expect(r.status).toBe(200);
    expect(r.ms).toBeGreaterThanOrEqual(290);
  });
  it("seed 模式不帶：不等", async () => {
    const r = await timed("seed", "?numbers=1");
    expect(r.ms).toBeLessThan(250);
  });
  it("seed 模式帶不是整數的值：當沒有", async () => {
    for (const v of ["abc", "1.5", "-300", ""]) {
      const r = await timed("seed", `?numbers=1&seed-relations-slow=${v}`);
      expect(r.ms).toBeLessThan(250);
    }
  });
  it("github 模式帶 300：忽略", async () => {
    const r = await timed("github", "?numbers=1&seed-relations-slow=300");
    expect(r.ms).toBeLessThan(250);
  });
});
