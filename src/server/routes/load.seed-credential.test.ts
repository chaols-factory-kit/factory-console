// 預覽情境 seed-credential=ok：只改畫面上的顯示（specs/multi-machine 3.2）。
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { LoadEvent } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import type { Source } from "../config.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function make(source: Source) {
  return createApp({
    port: PORT,
    repo: "o/r",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

async function credential(source: Source, query: string): Promise<boolean> {
  const res = await make(source).request(`/api/load${query}`, { headers: { Host: HOST } });
  const events = (await res.text())
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as LoadEvent);
  const ready = events.find((e) => e.type === "ready");
  if (ready?.type !== "ready") throw new Error("沒有 ready");
  return ready.info.has_credential;
}

describe("GET /api/load：seed-credential", () => {
  it("seed 模式帶 ok：has_credential 是 true", async () => {
    expect(await credential("seed", "?seed-credential=ok")).toBe(true);
  });
  it("seed 模式沒帶或認不得：照舊", async () => {
    expect(await credential("seed", "")).toBe(false);
    expect(await credential("seed", "?seed-credential=yes")).toBe(false);
  });
  it("github 模式帶了也不變", async () => {
    expect(await credential("github", "?seed-credential=ok")).toBe(false);
  });
  it("動作路由照舊因為沒有憑證而失敗", async () => {
    const res = await make("seed").request("/api/tasks?seed-credential=ok", {
      method: "POST",
      body: JSON.stringify({ title: "t" }),
      headers: { Host: HOST, Origin: `http://${HOST}`, "Content-Type": "application/json" },
    });
    expect(((await res.json()) as { ok: boolean; error?: string }).ok).toBe(false);
  });
});
