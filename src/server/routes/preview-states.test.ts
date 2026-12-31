// 預覽造「讀取中」與「讀不到」的參數（specs/list-loading/design.md 6.1）。只有 seed 模式讀。
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { LoadEvent, RelationsResponse, Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import type { Source } from "../config.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import { seedUpdateLogSlowMs } from "./read.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function make(source: Source) {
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

const get = async (source: Source, path: string) => make(source).request(path, { headers: { Host: HOST } });

async function load(source: Source, query: string): Promise<{ tasks: Task[]; relations: RelationsResponse }> {
  const events = (await (await get(source, `/api/load${query}`)).text())
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as LoadEvent);
  const ready = events.find((e) => e.type === "ready");
  const relations = events.find((e) => e.type === "relations");
  if (ready?.type !== "ready" || relations?.type !== "relations") throw new Error("沒有 ready 或 relations");
  return { tasks: ready.tasks, relations: relations.body };
}

const numbersOf = (tasks: Task[], state: Task["state"]): number[] => tasks.filter((t) => t.state === state).map((t) => t.number);

describe("seed-closed-relations", () => {
  it.each(["missing", "fail"])("seed 模式帶 %s：開站的關聯沒有任何已關任務，開著的照舊", async (value) => {
    const plain = await load("seed", "");
    const cut = await load("seed", `?seed-closed-relations=${value}`);
    const closed = numbersOf(plain.tasks, "closed");
    const open = numbersOf(plain.tasks, "open");
    // 沒帶時本來就有已關任務的關聯，不然這一條咬不到東西。
    expect(closed.filter((n) => plain.relations.relations[n] !== undefined).length).toBeGreaterThan(0);
    expect(closed.filter((n) => cut.relations.relations[n] !== undefined)).toEqual([]);
    for (const n of open) expect(cut.relations.relations[n]).toEqual(plain.relations.relations[n]);
    expect(numbersOf(cut.tasks, "closed")).toEqual(closed);
  });

  it("認不得的值：跟沒帶一樣", async () => {
    expect((await load("seed", "?seed-closed-relations=yes")).relations).toEqual((await load("seed", "")).relations);
  });

  it("fail：補讀回 502 與原因", async () => {
    const res = await get("seed", "/api/relations?numbers=1&seed-closed-relations=fail");
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("預覽模擬的讀取失敗");
  });

  it("fail：不帶編號的輪詢不改", async () => {
    expect((await get("seed", "/api/relations?seed-closed-relations=fail")).status).toBe(200);
  });

  it("missing：補讀照常", async () => {
    expect((await get("seed", "/api/relations?numbers=1&seed-closed-relations=missing")).status).toBe(200);
  });

  it("github 模式：回應跟沒帶一樣", async () => {
    expect((await load("github", "?seed-closed-relations=fail")).relations).toEqual((await load("github", "")).relations);
    const res = await get("github", "/api/relations?numbers=1&seed-closed-relations=fail");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(await (await get("github", "/api/relations?numbers=1")).json());
  });
});

async function timed(source: Source, query: string): Promise<{ ms: number; status: number; text: string }> {
  const app = make(source);
  const t0 = Date.now();
  const res = await app.request(`/api/update-log${query}`, { headers: { Host: HOST } });
  return { ms: Date.now() - t0, status: res.status, text: await res.text() };
}

describe("seed-update-log=fail 與 seed-update-log-slow", () => {
  it("seed 模式 fail：502 與原因", async () => {
    const r = await timed("seed", "?seed-update-log=fail");
    expect(r.status).toBe(502);
    expect(r.text).toContain("預覽模擬的讀取失敗");
  });

  it("seed 模式 slow=600：晚於 600 毫秒才回，內容照舊", async () => {
    const r = await timed("seed", "?seed-update-log-slow=600");
    expect(r.status).toBe(200);
    expect(r.ms).toBeGreaterThanOrEqual(590);
  });

  it("兩個一起帶：先慢再失敗", async () => {
    const r = await timed("seed", "?seed-update-log-slow=600&seed-update-log=fail");
    expect(r.status).toBe(502);
    expect(r.ms).toBeGreaterThanOrEqual(590);
  });

  it("毫秒只收整數，上限 60000", () => {
    for (const v of [undefined, "", "abc", "1.5", "-300"]) expect(seedUpdateLogSlowMs(v)).toBe(0);
    expect(seedUpdateLogSlowMs("8000")).toBe(8000);
    expect(seedUpdateLogSlowMs("999999")).toBe(60_000);
  });

  it("github 模式：不等、不失敗", async () => {
    const r = await timed("github", "?seed-update-log-slow=3000&seed-update-log=fail");
    expect(r.status).toBe(200);
    expect(r.ms).toBeLessThan(2000);
    expect((JSON.parse(r.text) as { items: unknown }).items).toEqual(
      (JSON.parse((await timed("github", "")).text) as { items: unknown }).items,
    );
  });
});
