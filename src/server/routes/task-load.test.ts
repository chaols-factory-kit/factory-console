import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { LoadKey, Task, TaskLoadEvent } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource, SpecFile } from "../source/types.ts";
import { SEED_TASK_SLOW_MAX_MS, seedSlowMs } from "./task-load.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);
const KEYS = ["tasks", "pulls", "specs", "timeline"] as const;
const ALL_KEYS = [...KEYS, "relations"] as const;

const issue = (number: number): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "closed",
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
});
const pull = (number: number): PullInfo => ({
  number,
  title: `PR ${number}`,
  body: "",
  branch: `task/${number}`,
  state: "open",
  head_sha: "a".repeat(40),
  ci: "none",
  reviews: [],
  comments: [],
});
const spec = (path: string): SpecFile => ({ path, content: "x", sha: "s" });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Fake {
  tasks?: IssueRef[];
  log?: string[];
  counts?: Record<string, number>;
  fail?: Partial<Record<(typeof ALL_KEYS)[number], Error>>;
  delayMs?: number;
  relations?: { parent?: number; sub_issues?: number[]; blocked_by?: number[]; blocking?: number[] };
}

function fakeReader(f: Fake = {}): ReadSource {
  const base = createSeedSource(join(ROOT, "seed"));
  const tasks = f.tasks ?? [issue(1), issue(2)];
  const hit = (name: string) => {
    f.counts && (f.counts[name] = (f.counts[name] ?? 0) + 1);
    f.log?.push(`start:${name}`);
  };
  const end = (name: string) => f.log?.push(`end:${name}`);
  const wait = async () => {
    if (f.delayMs) await sleep(f.delayMs);
  };
  return {
    ...base,
    // 整座工廠的讀法。單筆路由不該碰它們，預算測試數它們是 0。
    listTasks: async () => {
      hit("listTasks");
      return tasks;
    },
    listPulls: async () => {
      hit("listPulls");
      return [pull(7), pull(8)];
    },
    getTask: async (n: number) => {
      hit("getTask");
      await wait();
      if (f.fail?.tasks) throw f.fail.tasks;
      end("getTask");
      const found = tasks.find((i) => i.number === n);
      return found ? { kind: "found" as const, issue: found } : { kind: "deleted" as const };
    },
    listPullsForTask: async () => {
      hit("listPullsForTask");
      await wait();
      if (f.fail?.pulls) throw f.fail.pulls;
      end("listPullsForTask");
      return [pull(7), pull(8)];
    },
    getRelations: async () => {
      hit("getRelations");
      await wait();
      if (f.fail?.relations) throw f.fail.relations;
      return {
        ...(f.relations?.parent !== undefined ? { parent: f.relations.parent } : {}),
        sub_issues: f.relations?.sub_issues ?? [],
        blocked_by: f.relations?.blocked_by ?? [],
        mentioned_by: [],
      };
    },
    getBlocking: async () => {
      hit("getBlocking");
      return f.relations?.blocking ?? [];
    },
    listSpecFiles: async (onProgress) => {
      hit("listSpecFiles");
      await wait();
      if (f.fail?.specs) throw f.fail.specs;
      onProgress?.(0, 1);
      onProgress?.(1, 1);
      end("listSpecFiles");
      return [spec("specs/a/spec.json")];
    },
    getTimeline: async () => {
      hit("getTimeline");
      f.log?.push("start:timeline");
      if (f.fail?.timeline) throw f.fail.timeline;
      return [];
    },
  } as ReadSource;
}

function make(reader: ReadSource | undefined, source: "seed" | "github" = "seed") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

type App = ReturnType<typeof make>;

async function load(app: App, number: number, query = ""): Promise<{ evs: TaskLoadEvent[]; at: number[] }> {
  const res = await app.request(`/api/tasks/${number}/load${query}`, { headers: { Host: HOST } });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  const evs: TaskLoadEvent[] = [];
  const at: number[] = [];
  const t0 = Date.now();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const l = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (l !== "") {
        evs.push(JSON.parse(l) as TaskLoadEvent);
        at.push(Date.now() - t0);
      }
    }
  }
  return { evs, at };
}

const idx = (evs: TaskLoadEvent[], type: string, key?: LoadKey) =>
  evs.findIndex((e) => e.type === type && (key === undefined || ("key" in e && e.key === key)));

describe("GET /api/tasks/:number/load：事件順序", () => {
  it("標頭是 ndjson 與 no-store", async () => {
    const res = await make(fakeReader()).request("/api/tasks/1/load", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    await res.text();
  });

  it("編號不合法回 400，沒有讀取來源回 404", async () => {
    const bad = await make(fakeReader()).request("/api/tasks/abc/load", { headers: { Host: HOST } });
    expect(bad.status).toBe(400);
    const none = await make(undefined).request("/api/tasks/1/load", { headers: { Host: HOST } });
    expect(none.status).toBe(404);
  });

  it("三項同時開始，timeline 在三項完成後才開始，結尾恰一行 task", async () => {
    const log: string[] = [];
    const { evs } = await load(make(fakeReader({ log, delayMs: 20 })), 1);
    // 三項都在任何一項結束之前開始
    const firstEnd = log.findIndex((l) => l.startsWith("end:"));
    expect(log.slice(0, firstEnd).sort()).toEqual([
      "start:getBlocking",
      "start:getRelations",
      "start:getTask",
      "start:listPullsForTask",
      "start:listSpecFiles",
    ]);
    // timeline 的讀取在三項結束之後
    const timelineStart = log.indexOf("start:timeline");
    for (const n of ["getTask", "listPullsForTask", "listSpecFiles"]) expect(log.indexOf(`end:${n}`)).toBeLessThan(timelineStart);
    for (const k of ["tasks", "pulls", "specs"] as LoadKey[]) {
      expect(idx(evs, "run", k)).toBeLessThan(Math.min(idx(evs, "done", "tasks"), idx(evs, "done", "pulls"), idx(evs, "done", "specs")));
    }
    expect(idx(evs, "run", "timeline")).toBeGreaterThan(Math.max(idx(evs, "done", "tasks"), idx(evs, "done", "pulls"), idx(evs, "done", "specs")));
    expect(evs.filter((e) => e.type === "task")).toHaveLength(1);
    expect(evs.at(-1)?.type).toBe("task");
    expect(evs.some((e) => e.type === "fail" || e.type === "not-found")).toBe(false);
    for (const k of ALL_KEYS) expect(evs.filter((e) => e.type === "done" && e.key === k)).toHaveLength(1);
  });

  it("count 單調：每一項的已完成不減少、不超過總數", async () => {
    const { evs } = await load(make(fakeReader()), 1);
    for (const k of KEYS) {
      let last = -1;
      for (const e of evs) {
        if (e.type !== "count" || e.key !== k) continue;
        expect(e.done).toBeGreaterThanOrEqual(last);
        expect(e.done).toBeLessThanOrEqual(e.total);
        last = e.done;
      }
    }
    expect(evs.some((e) => e.type === "count" && e.key === "timeline" && e.done === 1 && e.total === 1)).toBe(true);
    expect(evs.find((e) => e.type === "done" && e.key === "timeline")).toEqual({ type: "done", key: "timeline", total: 1 });
    expect(evs.find((e) => e.type === "done" && e.key === "tasks")).toEqual({ type: "done", key: "tasks", total: 1 });
  });
});

describe("失敗與找不到", () => {
  for (const key of KEYS) {
    it(`${key} 失敗：只有一行 fail，之後沒有事件`, async () => {
      const { evs } = await load(make(fakeReader({ fail: { [key]: new Error("壞了") } })), 1);
      const fails = evs.filter((e) => e.type === "fail");
      expect(fails).toEqual([{ type: "fail", key, reason: "壞了" }]);
      expect(evs.at(-1)).toEqual({ type: "fail", key, reason: "壞了" });
      expect(evs.some((e) => e.type === "task" || e.type === "not-found")).toBe(false);
    });
  }

  it("某一項失敗後，還沒開始的 timeline 不開始", async () => {
    const counts: Record<string, number> = {};
    await load(make(fakeReader({ counts, fail: { pulls: new Error("壞了") } })), 1);
    expect(counts.getTimeline ?? 0).toBe(0);
  });

  it("清單裡沒有這一筆：not-found，沒有 fail，也沒有 task", async () => {
    const { evs } = await load(make(fakeReader()), 99);
    expect(evs.filter((e) => e.type === "not-found")).toHaveLength(1);
    expect(evs.at(-1)).toEqual({ type: "not-found" });
    expect(evs.some((e) => e.type === "fail" || e.type === "task")).toBe(false);
  });

  it("清單是空的也是 not-found", async () => {
    const { evs } = await load(make(fakeReader({ tasks: [] })), 1);
    expect(evs.at(-1)).toEqual({ type: "not-found" });
    expect(evs.some((e) => e.type === "fail")).toBe(false);
  });
});

describe("與舊路由相等", () => {
  const base = createSeedSource(join(ROOT, "seed"));

  async function both(state: "open" | "closed", query: string): Promise<{ old: Task; fresh: Task }> {
    const all = await base.listTasks();
    const pick = all.find((i) => i.state === state);
    expect(pick, `seed 裡要有${state}的任務`).toBeDefined();
    const app = make(base);
    const oldRes = await app.request(`/api/tasks/${pick!.number}${query}`, { headers: { Host: HOST } });
    const old = (await oldRes.json()) as Task;
    const { evs } = await load(app, pick!.number, query);
    const t = evs.find((e): e is Extract<TaskLoadEvent, { type: "task" }> => e.type === "task");
    expect(t).toBeDefined();
    return { old, fresh: t!.task };
  }

  it("開著的任務：task 事件與舊路由的回應逐欄相等", async () => {
    const { old, fresh } = await both("open", "");
    expect(fresh).toEqual(old);
  });

  it("已關的任務：task 事件與舊路由的回應逐欄相等", async () => {
    const { old, fresh } = await both("closed", "");
    expect(fresh).toEqual(old);
  });

  it("預覽的 seed-cache 同樣疊上 cached_at", async () => {
    const all = await base.listTasks();
    const n = (all.find((i) => i.state === "closed") ?? all[0]!).number;
    const { old, fresh } = await both((all.find((i) => i.number === n)?.state ?? "closed") as "open" | "closed", `?seed-cache=${n}`);
    expect(old.cached_at).toBeDefined();
    expect(fresh).toEqual(old);
  });
});

describe("請求預算", () => {
  it("不讀整座工廠：listTasks、listPulls 為 0 次，總請求數不超過 8", async () => {
    const counts: Record<string, number> = {};
    await load(make(fakeReader({ counts, relations: { parent: 2 } })), 1);
    expect(counts.listTasks ?? 0).toBe(0);
    expect(counts.listPulls ?? 0).toBe(0);
    for (const name of ["getTask", "listPullsForTask", "listSpecFiles", "getTimeline", "getRelations", "getBlocking"]) {
      expect(counts[name] ?? 0).toBeGreaterThan(0);
    }
    // getTask：這一筆一次，父任務一次
    expect(counts.getTask).toBe(2);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(8);
  });
});

describe("fresh 讀取與舊資料標記（#2103 B）", () => {
  const T_EARLY = "2026-01-05T00:00:00.000Z";
  const T_LATE = "2026-01-09T00:00:00.000Z";

  // 時間線與關係各自可以「讀線上失敗、退回快取」：給了時間就呼叫 onStale，沒給就丟錯。
  function staleReader(stale: { timeline?: string; relations?: string }, calls: { n: number; kind: string; fresh: boolean | undefined }[] = []) {
    const base = fakeReader();
    const empty = { sub_issues: [], blocked_by: [], mentioned_by: [] };
    return {
      ...base,
      getTimeline: async (n: number, o?: { fresh?: boolean; onStale?: (iso: string) => void }) => {
        calls.push({ n, kind: "timeline", fresh: o?.fresh });
        if (stale.timeline) o?.onStale?.(stale.timeline);
        return [];
      },
      getRelations: async (n: number, o?: { fresh?: boolean; onStale?: (iso: string) => void }) => {
        calls.push({ n, kind: "relations", fresh: o?.fresh });
        if (stale.relations) o?.onStale?.(stale.relations);
        return empty;
      },
    } as ReadSource;
  }

  const taskOf = (evs: TaskLoadEvent[]) => evs.find((e): e is Extract<TaskLoadEvent, { type: "task" }> => e.type === "task")!.task;

  it("(a) 讀成功：task 事件沒有 cached_at 這個鍵", async () => {
    const { evs } = await load(make(staleReader({})), 1);
    expect("cached_at" in taskOf(evs)).toBe(false);
  });

  it("(b) 時間線與關係都退回快取：cached_at 是兩個時間裡較早的", async () => {
    const a = await load(make(staleReader({ timeline: T_LATE, relations: T_EARLY })), 1);
    expect(taskOf(a.evs).cached_at).toBe(T_EARLY);
    const b = await load(make(staleReader({ timeline: T_EARLY, relations: T_LATE })), 1);
    expect(taskOf(b.evs).cached_at).toBe(T_EARLY);
    const c = await load(make(staleReader({ timeline: T_LATE })), 1);
    expect(taskOf(c.evs).cached_at).toBe(T_LATE);
  });

  it("(c) 沒有快取：送 fail 與原文，沒有 task 事件", async () => {
    const { evs } = await load(make(fakeReader({ fail: { timeline: new Error("GitHub 壞了") } })), 1);
    expect(evs.at(-1)).toEqual({ type: "fail", key: "timeline", reason: "GitHub 壞了" });
    expect(evs.some((e) => e.type === "task")).toBe(false);
  });

  it("(d) 時間線與關係都用 fresh，而且只讀這一筆", async () => {
    const calls: { n: number; kind: string; fresh: boolean | undefined }[] = [];
    await load(make(staleReader({}, calls)), 1);
    expect(calls.filter((c) => c.n !== 1)).toEqual([]);
    expect(calls.filter((c) => c.kind === "timeline")).toEqual([{ n: 1, kind: "timeline", fresh: true }]);
    expect(calls.filter((c) => c.kind === "relations")).toEqual([{ n: 1, kind: "relations", fresh: true }]);
  });

  it("(h) github 模式帶 seed-cache 沒有 cached_at；seed 模式有", async () => {
    const gh = await load(make(staleReader({}), "github"), 1, "?seed-cache=1");
    expect("cached_at" in taskOf(gh.evs)).toBe(false);
    const seed = await load(make(staleReader({}), "seed"), 1, "?seed-cache=1");
    expect(taskOf(seed.evs).cached_at).toBeDefined();
  });

  it("(g) /api/tasks 與 /api/tasks/<n> 的回應沒有 cached_at", async () => {
    const app = make(staleReader({ timeline: T_EARLY }));
    const one = (await (await app.request("/api/tasks/1", { headers: { Host: HOST } })).json()) as Task;
    expect("cached_at" in one).toBe(false);
    const all = (await (await app.request("/api/tasks", { headers: { Host: HOST } })).json()) as { tasks: Task[] };
    expect(all.tasks.some((t) => "cached_at" in t)).toBe(false);
  });

  it("(f) POST /api/tasks/1/refresh 回 404", async () => {
    const res = await make(staleReader({})).request("/api/tasks/1/refresh", { method: "POST", headers: { Host: HOST, Origin: `http://${HOST}`, "Content-Type": "application/json" } });
    expect(res.status).toBe(404);
  });
});

describe("關係與別筆卡片", () => {
  it("relations 失敗：送這一項的 fail，仍送 task，關係標成失敗", async () => {
    const { evs } = await load(make(fakeReader({ fail: { relations: new Error("關係壞了") } })), 1);
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "relations", reason: "關係壞了" }]);
    const t = evs.at(-1) as Extract<TaskLoadEvent, { type: "task" }>;
    expect(t.type).toBe("task");
    expect(t.relations).toEqual({ status: "unreadable", reason: "關係壞了" });
    expect(t.neighbors).toEqual([]);
    expect(evs.some((e) => e.type === "done" && e.key === "timeline")).toBe(true);
  });

  it("seed-task-fail=relations 同樣不擋 task", async () => {
    const { evs } = await load(make(fakeReader()), 1, "?seed-task-fail=relations");
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "relations", reason: "預覽模擬的讀取失敗" }]);
    expect(evs.at(-1)?.type).toBe("task");
  });

  it("relations 讀到：原始關係帶 blocking，neighbors 父任務有標題與狀態，其餘只有編號", async () => {
    const { evs } = await load(
      make(fakeReader({ relations: { parent: 2, sub_issues: [5], blocked_by: [3], blocking: [4, 5] } })),
      1,
    );
    const t = evs.at(-1) as Extract<TaskLoadEvent, { type: "task" }>;
    expect(t.relations).toEqual({
      status: "ok",
      raw: { parent: 2, sub_issues: [5], blocked_by: [3], mentioned_by: [], blocking: [4, 5] },
    });
    expect(t.neighbors).toEqual([
      { number: 2, title: "任務 2", state: "closed" },
      { number: 5 },
      { number: 3 },
      { number: 4 },
    ]);
  });
});

describe("預覽情境", () => {
  it("seed-task-slow=300：事件之間有延遲，count 分好幾段", async () => {
    const { evs, at } = await load(make(fakeReader()), 1, "?seed-task-slow=300");
    expect(at.at(-1)!).toBeGreaterThanOrEqual(300);
    const pullCounts = evs.filter((e) => e.type === "count" && e.key === "pulls");
    expect(pullCounts.length).toBeGreaterThanOrEqual(3);
    const fast = await load(make(fakeReader()), 1);
    expect(fast.at.at(-1)!).toBeLessThan(250);
  });

  it("seed-task-fail=specs：specs 項 fail，原因是預覽模擬的讀取失敗", async () => {
    const { evs } = await load(make(fakeReader()), 1, "?seed-task-fail=specs");
    expect(evs.at(-1)).toEqual({ type: "fail", key: "specs", reason: "預覽模擬的讀取失敗" });
    expect(evs.filter((e) => e.type === "fail")).toHaveLength(1);
  });

  it("seed-task-fail 其他值丟掉", async () => {
    const { evs } = await load(make(fakeReader()), 1, "?seed-task-fail=console");
    expect(evs.at(-1)?.type).toBe("task");
  });

  it("GitHub 模式帶同樣的參數沒有延遲也沒有失敗", async () => {
    const { evs, at } = await load(make(fakeReader(), "github"), 1, "?seed-task-slow=1000&seed-task-fail=specs");
    expect(evs.at(-1)?.type).toBe("task");
    expect(evs.some((e) => e.type === "fail")).toBe(false);
    expect(at.at(-1)!).toBeLessThan(500);
  });

  const queueOf = async (query: string, source: "seed" | "github" = "seed") => {
    const { evs } = await load(make(createSeedSource(join(ROOT, "seed")), source), 9132, query);
    const last = evs.at(-1) as Extract<TaskLoadEvent, { type: "task" }>;
    return last.task.pulls.map((p) => p.queue ?? null);
  };

  it("seed-action=queued：這一筆開著的 PR 排在佇列第 1 位，排進去是現在減 5 分鐘", async () => {
    expect(await queueOf("?seed-action=queued")).toMatchObject([
      { position: 1, state: "QUEUED", enqueued_at: "2026-01-31T23:55:00.000Z", typical: { min: 6, max: 9 } },
    ]);
  });

  it("沒帶 seed-action=queued：PR 沒有 queue", async () => {
    expect(await queueOf("")).toEqual([null]);
    expect(await queueOf("?seed-action=ok")).toEqual([null]);
  });

  it("GitHub 模式不看 seed-action", async () => {
    expect(await queueOf("?seed-action=queued", "github")).toEqual([null]);
  });

  it("超出範圍的毫秒數被夾住，不合法的當作沒有", async () => {
    expect(SEED_TASK_SLOW_MAX_MS).toBe(5000);
    expect(seedSlowMs("99999")).toBe(5000);
    expect(seedSlowMs("5000")).toBe(5000);
    expect(seedSlowMs("300")).toBe(300);
    expect(seedSlowMs("-5")).toBe(0);
    expect(seedSlowMs("1.5")).toBe(0);
    expect(seedSlowMs(undefined)).toBe(0);
    // 負數夾成 0：不延遲
    const neg = await load(make(fakeReader()), 1, "?seed-task-slow=-500");
    expect(neg.at.at(-1)!).toBeLessThan(250);
    const junk = await load(make(fakeReader()), 1, "?seed-task-slow=abc");
    expect(junk.at.at(-1)!).toBeLessThan(250);
    expect(junk.evs.at(-1)?.type).toBe("task");
  });
});
