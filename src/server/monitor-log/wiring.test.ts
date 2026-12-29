import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import { checkLine, LOAD_TIMING_PATH } from "./record.ts";
import { createMonitorLogWriter } from "./writer.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");

function opts() {
  return { port: 4870, repo: "a/b", source: "github" as const, hasCredential: () => false, webRoot: "/nonexistent" };
}

describe("接進 app", () => {
  it("沒給 monitorLog 時沒有任何檔案出現", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mlog-"));
    const app = createApp(opts());
    const res = await app.request("http://127.0.0.1:4870/api/health", { headers: { host: "127.0.0.1:4870" } });
    expect(res.status).toBe(200);
    expect(existsSync(join(dir, "console.jsonl"))).toBe(false);
  });

  it("給了才寫，被 guard 擋下的請求也記一行", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mlog-"));
    const file = join(dir, "m", "console.jsonl");
    const app = createApp({ ...opts(), monitorLog: createMonitorLogWriter({ file, retentionDays: 30, now: () => Date.now() }) });
    await app.request("http://127.0.0.1:4870/api/health", { headers: { host: "127.0.0.1:4870" } });
    await app.request("http://evil.example/api/health", { headers: { host: "evil.example" } });
    const rows = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { path: string; status: number });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ path: "/api/health", status: 200 });
    expect(rows[1]!.status).toBe(403);
  });
});

describe("接進 app：打開控制台的用時行", () => {
  it("日誌不含任務內容或 ETag，一般行五個欄位，用時行六個", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mlog-"));
    const file = join(dir, "m", "console.jsonl");
    const app = createApp({
      ...opts(),
      source: "seed" as const,
      reader: createSeedSource(join(ROOT, "seed")),
      line: { table: loadDispatchTable(ROOT), account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      monitorLog: createMonitorLogWriter({ file, retentionDays: 30, now: () => Date.now() }),
    });
    const res = await app.request("http://127.0.0.1:4870/api/load", { headers: { host: "127.0.0.1:4870" } });
    await res.text();
    const raw = readFileSync(file, "utf8").trim().split("\n");
    const rows = raw.map((l) => JSON.parse(l) as Record<string, unknown>);
    const timing = rows.filter((r) => r.path === LOAD_TIMING_PATH);
    const general = rows.filter((r) => r.path !== LOAD_TIMING_PATH);
    expect(timing).toHaveLength(1);
    expect(Object.keys(timing[0]!).sort()).toEqual(["assemble_ms", "kind", "path", "queue_ms", "status", "t"]);
    expect(general.length).toBeGreaterThan(0);
    for (const g of general) expect(Object.keys(g).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    for (const l of raw) expect(checkLine(JSON.parse(l))).not.toBeUndefined();
    const text = raw.join("\n");
    expect(text).not.toMatch(/etag|title|body|labels/i);
  });
});

describe("main 與 .gitignore", () => {
  it("main 只在 github 模式建 writer", () => {
    const src = readFileSync(join(__dirname, "..", "main.ts"), "utf8");
    expect(src).toMatch(/config\.source === "github"\s*\?\s*createMonitorLogWriter/);
  });

  it(".gitignore 含 .factory/monitor/", () => {
    const ignore = readFileSync(join(__dirname, "..", "..", "..", ".gitignore"), "utf8");
    expect(ignore.split("\n")).toContain(".factory/monitor/");
  });
});
