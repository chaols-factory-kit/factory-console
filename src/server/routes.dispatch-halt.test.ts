import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { DispatchHalt, DispatchHaltResponse } from "../shared/dispatch-halt.ts";
import type { AppOptions } from "./app.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, haltFiles } from "./main.ts";
import { checkScenarios } from "./scenario-tasks.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { readSeedIssues } from "./source/seed-data.ts";

// GET /api/dispatch-halt（specs/dispatch-paused tasks 1.1、1.2）。

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const DIR = join(SEED, "dispatch-halt");
const HOST = "127.0.0.1:4870";
const NOW = readSeedNow(SEED);

// design B1 的情況清單：名稱 → [kind, 代號]。
const CASES: Record<string, [DispatchHalt["kind"], string?]> = {
  "code-changed": ["halted", "code-changed"],
  many: ["halted", "code-changed"],
  "no-running": ["halted", "code-changed"],
  "no-since": ["halted", "code-changed"],
  "usage-limit": ["halted", "usage-limit"],
  "docker-down": ["halted", "docker-down"],
  "github-quota": ["halted", "github-quota"],
  "github-down": ["halted", "github-down"],
  "network-down": ["halted", "network-down"],
  "max-starts": ["halted", "max-starts"],
  "github-app": ["halted", "github-app"],
  "off-default-branch": ["halted", "off-default-branch"],
  "unknown-code": ["halted", "zz-unknown"],
  silent: ["silent"],
  "silent-yesterday": ["silent"],
  unreadable: ["unreadable"],
  recover: ["halted", "code-changed"],
};

// 任何讀取來源的呼叫都記下來。這條路由不該碰它。
function spiedReader(calls: string[]): NonNullable<AppOptions["reader"]> {
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return new Proxy(built.reader!, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(key));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

function app(over: Partial<AppOptions> = {}, calls: string[] = [], withFiles = true) {
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return createConsoleApp({
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: spiedReader(calls),
    scopedReader: built.scopedReader!,
    seedDir: SEED,
    now: () => NOW,
    startedAt: NOW,
    ...(withFiles ? { haltFiles: haltFiles({ source: "seed", local_path: ROOT }, ROOT) } : {}),
    onOctokitCall: () => calls.push("octokit"),
    ...over,
  });
}

async function get(query = "", a = app()): Promise<DispatchHaltResponse> {
  const res = await a.request(`/api/dispatch-halt${query}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as DispatchHaltResponse;
}

const halted = async (name: string) => {
  const { halt } = await get(`?seed-halt=${name}`);
  if (halt?.kind !== "halted") throw new Error(`${name} 不是 halted：${JSON.stringify(halt)}`);
  return halt;
};
const minutesAgo = (m: number) => new Date(Date.parse(NOW) - m * 60_000).toISOString();

describe("路由只讀", () => {
  it("不碰讀取來源與 GitHub", async () => {
    const calls: string[] = [];
    const a = app({}, calls);
    await get("", a);
    for (const name of Object.keys(CASES)) await get(`?seed-halt=${name}&step=1`, a);
    expect(calls).toEqual([]);
  });

  it.each(["POST", "PUT", "DELETE"])("%s 沒有這條路由", async (method) => {
    const res = await app().request("/api/dispatch-halt", { method, headers: { Host: HOST, Origin: `http://${HOST}` } });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("沒給三個檔案路徑就沒有暫停", async () => {
    expect((await get("?seed-halt=docker-down", app({}, [], false))).halt).toBeNull();
  });
});

describe("main.ts 給的三個路徑", () => {
  it("seed 模式讀 seed/ 的同名檔案", () => {
    expect(haltFiles({ source: "seed", local_path: "/x" }, ROOT)).toEqual({
      waitingFile: join(SEED, "dispatch-waiting.json"),
      runningFile: join(SEED, "dispatch-running.json"),
      roundsFile: join(SEED, "dispatch-rounds.jsonl"),
    });
  });

  it("github 模式讀工廠的 .factory/", () => {
    const dir = join("/x", ".factory");
    expect(haltFiles({ source: "github", local_path: "/x" }, ROOT)).toEqual({
      waitingFile: join(dir, "dispatch-waiting.json"),
      runningFile: join(dir, "dispatch-running.json"),
      roundsFile: join(dir, "dispatch-rounds.jsonl"),
    });
  });
});

describe("預覽情境", () => {
  it("清單上的每一個名稱都有檔案，沒有多的", () => {
    expect(readdirSync(DIR).sort()).toEqual(Object.keys(CASES).map((n) => `${n}.json`).sort());
  });

  it.each(Object.entries(CASES))("%s", async (name, [kind, code]) => {
    const { now, halt } = await get(`?seed-halt=${name}&step=1`);
    expect(now).toBe(NOW);
    expect(halt?.kind).toBe(kind);
    expect(halt?.kind === "halted" ? halt.code : undefined).toBe(code);
  });

  it("不帶 seed-halt 回 null", async () => {
    expect((await get()).halt).toBeNull();
  });

  it("code-changed：23 分鐘，在跑 #9702 一筆", async () => {
    const h = await halted("code-changed");
    expect(h.since).toBe(minutesAgo(23));
    expect(h.running).toEqual([9702]);
  });

  it("many 很多筆；no-running 沒有編號；no-since 算不出時間", async () => {
    expect((await halted("many")).running.length).toBeGreaterThanOrEqual(5);
    expect((await halted("no-running")).running).toEqual([]);
    expect((await halted("no-since")).since).toBeNull();
  });

  it("no-since 以外的暫停都算得出時間", async () => {
    for (const [name, [kind]] of Object.entries(CASES)) {
      if (kind !== "halted" || name === "no-since") continue;
      expect((await halted(name)).since, name).not.toBeNull();
    }
  });

  it("情況裡的任務編號都在 seed/issues/", async () => {
    const numbers = new Set(readSeedIssues(SEED).map((i) => i.number));
    for (const [name, [kind]] of Object.entries(CASES)) {
      if (kind !== "halted") continue;
      for (const task of (await halted(name)).running) expect(numbers.has(task), `${name} #${task}`).toBe(true);
    }
  });

  it("unknown-code 原因很長", async () => {
    expect((await halted("unknown-code")).reason.length).toBeGreaterThan(80);
  });

  it("silent 是 20 分鐘前，silent-yesterday 是前一天", async () => {
    // last_at 照紀錄原樣回，不重新格式化。
    expect((await get("?seed-halt=silent")).halt).toEqual({ kind: "silent", last_at: "2026-12-04T11:40:00Z" });
    expect(Date.parse("2026-12-04T11:40:00Z")).toBe(Date.parse(minutesAgo(20)));
    const y = (await get("?seed-halt=silent-yesterday")).halt;
    expect(y?.kind === "silent" ? y.last_at.slice(0, 10) : "").toBe("2026-12-03");
  });

  it("recover：第 4 次讀取起恢復", async () => {
    for (const step of [1, 2, 3]) expect((await get(`?seed-halt=recover&step=${step}`)).halt?.kind).toBe("halted");
    expect((await get("?seed-halt=recover&step=4")).halt).toBeNull();
    expect((await get("?seed-halt=recover&step=9")).halt).toBeNull();
  });

  it.each(["../dispatch-waiting", "CODE-CHANGED", "no-such-name"])("名稱 %s 不認得，照沒帶參數", async (name) => {
    expect((await get(`?seed-halt=${encodeURIComponent(name)}`)).halt).toBeNull();
  });

  it("seed-tasks 只列清單上的編號", async () => {
    const { halt } = await get("?seed-halt=many&seed-tasks=9702");
    expect(halt?.kind === "halted" ? halt.running : undefined).toEqual([9702]);
  });

  it("github 模式帶 seed-halt 沒有作用", async () => {
    const a = app({ source: "github" });
    expect((await get("?seed-halt=docker-down", a)).halt).toBeNull();
  });
});

describe(".factory/scenarios/3300-dispatch-halt.json", () => {
  const scenario = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3300-dispatch-halt.json"), "utf8")) as {
    name: string;
    how: string;
    tasks: unknown;
  };

  it("名稱與要哪幾筆任務", () => {
    expect(scenario.name).toBe("派工暫停：各種原因");
    expect(scenario.tasks).toBe("all");
    expect(checkScenarios([scenario], [], new Set(readSeedIssues(SEED).map((i) => i.number)))).toEqual([]);
  });

  it("how 列出每一個名稱與要用的網址和參數", () => {
    for (const name of readdirSync(DIR)) expect(scenario.how).toContain(name.replace(/\.json$/, ""));
    for (const part of ["?seed-halt=", "#/m/line", "#/task/9718", "#/m/task/9718", "&seed-quota=low", "out", "&seed-poll-ms=2000"]) {
      expect(scenario.how).toContain(part);
    }
  });
});
