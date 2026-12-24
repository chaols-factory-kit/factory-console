import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createCiCache } from "../history/cache.ts";
import type { ReadSource } from "../source/types.ts";
import { FAILURE_LINES_MAX, failureLines, registerCiLogRoutes } from "./ci-log.ts";

function make(getJobLog?: (id: number) => Promise<string>): { app: Hono; calls: number[] } {
  const calls: number[] = [];
  const reader = getJobLog ? ({ getJobLog: async (id: number) => (calls.push(id), getJobLog(id)) } as unknown as ReadSource) : ({} as ReadSource);
  const app = new Hono();
  registerCiLogRoutes(app, { reader, cache: createCiCache() });
  return { app, calls };
}

describe("failureLines", () => {
  it("只留總結行與 FAIL 那一行，去掉顏色碼與時間戳", () => {
    const log = ["2026-12-01T00:00:00.1Z setup", "2026-12-01T00:00:01Z \u001b[31m FAIL \u001b[0m src/a.test.ts", "noise", " Test Files  1 failed", "      Tests  2 failed"].join("\n");
    expect(failureLines(log)).toEqual([" FAIL  src/a.test.ts", " Test Files  1 failed", "      Tests  2 failed"]);
  });

  it("最多 40 行", () => {
    const log = Array.from({ length: 500 }, (_, i) => `FAIL case ${i}`).join("\n");
    expect(failureLines(log)).toHaveLength(FAILURE_LINES_MAX);
  });
});

describe("GET /api/ci/jobs/:id/failure", () => {
  it(":id 不是純數字回 400，而且沒有打來源", async () => {
    const { app, calls } = make(async () => "FAIL x");
    for (const bad of ["abc", "1.5", "-3", "1e3", "12a", "%20"]) {
      expect((await app.request(`/api/ci/jobs/${bad}/failure`)).status, bad).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("回的行數不超過 40；同一個 job 第二次不打來源", async () => {
    const { app, calls } = make(async () => Array.from({ length: 200 }, (_, i) => `FAIL ${i}`).join("\n"));
    const res = await app.request("/api/ci/jobs/42/failure");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lines: string[] };
    expect(body.lines.length).toBeLessThanOrEqual(40);
    await app.request("/api/ci/jobs/42/failure");
    expect(calls).toEqual([42]);
  });

  it("來源沒有這個方法回 404；讀失敗回 502 且不洩漏原因", async () => {
    expect((await make().app.request("/api/ci/jobs/1/failure")).status).toBe(404);
    const { app } = make(async () => {
      throw new Error("token ghp_secret");
    });
    const res = await app.request("/api/ci/jobs/1/failure");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("ghp_secret");
  });

  it("只有 GET", async () => {
    const { app } = make(async () => "FAIL");
    expect((await app.request("/api/ci/jobs/1/failure", { method: "POST" })).status).toBe(404);
  });
});
