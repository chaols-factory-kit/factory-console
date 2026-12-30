import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { standingDirs } from "../main.ts";

const PORT = 4871;
const HOST = { Host: `127.0.0.1:${PORT}` };

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "standing-max-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

async function get(configFile?: string): Promise<{ max?: unknown }> {
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    standing: { runningFile: join(root, "none.json"), traceDir: root, ...(configFile ? { configFile } : {}) },
  });
  const res = await app.request("/api/standing/runs", { headers: HOST });
  return (await res.json()) as { max?: unknown };
}

function config(body: string): string {
  const file = join(root, "factory.json");
  writeFileSync(file, body);
  return file;
}

describe("/api/standing/runs 的 max（#641）", () => {
  it("max 是 dispatch.parallel 加 1（主 checkout 一次一個）", async () => {
    expect((await get(config(JSON.stringify({ dispatch: { parallel: 4 } })))).max).toBe(5);
  });

  it("沒給設定檔、檔案不在、壞掉、沒有 parallel、不是正整數，都是 null", async () => {
    expect((await get()).max).toBeNull();
    expect((await get(join(root, "missing.json"))).max).toBeNull();
    expect((await get(config("{壞"))).max).toBeNull();
    expect((await get(config("{}"))).max).toBeNull();
    for (const p of [0, -2, 1.5, "4", null]) {
      expect((await get(config(JSON.stringify({ dispatch: { parallel: p } })))).max).toBeNull();
    }
  });

  it("github 模式讀工廠的 factory.json；seed 模式讀 seed/factory.json", () => {
    expect(standingDirs({ source: "github", local_path: "/x" }, "/r").configFile).toBe("/x/.factory/factory.json");
    expect(standingDirs({ source: "seed", local_path: "/x" }, "/r").configFile).toBe("/r/seed/factory.json");
  });

  it("預覽沒有輔機時也寫得出上限：seed 的 parallel 4 回 5（specs/worker-total）", async () => {
    const seed = standingDirs({ source: "seed", local_path: "/x" }, join(import.meta.dirname, "..", "..", ".."));
    expect((await get(seed.configFile)).max).toBe(5);
  });
});
