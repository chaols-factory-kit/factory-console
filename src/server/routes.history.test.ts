import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error 腳本是 .mjs，沒有型別宣告
import { realDeps, runOnce } from "../../scripts/auto-update/run.mjs";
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

describe("GET /api/tasks/:number/history 的上線狀態檔", () => {
  const SHA = "986835cb".padEnd(40, "0");
  const made: string[] = [];
  afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

  // 一座只有 .factory/ 的工廠目錄。github 模式才讀狀態檔。
  function factory() {
    const dir = mkdtempSync(join(tmpdir(), "history-deploy-"));
    made.push(dir);
    mkdirSync(join(dir, ".factory", "deploy"), { recursive: true });
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      reader: createSeedSource(seedDir),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      runs: { runsDir: join(dir, ".factory", "runs"), traceDir: join(dir, ".factory", "traces") },
      hasCredential: () => true,
      webRoot: "/nonexistent",
    });
    const read = async () => (await (await get(app, "/api/tasks/2381/history")).json()) as HistoryResponse;
    return { dir, status: join(dir, ".factory", "deploy", "status.json"), read };
  }
  const ship = (body: HistoryResponse) => ({
    failed: body.failed.filter((f) => f.source === "ship"),
    entries: body.entries.filter((e) => e.source === "ship"),
  });

  // 狀態檔由更新程序自己寫：它改了欄位，這一條就紅。
  async function writeByUpdater(dir: string) {
    const config = { root: "/r", factory: dir };
    await runOnce({
      config,
      deps: {
        fs: {
          list: async () => [],
          readlink: async () => `/r/releases/${SHA}`,
          read: async () => null,
          remove: async () => {},
          writeStatus: realDeps(config).fs.writeStatus,
        },
        git: { worktreePrune: async () => {}, fetch: async () => {}, revParse: async () => `${SHA}\n` },
        now: () => new Date("2026-12-29T16:13:45.953Z"),
        log: () => {},
      },
    });
  }

  it("更新程序寫的狀態檔讀得到；看不出帶了哪幾筆任務，不列上線那一列", async () => {
    const f = factory();
    await writeByUpdater(f.dir);
    expect(JSON.parse(readFileSync(f.status, "utf8"))).toMatchObject({ commit: SHA, result: "ok" });
    expect(ship(await f.read())).toEqual({ failed: [], entries: [] });
  });

  it("沒有狀態檔：不寫讀不到，也沒有上線那一列", async () => {
    expect(ship(await factory().read())).toEqual({ failed: [], entries: [] });
  });

  it.each([
    ["不是 JSON", "{"],
    ["是 null", "null"],
    ["缺時間", JSON.stringify({ commit: SHA, result: "ok", tried: SHA })],
    ["缺結果", JSON.stringify({ commit: SHA, tried: SHA, at: "2026-12-29T16:13:45.953Z" })],
    ["缺版本", JSON.stringify({ result: "ok", tried: SHA, at: "2026-12-29T16:13:45.953Z" })],
  ])("狀態檔壞掉（%s）：寫出讀不到與原因", async (_, text) => {
    const f = factory();
    writeFileSync(f.status, text);
    expect(ship(await f.read())).toEqual({ failed: [{ source: "ship", reason: "上線狀態檔格式不對" }], entries: [] });
  });
});

function app405(app: ReturnType<typeof make>) {
  return app.request("/api/tasks/2381/history", { method: "POST", headers: { Host: HOST } });
}
