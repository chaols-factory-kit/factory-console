import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PageLoadEvent, WeeklyResponse, WhereResponse } from "../../shared/model.ts";
import { createFsCache } from "../local/fs-cache.ts";
import { SIM_PAGE_FAIL } from "./stream-load.ts";
import { registerUsageWeeklyRoutes, type WeeklyDirs } from "./usage-weekly.ts";
import { registerUsageWhereRoutes } from "./usage-where.ts";

// 用量每週與在哪的 /load。見 specs/loading-screen-slow-pages/design.md 6.4。

const NOW = Date.parse("2026-12-11T12:00:00Z");
const DAY = 86_400_000;

let root: string;
let traces: string;
let seq = 0;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "usage-load-route-"));
  traces = join(root, "traces");
  mkdirSync(traces);
  seq = 0;
  for (let i = 0; i < 6; i++) writeTrace(`r${i}.json`, NOW - 2 * DAY + i * 3_600_000);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function writeTrace(name: string, at: number): void {
  seq += 1;
  const attributes = [
    { key: "llm.token_count.total", value: { intValue: "100" } },
    { key: "fac.task", value: { intValue: String(100 + seq) } },
    { key: "fac.skill", value: { stringValue: "fac-implement" } },
  ];
  const span = {
    spanId: `s${seq}`,
    startTimeUnixNano: String(BigInt(at) * 1_000_000n),
    endTimeUnixNano: String(BigInt(at + 60_000) * 1_000_000n),
    attributes,
  };
  writeFileSync(join(traces, name), JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [span] }] }] }));
}

const weeklyDirs = (): WeeklyDirs => ({ traceDir: traces, localPath: root });

function build(source: "github" | "seed", dirs: WeeklyDirs | undefined, cache?: ReturnType<typeof createFsCache>): Hono {
  const app = new Hono();
  const common = { source, now: () => new Date(NOW).toISOString(), ...(cache ? { cache } : {}) };
  registerUsageWeeklyRoutes(app, { ...common, ...(dirs ? { dirs } : {}), runGit: () => "" });
  registerUsageWhereRoutes(app, { ...common, ...(dirs ? { dirs: { traceDir: dirs.traceDir } } : {}) });
  return app;
}

async function events<T>(app: Hono, path: string): Promise<PageLoadEvent<T>[]> {
  const res = await app.request(path);
  expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as PageLoadEvent<T>);
}

const resultOf = <T>(ev: PageLoadEvent<T>[]): T => {
  const r = ev.filter((e) => e.type === "result");
  expect(r).toHaveLength(1);
  expect(ev.at(-1)).toBe(r[0]);
  return (r[0] as { body: T }).body;
};

describe("GET /api/usage/weekly/load", () => {
  it("traces 完成後 weekly 才開始；count 是 1／3、2／3、3／3；結尾恰一行 result", async () => {
    const ev = await events<WeeklyResponse>(build("github", weeklyDirs()), "/api/usage/weekly/load");
    const doneTraces = ev.findIndex((e) => e.type === "done" && e.key === "traces");
    const runWeekly = ev.findIndex((e) => e.type === "run" && e.key === "weekly");
    expect(doneTraces).toBeGreaterThanOrEqual(0);
    expect(runWeekly).toBeGreaterThan(doneTraces);
    const counts = ev.filter((e) => e.type === "count" && e.key === "weekly").map((e) => (e as { done: number; total: number }));
    expect(counts.map((c) => [c.done, c.total])).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(ev.filter((e) => e.type === "fail")).toHaveLength(0);
    resultOf(ev);
  });

  it("result.body 與 GET /api/usage/weekly 逐欄相等", async () => {
    const app = build("github", weeklyDirs());
    const body = resultOf(await events<WeeklyResponse>(app, "/api/usage/weekly/load"));
    const plain = (await (await app.request("/api/usage/weekly")).json()) as WeeklyResponse;
    expect(body).toEqual(plain);
    expect(body.upgrade.ok || body.better.ok || body.focus.ok).toBe(true);
  });

  it("seed 模式走 seedBody，與原路由同一份", async () => {
    const seedFile = join(root, "weekly.json");
    const doc = { default: { now: "x", week: { from: "a", to: "b" }, prev: { from: "c", to: "a" }, upgrade: { ok: false }, better: { ok: false }, focus: { ok: false } } };
    writeFileSync(seedFile, JSON.stringify(doc));
    const app = build("seed", { ...weeklyDirs(), seedFile });
    const body = resultOf(await events<WeeklyResponse>(app, "/api/usage/weekly/load"));
    expect(body).toEqual(doc.default);
    expect(body).toEqual(await (await app.request("/api/usage/weekly")).json());
  });

  it("讀不到目錄：沒有 fail，result 是與原路由相同的 ok: false 形狀", async () => {
    const app = build("github", { ...weeklyDirs(), traceDir: join(root, "nope") });
    const ev = await events<WeeklyResponse>(app, "/api/usage/weekly/load");
    expect(ev.filter((e) => e.type === "fail")).toHaveLength(0);
    const body = resultOf(ev);
    expect(body.upgrade).toEqual({ ok: false });
    expect(body).toEqual(await (await app.request("/api/usage/weekly")).json());
  });

  it("沒給 dirs 也一樣是結果不是 fail", async () => {
    const ev = await events<WeeklyResponse>(build("github", undefined), "/api/usage/weekly/load");
    expect(ev.filter((e) => e.type === "fail")).toHaveLength(0);
    expect(resultOf(ev).focus).toEqual({ ok: false });
  });

  it("seed-page-fail=traces、weekly 各自生效；GitHub 模式不看這個參數", async () => {
    const seedFile = join(root, "weekly.json");
    writeFileSync(seedFile, JSON.stringify({ default: {} }));
    const seedApp = build("seed", { ...weeklyDirs(), seedFile });
    for (const key of ["traces", "weekly"]) {
      const ev = await events(seedApp, `/api/usage/weekly/load?seed-page-fail=${key}`);
      const fails = ev.filter((e) => e.type === "fail");
      expect(fails).toEqual([{ type: "fail", key, reason: SIM_PAGE_FAIL }]);
      expect(ev.at(-1)).toBe(fails[0]);
    }
    const gh = await events(build("github", weeklyDirs()), "/api/usage/weekly/load?seed-page-fail=traces");
    expect(gh.some((e) => e.type === "fail")).toBe(false);
  });

  it("請求預算：動作紀錄目錄至多讀一次", async () => {
    let reads = 0;
    const cache = createFsCache({
      fs: {
        readdirSync: ((p: string, ...rest: unknown[]) => {
          if (String(p).endsWith("traces")) reads += 1;
          return (readdirSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readdirSync,
      },
    });
    const ev = await events(build("github", weeklyDirs(), cache), "/api/usage/weekly/load");
    resultOf(ev);
    expect(reads).toBe(1);
  });
});

describe("GET /api/usage/where/load", () => {
  it("只有 run、done 與 result", async () => {
    const ev = await events<WhereResponse>(build("github", weeklyDirs()), "/api/usage/where/load");
    expect(ev.map((e) => e.type)).toEqual(["run", "done", "result"]);
    expect(resultOf(ev).ok).toBe(true);
  });

  it("result.body 與 GET /api/usage/where 逐欄相等，?range= 照放行", async () => {
    const app = build("github", weeklyDirs());
    for (const range of ["24h", "7d", "all"]) {
      const body = resultOf(await events<WhereResponse>(app, `/api/usage/where/load?range=${range}`));
      expect(body.range).toBe(range);
      expect(body).toEqual(await (await app.request(`/api/usage/where?range=${range}`)).json());
    }
  });

  it("seed-where 各值與原路由一致", async () => {
    const app = build("seed", weeklyDirs());
    for (const v of ["empty", "fail", "no-monitor"]) {
      const body = resultOf(await events<WhereResponse>(app, `/api/usage/where/load?seed-where=${v}`));
      expect(body).toEqual(await (await app.request(`/api/usage/where?seed-where=${v}`)).json());
    }
  });

  it("讀不到目錄：沒有 fail，result 是 ok: false 的空殼", async () => {
    const app = build("github", { ...weeklyDirs(), traceDir: join(root, "nope") });
    const ev = await events<WhereResponse>(app, "/api/usage/where/load");
    expect(ev.some((e) => e.type === "fail")).toBe(false);
    const body = resultOf(ev);
    expect(body.ok).toBe(false);
    expect(body).toEqual(await (await app.request("/api/usage/where")).json());
  });

  it("seed-page-fail=traces 送 fail；GitHub 模式不看", async () => {
    const ev = await events(build("seed", weeklyDirs()), "/api/usage/where/load?seed-page-fail=traces");
    expect(ev.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "traces", reason: SIM_PAGE_FAIL }]);
    const gh = await events(build("github", weeklyDirs()), "/api/usage/where/load?seed-page-fail=traces");
    expect(gh.some((e) => e.type === "fail")).toBe(false);
  });

  it("請求預算：動作紀錄目錄至多讀一次", async () => {
    let reads = 0;
    const cache = createFsCache({
      fs: {
        readdirSync: ((p: string, ...rest: unknown[]) => {
          if (String(p).endsWith("traces")) reads += 1;
          return (readdirSync as (...a: unknown[]) => unknown)(p, ...rest);
        }) as typeof readdirSync,
      },
    });
    resultOf(await events(build("github", weeklyDirs(), cache), "/api/usage/where/load"));
    expect(reads).toBe(1);
  });
});
