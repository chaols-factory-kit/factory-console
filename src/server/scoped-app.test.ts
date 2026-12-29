import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { LoadEvent, RelationsResponse, Task } from "../shared/model.ts";
import type { AppOptions } from "./app.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, standingDirs, usageDirs } from "./main.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { visibleTasks } from "./source/seed-scope.ts";
import { createSeedSource } from "./source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const NOW = readSeedNow(SEED);

function options(over: Partial<AppOptions> = {}): AppOptions {
  const config = { source: "seed" as const, local_path: ROOT };
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return {
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: built.reader!,
    scopedReader: built.scopedReader!,
    line: createLineContext(config, ROOT),
    seedDir: SEED,
    standing: standingDirs(config, ROOT),
    usage: usageDirs(config, ROOT),
    now: () => NOW,
    startedAt: NOW,
    ...over,
  };
}

type App = ReturnType<typeof createConsoleApp>;
const get = (app: App, path: string) => app.request(path, { headers: { Host: HOST } });
async function json<T>(app: App, path: string): Promise<T> {
  const res = await get(app, path);
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}
const withList = (path: string, listed: readonly number[]) =>
  `${path}${path.includes("?") ? "&" : "?"}seed-tasks=${listed.join(",")}`;
async function load(app: App, path: string): Promise<LoadEvent[]> {
  const res = await get(app, path);
  expect(res.status).toBe(200);
  return (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as LoadEvent);
}
const numbersOf = (tasks: { number: number }[]) => tasks.map((t) => t.number).sort((a, b) => a - b);
const sorted = (s: Iterable<number>) => [...s].sort((a, b) => a - b);
const tasksOf = async (app: App, path: string) => numbersOf((await json<{ tasks: Task[] }>(app, path)).tasks);

interface Specs {
  specs: { name: string; issue: number | null }[];
}
interface UpdateLog {
  items: { issue: number }[];
}

// 清單從 seed/ 的回應挑：一筆有規格、一筆有更新日誌、9701。
async function pickList(app: App): Promise<number[]> {
  const tasks = new Set(await tasksOf(app, "/api/tasks"));
  const spec = (await json<Specs>(app, "/api/specs")).specs.find((s) => s.issue !== null && tasks.has(s.issue));
  const logged = (await json<UpdateLog>(app, "/api/update-log")).items[0];
  return sorted(new Set([9701, spec!.issue as number, logged!.issue]));
}

describe("帶 seed-tasks：只回看得到的任務", () => {
  it("/api/tasks、/api/load、/api/poll、/api/specs、/api/update-log、/api/relations", async () => {
    const app = createConsoleApp(options());
    const listed = await pickList(app);
    const visible = visibleTasks(SEED, listed);
    const expected = sorted(visible);

    expect(await tasksOf(app, withList("/api/tasks", listed))).toEqual(expected);

    const events = await load(app, withList("/api/load", listed));
    const ready = events.find((e) => e.type === "ready");
    expect(ready?.type === "ready" && numbersOf(ready.tasks)).toEqual(expected);
    for (const e of events) {
      if (e.type === "tasks") expect(numbersOf(e.tasks)).toEqual(expected);
      if (e.type === "relations") expect(Object.keys(e.body.relations).map(Number).every((n) => visible.has(n))).toBe(true);
    }

    const open = createSeedSource(SEED, { only: visible });
    const openNumbers = numbersOf(await open.listOpenTasks());
    expect(await tasksOf(app, withList("/api/poll", listed))).toEqual(openNumbers);
    expect(await tasksOf(app, withList("/api/notify-watch", listed))).toEqual(openNumbers);

    const specs = (await json<Specs>(app, withList("/api/specs", listed))).specs;
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.every((s) => s.issue !== null && visible.has(s.issue))).toBe(true);

    const items = (await json<UpdateLog>(app, withList("/api/update-log", listed))).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => visible.has(i.issue))).toBe(true);

    const relations = await json<RelationsResponse>(app, withList("/api/relations", listed));
    expect(sorted(Object.keys(relations.relations).map(Number))).toEqual(openNumbers);
  });

  it("清單裡的同一筆任務，帶參數與不帶參數一樣：標籤、留言、PR、證據、執行紀錄", async () => {
    const app = createConsoleApp(options());
    const all = (await json<{ tasks: Task[] }>(app, "/api/tasks")).tasks;
    const proven = all.find((t) => t.pulls.some((p) => p.evidence !== null && p.risk_note !== null));
    expect(proven).toBeDefined();
    const pull = proven!.pulls.find((p) => p.evidence !== null)!.number;
    // 9190 有存下來的執行紀錄。
    const listed = sorted([proven!.number, 9190]);

    for (const n of listed) {
      for (const path of [`/api/tasks/${n}`, `/api/tasks/${n}/history`, `/api/tasks/${n}/runs`, `/api/tasks/${n}/pull-detail`, `/api/tasks/${n}/queue`, `/api/tasks/${n}/containers`]) {
        expect(await json(app, withList(path, listed)), path).toEqual(await json(app, path));
      }
    }
    for (const path of [`/api/pulls/${pull}/evidence-index`, "/api/tasks/9190/runs/1/log", "/api/tasks/9190/runs/1/record"]) {
      expect(await json(app, withList(path, listed)), path).toEqual(await json(app, path));
    }
  });

  it("只列一筆有擋住它的任務：/api/load 送得出 ready，/api/relations 讀得完", async () => {
    const app = createConsoleApp(options());
    // 105 被 215 擋住。
    const events = await load(app, "/api/load?seed-tasks=105");
    const ready = events.find((e) => e.type === "ready");
    expect(ready?.type === "ready" && numbersOf(ready.tasks)).toEqual([105]);
    expect(events.some((e) => e.type === "fail")).toBe(false);
    expect(events.some((e) => e.type === "done" && e.key === "relations")).toBe(true);
    const relations = await json<RelationsResponse>(app, "/api/relations?seed-tasks=105");
    expect(relations.relations[105]?.status).toBe("ok");
  });

  it("/api/load 的時間線與規格筆數是看得到的數，不是整包的數", async () => {
    const app = createConsoleApp(options());
    const listed = await pickList(app);
    const visible = visibleTasks(SEED, listed);
    const files = (await createSeedSource(SEED, { only: visible }).listSpecFiles()).length;
    const total = (events: LoadEvent[], key: string) => {
      const e = events.find((x) => x.type === "done" && x.key === key);
      return e?.type === "done" ? e.total : undefined;
    };
    const events = await load(app, withList("/api/load", listed));
    expect(total(events, "timeline")).toBe(visible.size);
    expect(total(events, "specs")).toBe(files);
    const whole = await load(app, "/api/load");
    expect(total(whole, "timeline")).toBeGreaterThan(visible.size);
    expect(total(whole, "specs")).toBeGreaterThan(files);
  });

  it("同一個起著的 app 依序打兩份清單，再打不帶參數的，互不污染", async () => {
    const app = createConsoleApp(options());
    const whole = await tasksOf(app, "/api/tasks");
    const a = sorted(visibleTasks(SEED, [9701]));
    const b = sorted(visibleTasks(SEED, [105]));
    for (const round of [1, 2]) {
      expect(await tasksOf(app, "/api/tasks?seed-tasks=9701"), `第 ${round} 次`).toEqual(a);
      expect(await tasksOf(app, "/api/tasks?seed-tasks=105"), `第 ${round} 次`).toEqual(b);
      expect(await tasksOf(app, "/api/tasks"), `第 ${round} 次`).toEqual(whole);
    }
  });

  it("不合法的值當沒帶", async () => {
    const app = createConsoleApp(options());
    const whole = await tasksOf(app, "/api/tasks");
    for (const v of ["", "all", "9701,x"]) expect(await tasksOf(app, `/api/tasks?seed-tasks=${v}`)).toEqual(whole);
  });

  it("跟另一個 seed- 參數一起帶，兩個都生效", async () => {
    const app = createConsoleApp(options());
    const events = await load(app, "/api/load?seed-tasks=105&seed-fail=specs");
    expect(events.some((e) => e.type === "fail" && e.key === "specs")).toBe(true);
    const ready = events.find((e) => e.type === "ready");
    expect(ready?.type === "ready" && numbersOf(ready.tasks)).toEqual([105]);
  });

  it("用量的回應帶不帶清單都一樣", async () => {
    const app = createConsoleApp(options());
    for (const path of ["/api/usage", "/api/usage/where", "/api/usage/timeline", "/api/usage/weekly"]) {
      expect(await json(app, withList(path, [105])), path).toEqual(await json(app, path));
    }
  });

  it("清單外編號的執行紀錄回 404；進行中的工人沒有清單外的", async () => {
    const app = createConsoleApp(options());
    for (const path of [
      "/api/tasks/9190/runs",
      "/api/tasks/9190/runs/1/log",
      "/api/tasks/9190/runs/1/record",
      "/api/tasks/9190/rounds/20261221-130000-fac-implement",
      "/api/tasks/9190/containers",
    ]) {
      expect((await get(app, withList(path, [105]))).status, path).toBe(404);
      expect((await get(app, path)).status, path).toBe(200);
      expect((await get(app, withList(path, [9190]))).status, path).toBe(200);
    }
    interface Standing {
      runs: { task: number }[];
    }
    const whole = (await json<Standing>(app, "/api/standing/runs")).runs.map((r) => r.task);
    expect(whole).toContain(121);
    expect(whole).toContain(9702);
    const scoped = (await json<Standing>(app, withList("/api/standing/runs", [121]))).runs.map((r) => r.task);
    const visible = visibleTasks(SEED, [121]);
    expect(scoped).toContain(121);
    expect(scoped.every((n) => visible.has(n))).toBe(true);
  });

  it("分出去的 app 照樣經過 guard 與安全標頭", async () => {
    const app = createConsoleApp(options());
    const bad = await app.request("/api/tasks?seed-tasks=105", { headers: { Host: "evil.example" } });
    expect(bad.status).toBe(403);
    const origin = await app.request("/api/tasks?seed-tasks=105", { headers: { Host: HOST, Origin: "http://evil.example" } });
    expect(origin.status).toBe(403);
    const ok = await get(app, "/api/tasks?seed-tasks=105");
    expect(ok.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(ok.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(ok.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  // 區網模式的 guard 看對端位址，它在 env 裡。分派那一層要原樣傳下去。
  it("區網模式：對端位址傳得到分出去的 app", async () => {
    const app = createConsoleApp(options({ lan: { address: "192.168.1.5" } }));
    const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    for (const path of ["/api/tasks", "/api/tasks?seed-tasks=105"]) {
      expect((await app.request(path, { headers: { Host: HOST } }, env)).status, path).toBe(200);
      expect((await get(app, path)).status, path).toBe(403);
    }
  });

  it("最多留 32 個 app，滿了丟最早的", async () => {
    const base = options();
    const built: string[] = [];
    const app = createConsoleApp({
      ...base,
      scopedReader: (only) => {
        built.push(sorted(only).join(","));
        return base.scopedReader!(only);
      },
    });
    const hit = (n: number) => get(app, `/api/health?seed-tasks=${n}`);
    for (let n = 1; n <= 32; n++) await hit(n);
    await hit(1);
    expect(built.length).toBe(32);
    await hit(33); // 丟掉 1
    await hit(2);
    expect(built.length).toBe(33);
    await hit(1);
    expect(built.length).toBe(34);
  });

  it("github 模式帶參數，回全部任務", async () => {
    const whole = await tasksOf(createConsoleApp(options()), "/api/tasks");
    let built = 0;
    const base = options();
    const app = createConsoleApp({
      ...base,
      source: "github",
      scopedReader: (only) => {
        built++;
        return base.scopedReader!(only);
      },
    });
    expect(await tasksOf(app, "/api/tasks?seed-tasks=105")).toEqual(whole);
    expect((await get(app, "/api/tasks/9190/runs?seed-tasks=105")).status).toBe(200);
    expect(built).toBe(0);
  });

  it("buildReader：只有 seed 模式給 scopedReader", () => {
    const octokit = { request: async () => ({ data: [] as unknown, headers: {} }) };
    const github = buildReader({ source: "github", seedDir: SEED, seedDelayMs: 0, octokit, owner: "a", repo: "b", now: () => 0 });
    expect(github.scopedReader).toBeUndefined();
  });
});
