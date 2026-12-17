import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerUsageTimelineRoutes } from "./usage-timeline.ts";
import { registerUsageWhereRoutes } from "./usage-where.ts";

const NOW = Date.parse("2026-12-04T12:00:00Z");
let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "usage-slow-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function sleeper() {
  const calls: number[] = [];
  return { calls, sleep: async (ms: number) => void calls.push(ms) };
}

function whereApp(source: "seed" | "github", sleep: (ms: number) => Promise<void>) {
  const app = new Hono();
  registerUsageWhereRoutes(app, { source, now: () => new Date(NOW).toISOString(), dirs: { traceDir: root }, sleep });
  return app;
}

function timelineApp(source: "seed" | "github", sleep: (ms: number) => Promise<void>) {
  const app = new Hono();
  registerUsageTimelineRoutes(app, { source, now: () => new Date(NOW).toISOString(), dirs: { traceDir: root }, sleep });
  return app;
}

describe("seed-where=slow", () => {
  it("seed 模式帶 slow：sleep 被叫一次，3000 毫秒", async () => {
    const s = sleeper();
    const res = await whereApp("seed", s.sleep).request("/api/usage/where?seed-where=slow");
    expect(res.status).toBe(200);
    expect(s.calls).toEqual([3000]);
  });
  it("沒帶、或 github 模式帶參數：不被叫", async () => {
    const s = sleeper();
    await whereApp("seed", s.sleep).request("/api/usage/where");
    await whereApp("seed", s.sleep).request("/api/usage/where?seed-where=extreme");
    await whereApp("github", s.sleep).request("/api/usage/where?seed-where=slow");
    expect(s.calls).toEqual([]);
  });
  it("slow 與 extreme 並用：兩個都生效", async () => {
    const s = sleeper();
    const res = await whereApp("seed", s.sleep).request("/api/usage/where?seed-where=slow,extreme");
    expect(res.status).toBe(200);
    expect(s.calls).toEqual([3000]);
  });
  it("fail 與 slow 並用：照樣等 3 秒再回失敗", async () => {
    const s = sleeper();
    const res = await whereApp("seed", s.sleep).request("/api/usage/where?seed-where=fail,slow");
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    expect(s.calls).toEqual([3000]);
  });
});

describe("seed-timeline=slow", () => {
  it("seed 模式帶 slow：sleep 被叫一次，3000 毫秒", async () => {
    const s = sleeper();
    const res = await timelineApp("seed", s.sleep).request("/api/usage/timeline?seed-timeline=slow");
    expect(res.status).toBe(200);
    expect(s.calls).toEqual([3000]);
  });
  it("沒帶、或 github 模式帶參數：不被叫", async () => {
    const s = sleeper();
    await timelineApp("seed", s.sleep).request("/api/usage/timeline");
    await timelineApp("github", s.sleep).request("/api/usage/timeline?seed-timeline=slow");
    expect(s.calls).toEqual([]);
  });
  it("slow 與 extreme 並用：兩個都生效", async () => {
    const s = sleeper();
    const res = await timelineApp("seed", s.sleep).request("/api/usage/timeline?seed-timeline=slow,extreme");
    expect(res.status).toBe(200);
    expect(s.calls).toEqual([3000]);
  });
});
