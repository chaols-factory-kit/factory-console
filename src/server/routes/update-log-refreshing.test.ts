import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { UpdateLogResponse } from "../../shared/update-log.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function appOf(source: "seed" | "github") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    seedDir: SEED,
    reader: createSeedSource(SEED),
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}
const read = async (a: ReturnType<typeof appOf>, path: string) =>
  (await (await a.request(path, { headers: { Host: HOST } })).json()) as UpdateLogResponse;

describe("GET /api/update-log?seed-update-log=refreshing", () => {
  it("seed 模式帶參數：第一次回 refreshing: true", async () => {
    const a = appOf("seed");
    expect((await read(a, "/api/update-log?seed-update-log=refreshing")).refreshing).toBe(true);
  });
  it("seed 模式沒帶參數：照 snapshot 原本的值", async () => {
    const a = appOf("seed");
    const base = await read(a, "/api/update-log");
    expect(base.refreshing).toBe(false);
  });
  it("github 模式帶同一個參數：回 snapshot 原本的值", async () => {
    const a = appOf("github");
    const plain = await read(a, "/api/update-log");
    const withParam = await read(a, "/api/update-log?seed-update-log=refreshing");
    expect(withParam.refreshing).toBe(plain.refreshing);
  });
});
