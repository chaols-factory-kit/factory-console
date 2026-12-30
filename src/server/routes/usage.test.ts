import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import type { UsageResponse } from "../../shared/model.ts";
import { createFsCache } from "../local/fs-cache.ts";
import { createQuotaOctokit, createQuotaTracker, type QuotaTracker } from "../source/quota.ts";
import { registerUsageRoutes, type UsageRouteOptions } from "./usage.ts";

const NOW = "2026-12-04T12:00:00.000Z";
const NOW_MS = Date.parse(NOW);
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "usage-route-"));
  mkdirSync(join(dir, "traces"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const p = (name: string) => join(dir, name);
const put = (name: string, v: unknown) => writeFileSync(p(name), typeof v === "string" ? v : JSON.stringify(v));

function root(id: string, start: Date, cost: unknown, tokens: unknown): unknown {
  return {
    resourceSpans: [
      {
        scopeSpans: [
          {
            spans: [
              {
                spanId: id,
                startTimeUnixNano: String(BigInt(start.getTime()) * 1_000_000n),
                attributes: [
                  { key: "llm.cost.total", value: { doubleValue: cost } },
                  { key: "llm.token_count.total", value: { intValue: tokens } },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function opts(over: Partial<UsageRouteOptions> = {}): UsageRouteOptions {
  return {
    source: "github",
    now: () => NOW,
    dirs: {
      runningFile: p("dispatch-running.json"),
      outcomeFile: p("dispatch-outcome.json"),
      traceDir: p("traces"),
      configFile: p("factory.json"),
      seedUsageFile: p("usage.json"),
    },
    ...over,
  };
}

function appOf(o: UsageRouteOptions): Hono {
  const app = new Hono();
  registerUsageRoutes(app, o);
  return app;
}

async function get(app: Hono, path = "/api/usage"): Promise<{ res: Response; body: UsageResponse }> {
  const res = await app.request(path);
  return { res, body: (await res.json()) as UsageResponse };
}

const tracker = (over: Partial<QuotaTracker> = {}): QuotaTracker => ({
  observe: () => {},
  current: () => null,
  snapshot: () => ({ rest: { state: "none" }, graphql: { state: "none" } }),
  ...over,
});

describe("GET /api/usage 每塊獨立", () => {
  it("一塊的來源丟錯：那一塊 ok: false，其他三塊照回，HTTP 200", async () => {
    put("factory.json", { dispatch: { parallel: 4 } });
    put("dispatch-running.json", { "7": { skill: "fac-implement", started: "2026-12-04T11:00:00Z" } });
    const boom = () => {
      throw new Error("壞了");
    };
    const cases: [keyof UsageResponse, UsageRouteOptions][] = [
      ["cooldown", opts({ tracker: tracker(), deps: { readCooldown: boom } })],
      ["workers", opts({ tracker: tracker(), deps: { readWorkers: boom } })],
      ["claude", opts({ tracker: tracker(), deps: { readClaude: boom } })],
      ["quota", opts({ tracker: tracker({ snapshot: boom }) })],
    ];
    for (const [block, o] of cases) {
      const { res, body } = await get(appOf(o));
      expect(res.status).toBe(200);
      if (block === "quota") {
        expect(body.quota).toEqual({ rest: { state: "failed" }, graphql: { state: "failed" } });
      } else {
        expect(body[block]).toMatchObject({ ok: false });
      }
      for (const other of ["cooldown", "workers", "quota", "claude"] as const) {
        if (other === block) continue;
        if (other === "quota") expect(body.quota.rest.state).toBe("none");
        else expect(body[other]).toMatchObject({ ok: true });
      }
    }
  });

  it("沒有追蹤器：額度兩條都是 none", async () => {
    const { body } = await get(appOf(opts()));
    expect(body.quota).toEqual({ rest: { state: "none" }, graphql: { state: "none" } });
  });

  it("追蹤器的 snapshot 原樣回", async () => {
    const snap = {
      rest: { state: "ok", remaining: 4000, limit: 5000, reset_at: "2026-12-04T13:00:00.000Z" },
      graphql: { state: "none" },
    } as const;
    const { body } = await get(appOf(opts({ tracker: tracker({ snapshot: () => snap }) })));
    expect(body.quota).toEqual(snap);
  });

  it("工人與金額：正常讀得到", async () => {
    put("dispatch-running.json", { "7": { skill: "fac-implement", started: "2026-12-04T11:00:00Z" } });
    writeFileSync(
      join(dir, "traces", "a.json"),
      JSON.stringify(root("a", new Date(2026, 11, 4, 8, 0, 0), 1.5, 100)),
    );
    const { body } = await get(appOf(opts()));
    expect(body.workers.runs).toEqual([{ task: 7, station: "實作", started_at: "2026-12-04T11:00:00.000Z" }]);
    expect(body.claude.ok).toBe(true);
    expect(body.claude.today).toEqual({ cost: 1.5, tokens: 100 });
  });

  it("冷卻：撞到 3 分鐘前，上限 15 → 還要 12 分鐘", async () => {
    put("factory.json", { dispatch: { parallel: 4, limit_cooldown_minutes: 15 } });
    put("dispatch-outcome.json", { "5": { result: "limit", at: "2026-12-04T11:57:00Z" } });
    const { body } = await get(appOf(opts()));
    expect(body.cooldown).toEqual({ ok: true, minutes_left: 12 });
  });

  it("冷卻的來源檔壞掉：ok: false，不當成沒冷卻", async () => {
    put("dispatch-outcome.json", "{壞");
    const { body } = await get(appOf(opts()));
    expect(body.cooldown.ok).toBe(false);
  });
});

describe("workers.limit", () => {
  it("parallel 是 4 → 回總數 5", async () => {
    put("factory.json", { dispatch: { parallel: 4 } });
    const { body } = await get(appOf(opts()));
    expect(body.workers.limit).toBe(5);
  });

  it.each([[0], [-1], [2.5], ["4"], [null]])("parallel 是 %j → null", async (v) => {
    put("factory.json", { dispatch: { parallel: v } });
    const { body } = await get(appOf(opts()));
    expect(body.workers.limit).toBeNull();
  });

  it("factory.json 不在或壞掉 → null", async () => {
    expect((await get(appOf(opts()))).body.workers.limit).toBeNull();
    put("factory.json", "{壞");
    expect((await get(appOf(opts()))).body.workers.limit).toBeNull();
  });

  it("/api/standing/runs 的 max 跟 workers.limit 是同一個總數", async () => {
    put("factory.json", { dispatch: { parallel: 4 } });
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      hasCredential: () => true,
      webRoot: "/nonexistent",
      standing: { runningFile: p("dispatch-running.json"), traceDir: p("traces"), configFile: p("factory.json") },
    });
    const res = await app.request("/api/standing/runs", { headers: { Host: HOST } });
    expect(((await res.json()) as { max: number }).max).toBe(5);
  });
});

describe("回應的形狀與方法", () => {
  it("Cache-Control: no-store", async () => {
    const { res } = await get(appOf(opts()));
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("字串值沒有 / 開頭的路徑，也不含目錄", async () => {
    put("factory.json", { dispatch: { parallel: 4 } });
    put("dispatch-running.json", { "7": { skill: "fac-implement", started: "2026-12-04T11:00:00Z" } });
    const { body } = await get(appOf(opts({ tracker: tracker() })));
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") strings.push(v);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(body);
    expect(strings.length).toBeGreaterThan(0);
    for (const s of strings) {
      expect(s.startsWith("/")).toBe(false);
      expect(s).not.toContain(dir);
    }
  });

  it("POST 回 404 或 405", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      hasCredential: () => true,
      webRoot: "/nonexistent",
      usage: opts().dirs,
    });
    const res = await app.request("/api/usage", {
      method: "POST",
      headers: { Host: HOST, Origin: `http://${HOST}`, "Content-Type": "application/json" },
      body: "{}",
    });
    expect([404, 405]).toContain(res.status);
  });

  it("createApp 掛上 GET /api/usage", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      hasCredential: () => true,
      webRoot: "/nonexistent",
      usage: opts().dirs,
    });
    const res = await app.request("/api/usage", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as UsageResponse).cooldown.ok).toBe(true);
  });
});

describe("seed 情境", () => {
  const seedUsage = {
    quota: {
      rest: { remaining: 4000, limit: 5000, reset_in_min: 30 },
      graphql: { remaining: 4900, limit: 5000, reset_in_min: 40 },
    },
    cooldown_hit_minutes_ago: 3,
    many_workers: Array.from({ length: 12 }, (_, i) => ({
      task: 100 + i,
      station: "實作",
      started_at: "2026-12-04T11:00:00.000Z",
    })),
  };
  const seedOpts = () => opts({ source: "seed" });
  const seedGet = (q: string, o = seedOpts()) => get(appOf(o), `/api/usage${q}`);

  beforeEach(() => {
    put("usage.json", seedUsage);
    put("factory.json", { dispatch: { parallel: 4, limit_cooldown_minutes: 15 } });
    put("dispatch-running.json", { "7": { skill: "fac-implement", started: "2026-12-04T11:00:00Z" } });
  });

  it("沒有參數：額度取自 seed/usage.json，沒有冷卻", async () => {
    const { body } = await seedGet("");
    expect(body.quota.rest).toEqual({
      state: "ok",
      remaining: 4000,
      limit: 5000,
      reset_at: new Date(NOW_MS + 30 * 60_000).toISOString(),
    });
    expect(body.quota.graphql).toMatchObject({ state: "ok", remaining: 4900 });
    expect(body.cooldown).toEqual({ ok: true, minutes_left: 0 });
    expect(body.workers.runs).toHaveLength(1);
  });

  it("cooldown：3 分鐘前撞到、上限 15 → 12", async () => {
    expect((await seedGet("?seed-usage=cooldown")).body.cooldown).toEqual({ ok: true, minutes_left: 12 });
  });

  it("no-workers：runs 空", async () => {
    const { body } = await seedGet("?seed-usage=no-workers");
    expect(body.workers).toMatchObject({ ok: true, runs: [], limit: 5 });
  });

  it("many-workers：換成 many_workers 的 12 筆", async () => {
    const { body } = await seedGet("?seed-usage=many-workers");
    expect(body.workers.ok).toBe(true);
    expect(body.workers.runs).toHaveLength(12);
    expect(body.workers.runs[0]).toEqual({ task: 100, station: "實作", started_at: "2026-12-04T11:00:00.000Z" });
  });

  it("quota-low：REST 剩 312；quota-out：REST 剩 0；GraphQL 不動", async () => {
    const low = (await seedGet("?seed-usage=quota-low")).body.quota;
    expect(low.rest).toMatchObject({ state: "ok", remaining: 312, limit: 5000 });
    expect(low.graphql).toMatchObject({ remaining: 4900 });
    const out = (await seedGet("?seed-usage=quota-out")).body.quota;
    expect(out.rest).toMatchObject({ state: "ok", remaining: 0 });
  });

  it.each([
    ["fail-workers", "workers"],
    ["fail-cooldown", "cooldown"],
    ["fail-claude", "claude"],
  ] as const)("%s：%s 那一塊 ok: false，其他照回", async (value, block) => {
    const { res, body } = await seedGet(`?seed-usage=${value}`);
    expect(res.status).toBe(200);
    expect(body[block].ok).toBe(false);
    for (const other of ["cooldown", "workers", "claude"] as const) {
      if (other !== block) expect(body[other].ok).toBe(true);
    }
    expect(body.quota.rest.state).toBe("ok");
  });

  it("fail-quota：兩條都 failed", async () => {
    const { body } = await seedGet("?seed-usage=fail-quota");
    expect(body.quota).toEqual({ rest: { state: "failed" }, graphql: { state: "failed" } });
  });

  it("可用逗號接多個", async () => {
    const { body } = await seedGet("?seed-usage=cooldown,no-workers,quota-low");
    expect(body.cooldown.minutes_left).toBe(12);
    expect(body.workers.runs).toEqual([]);
    expect(body.quota.rest).toMatchObject({ remaining: 312 });
  });

  it("不認得的值被丟掉，認得的照做", async () => {
    const plain = (await seedGet("")).body;
    expect((await seedGet("?seed-usage=bogus,../x,COOLDOWN")).body).toEqual(plain);
    expect((await seedGet("?seed-usage=bogus,cooldown")).body.cooldown.minutes_left).toBe(12);
  });

  it("seed/usage.json 不在：仍回 200，空狀態", async () => {
    rmSync(p("usage.json"));
    const { res, body } = await seedGet("?seed-usage=cooldown,many-workers,quota-low");
    expect(res.status).toBe(200);
    expect(body.quota).toEqual({ rest: { state: "none" }, graphql: { state: "none" } });
    expect(body.cooldown).toEqual({ ok: true, minutes_left: 0 });
    expect(body.workers.runs).toEqual([]);
  });

  it("seed/usage.json 壞掉：仍回 200，空狀態", async () => {
    put("usage.json", "{壞");
    const { res, body } = await seedGet("?seed-usage=cooldown");
    expect(res.status).toBe(200);
    expect(body.quota.rest.state).toBe("none");
    expect(body.cooldown.minutes_left).toBe(0);
  });

  it("github 模式帶 ?seed-usage=cooldown 的回應與不帶的相同", async () => {
    const o = opts({ source: "github", tracker: tracker() });
    const plain = (await get(appOf(o))).body;
    const withParam = (await get(appOf(o), "/api/usage?seed-usage=cooldown,many-workers,quota-out,fail-claude")).body;
    expect(withParam).toEqual(plain);
  });
});

describe("請求預算（Req 4.8、5.11）", () => {
  it("60 秒、每 30 秒一次、目錄沒變：每個動作紀錄檔 readFileSync ≤ 1、readdirSync ≤ 呼叫次數、octokit 0 次", async () => {
    const FILES = 6;
    for (let i = 0; i < FILES; i++) {
      writeFileSync(
        join(dir, "traces", `t${i}.json`),
        JSON.stringify(root(`s${i}`, new Date(2026, 11, 4 - (i % 3), 8, 0, 0), 1, 10)),
      );
    }
    const reads = new Map<string, number>();
    let readdirs = 0;
    const cache = createFsCache({
      fs: {
        readFileSync: ((path: string, ...rest: unknown[]) => {
          reads.set(String(path), (reads.get(String(path)) ?? 0) + 1);
          return (readFileSync as (...a: unknown[]) => unknown)(path, ...rest);
        }) as typeof readFileSync,
        readdirSync: ((...a: Parameters<typeof readdirSync>) => {
          readdirs += 1;
          return (readdirSync as (...x: unknown[]) => unknown)(...a);
        }) as typeof readdirSync,
        statSync,
        lstatSync,
      },
    });

    let octokitCalls = 0;
    const inner = {
      request: async () => {
        octokitCalls += 1;
        return { headers: {}, data: {} };
      },
    };
    const t = createQuotaTracker(() => NOW_MS);
    createQuotaOctokit(inner as never, t); // 組好，但路由沒有任何路徑會叫它

    const app = appOf(opts({ tracker: t, cache }));
    const CALLS = 3; // 0 秒、30 秒、60 秒
    for (let i = 0; i < CALLS; i++) {
      const { res, body } = await get(app);
      expect(res.status).toBe(200);
      expect(body.claude.ok).toBe(true);
    }

    const traceReads = [...reads.entries()].filter(([k]) => k.startsWith(join(dir, "traces")));
    expect(traceReads).toHaveLength(FILES);
    for (const [, n] of traceReads) expect(n).toBeLessThanOrEqual(1);
    expect(readdirs).toBeLessThanOrEqual(CALLS);
    expect(octokitCalls).toBe(0);
  });
});
