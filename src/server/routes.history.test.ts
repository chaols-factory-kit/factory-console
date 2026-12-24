import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HISTORY_SOURCES, type HistoryResponse } from "../shared/history.ts";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createSeedSource } from "./source/seed.ts";
import type { ReadSource } from "./source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const seedDir = join(ROOT, "seed");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);
// 量到的是 33 次（開頁加三次重讀），留一點餘地。每一次都是讀 GitHub 的一次請求。
const BUDGET_READS = 36;

function make(reader?: ReadSource, onOctokitCall?: () => void) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    seedDir,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    ...(onOctokitCall ? { onOctokitCall } : {}),
    ...(reader
      ? {
          reader,
          line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
        }
      : {}),
  });
}
const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/tasks/:number/history", () => {
  it("編號不合法回 400", async () => {
    const app = make(createSeedSource(seedDir));
    expect((await get(app, "/api/tasks/abc/history")).status).toBe(400);
    expect((await get(app, "/api/tasks/1.5/history")).status).toBe(400);
  });

  it("找不到回 404；沒有 reader 也是 404", async () => {
    expect((await get(make(createSeedSource(seedDir)), "/api/tasks/99999999/history")).status).toBe(404);
    expect((await get(make(), "/api/tasks/2381/history")).status).toBe(404);
  });

  it("請求過程只讀：沒有任何寫入的 GitHub 呼叫", async () => {
    const calls: string[] = [];
    const inner = createSeedSource(seedDir);
    const spy = new Proxy(inner, {
      get(t, k) {
        const v = (t as unknown as Record<string, unknown>)[k as string];
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => (calls.push(String(k)), (v as (...x: unknown[]) => unknown).apply(t, a));
      },
    });
    let octokit = 0;
    const res = await get(make(spy, () => octokit++), "/api/tasks/2381/history");
    expect(res.status).toBe(200);
    expect(octokit).toBe(0);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => /^(get|list|read)/.test(c) === false)).toEqual([]);
    expect((await app405(make(createSeedSource(seedDir)))).status).not.toBe(200);
  });

  it("請求預算：開頁加三次重讀，讀來源的次數不超過上限；開頁沒有讀任何 job 的 log；跑完的 CI 的 job 只讀一次", async () => {
    const counts = new Map<string, number>();
    const inner = createSeedSource(seedDir);
    const spy = new Proxy(inner, {
      get(t, k) {
        const v = (t as unknown as Record<string, unknown>)[k as string];
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => (counts.set(String(k), (counts.get(String(k)) ?? 0) + 1), (v as (...x: unknown[]) => unknown).apply(t, a));
      },
    });
    const app = make(spy);
    for (let i = 0; i < 4; i++) expect((await get(app, "/api/tasks/2381/history")).status).toBe(200);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    // 寫死的上限：超過就是有人在 /history 裡多讀了東西。
    expect(total).toBeLessThanOrEqual(BUDGET_READS);
    expect(counts.get("getJobLog") ?? 0).toBe(0);
    expect(counts.get("listCiRuns")).toBe(4);
    expect(counts.get("listCiJobs")).toBe(1);
    expect(counts.get("listPullCommits")).toBe(4);
  });

  it("初始資料 #2381：六種來源都有（上線只讀本機狀態檔，預覽沒有）、新到舊、同一天超過 20 列、有失敗的一輪", async () => {
    const res = await get(make(createSeedSource(seedDir)), "/api/tasks/2381/history");
    const body = (await res.json()) as HistoryResponse;
    expect(body.failed).toEqual([]);
    for (const s of HISTORY_SOURCES.filter((x) => x !== "ship")) expect(body.entries.some((e) => e.source === s), s).toBe(true);
    expect(body.entries.every((e) => e.parts.length > 0)).toBe(true);
    const times = body.entries.map((e) => Date.parse(e.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const perDay = new Map<string, number>();
    for (const e of body.entries) perDay.set(e.at.slice(0, 10), (perDay.get(e.at.slice(0, 10)) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBeGreaterThan(20);
    expect(body.entries.some((e) => e.source === "run" && e.text.includes("失敗"))).toBe(true);
    // 停手留言只進 dispatch，不在 status 重複。
    expect(body.entries.filter((e) => e.text.includes("autopilot 沒有合併"))).toEqual([]);
  });
});

function app405(app: ReturnType<typeof make>) {
  return app.request("/api/tasks/2381/history", { method: "POST", headers: { Host: HOST } });
}
