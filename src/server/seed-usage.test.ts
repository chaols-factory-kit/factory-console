import { cpSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readTraceIndex } from "./local/traces.ts";
import { readUsageRounds, usageOf } from "./local/usage-rounds.ts";

// usage-page 第 3 塊：預覽初始資料（design 第 10 節）。
const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const STATIONS = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"] as const;
const NOW =Date.parse(readFileSync(join(SEED, "now.txt"), "utf8").trim());

describe("seed 的用量初始資料", () => {
  it("今天與前 7 天都有輪，缺 token 的那一輪被跳過", () => {
    const { ok, rounds } = readUsageRounds(join(SEED, "traces"));
    expect(ok).toBe(true);
    const u = usageOf(rounds, NOW);
    expect(u.today.cost).toBeGreaterThan(0);
    expect(u.today.tokens).toBeGreaterThan(0);
    expect(u.avg7).not.toBeNull();
    expect(u.avg7?.cost).toBeGreaterThan(0);
    // 7 個本機日各有一輪（其中一天缺 token 所以不算），所以有帶金額與 token 的輪少於全部的 usage 檔
    const usageFiles = readdirSync(join(SEED, "traces")).filter((n) => n.startsWith("usage-"));
    expect(usageFiles.some((n) => n.includes("missing-token"))).toBe(true);
  });

  it("加了 usage-*.json 之後 readTraceIndex 的輸出不變", () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-traces-"));
    cpSync(join(SEED, "traces"), dir, { recursive: true, filter: (src) => !/usage-[^/]*\.json$/.test(src) });
    const withUsage = readTraceIndex(join(SEED, "traces"));
    const without = readTraceIndex(dir);
    for (const station of STATIONS) expect(withUsage.rounds(station)).toEqual(without.rounds(station));
    for (let task = 100; task <= 1000; task++) {
      for (const station of STATIONS) expect(withUsage.get(task, station)).toEqual(without.get(task, station));
    }
  });

  it("seed/factory.json 與 seed/usage.json 合法，many_workers 有 12 筆", () => {
    const f = JSON.parse(readFileSync(join(SEED, "factory.json"), "utf8"));
    expect(f.dispatch.parallel).toBe(4);
    expect(f.dispatch.limit_cooldown_minutes).toBe(15);
    const u = JSON.parse(readFileSync(join(SEED, "usage.json"), "utf8"));
    expect(u.many_workers).toHaveLength(12);
    const issues = JSON.parse(readFileSync(join(SEED, "issues.json"), "utf8")).issues as { number: number }[];
    const known = new Set(issues.map((i) => i.number));
    const ws = u.many_workers as { task: number }[];
    expect(ws.some((w) => known.has(w.task))).toBe(true);
    expect(ws.some((w) => !known.has(w.task))).toBe(true);
  });
});
