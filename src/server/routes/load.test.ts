import { join, resolve } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { BOTTOM_BOXES, registerLoadRoutes, seedLoadSlowMs } from "./load.ts";
import { CELLS } from "../../web/map/layout.ts";
import type { Console, LoadEvent, LoadKey, RelationsResponse, Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import type { RoundRead, TraceIndex } from "../local/traces.ts";
import { LOAD_TIMING_PATH, type MonitorLogLine } from "../monitor-log/record.ts";
import type { MonitorLogWriter } from "../monitor-log/writer.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, RawRelations, ReadSource, SpecFile } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const issue = (number: number): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "open",
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
});
const none: RawRelations = { sub_issues: [], blocked_by: [], mentioned_by: [] };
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

interface Fake {
  tasks?: IssueRef[];
  pulls?: PullInfo[];
  specs?: SpecFile[];
  relations?: Record<number, RawRelations | Error>;
  listPulls?: ReadSource["listPulls"];
  listSpecFiles?: ReadSource["listSpecFiles"];
  timelineDelayMs?: number;
}

function fakeReader(f: Fake = {}): ReadSource {
  const base = createSeedSource(join(ROOT, "seed"));
  const tasks = f.tasks ?? [issue(1), issue(2)];
  const pulls = f.pulls ?? [pull(7), pull(8)];
  const specs = f.specs ?? [spec("specs/a/spec.json")];
  return {
    ...base,
    listTasks: async () => tasks,
    listOpenTasks: async () => tasks.filter((t) => t.state === "open"),
    listPulls:
      f.listPulls ??
      (async (onProgress) => {
        onProgress?.(0, pulls.length);
        pulls.forEach((_, i) => onProgress?.(i + 1, pulls.length));
        return pulls;
      }),
    listSpecFiles:
      f.listSpecFiles ??
      (async (onProgress) => {
        onProgress?.(0, specs.length);
        specs.forEach((_, i) => onProgress?.(i + 1, specs.length));
        return specs;
      }),
    getTimeline: async () => {
      if (f.timelineDelayMs) await new Promise((r) => setTimeout(r, f.timelineDelayMs));
      return [];
    },
    getRelations: async (n: number) => {
      const r = (f.relations ?? {})[n] ?? none;
      if (r instanceof Error) throw r;
      return r;
    },
  } as ReadSource;
}

function make(
  reader: ReadSource | undefined,
  withLine = true,
  traces: () => TraceIndex = () => ({ get: () => [] }),
  monitorLog?: MonitorLogWriter,
) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    reader,
    ...(monitorLog ? { monitorLog } : {}),
    ...(withLine
      ? { line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces } }
      : {}),
  });
}

type App = ReturnType<typeof make>;
const call = (app: App, path: string, headers: Record<string, string> = { Host: HOST }) =>
  app.request(path, { headers });

async function events(app: App): Promise<LoadEvent[]> {
  const res = await call(app, "/api/load");
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as LoadEvent);
}

const idx = (evs: LoadEvent[], type: string, key?: LoadKey) =>
  evs.findIndex((e) => e.type === type && (key === undefined || ("key" in e && e.key === key)));
const BLOCKING: LoadKey[] = ["console", "tasks", "pulls", "timeline"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("GET /api/load：事件順序", () => {
  it("標頭是 ndjson 與 no-store", async () => {
    const res = await call(make(fakeReader()), "/api/load");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("console 在最前，且 done 帶 repo；其他類的 done 不帶 repo", async () => {
    const evs = await events(make(fakeReader()));
    expect(evs[0]).toEqual({ type: "run", key: "console" });
    expect(evs[1]).toEqual({ type: "done", key: "console", total: null, repo: "a/b" });
    for (const e of evs) if (e.type === "done" && e.key !== "console") expect(e).not.toHaveProperty("repo");
  });

  it("tasks、pulls、specs、traces 在 console 完成後才 run", async () => {
    const evs = await events(make(fakeReader()));
    const consoleDone = idx(evs, "done", "console");
    for (const k of ["tasks", "pulls", "specs", "traces"] as LoadKey[]) {
      expect(idx(evs, "run", k)).toBeGreaterThan(consoleDone);
    }
  });

  it("timeline 與 relations 在 tasks 完成之後才 run", async () => {
    const evs = await events(make(fakeReader()));
    const tasksDone = idx(evs, "done", "tasks");
    expect(idx(evs, "run", "timeline")).toBeGreaterThan(tasksDone);
    expect(idx(evs, "run", "relations")).toBeGreaterThan(tasksDone);
  });

  it("ready 在擋住進入的四類 done 之後；relations 事件在 ready 之後", async () => {
    const evs = await events(make(fakeReader()));
    const ready = idx(evs, "ready");
    expect(ready).toBeGreaterThan(-1);
    for (const k of BLOCKING) expect(idx(evs, "done", k)).toBeLessThan(ready);
    expect(idx(evs, "done", "relations")).toBeGreaterThan(ready);
    expect(idx(evs, "relations")).toBeGreaterThan(idx(evs, "done", "relations"));
  });

  it("specs、traces 在 ready 之前就完成：relations 事件是最後一個", async () => {
    const reader = fakeReader({
      listPulls: async (onProgress) => {
        await sleep(60);
        onProgress?.(0, 0);
        return [];
      },
    });
    const evs = await events(make(reader));
    expect(idx(evs, "tasks")).toBe(-1);
    expect(evs[evs.length - 1]?.type).toBe("relations");
  });

  it("done 帶筆數：tasks 是任務數，沒有筆數的 console 與 traces 是 null", async () => {
    const evs = await events(make(fakeReader({ tasks: [issue(1), issue(2), issue(3)] })));
    expect(evs).toContainEqual({ type: "done", key: "tasks", total: 3 });
    expect(evs).toContainEqual({ type: "done", key: "traces", total: null });
  });
});

describe("GET /api/load：筆數", () => {
  it("count 的總數與最後一次對得上，最後一次是 (total, total)", async () => {
    const evs = await events(make(fakeReader({ tasks: [issue(1), issue(2), issue(3)] })));
    for (const [key, total] of [["pulls", 2], ["specs", 1], ["timeline", 3], ["relations", 3]] as [LoadKey, number][]) {
      const counts = evs.filter((e) => e.type === "count" && e.key === key);
      expect(counts.length).toBeGreaterThan(0);
      expect(counts[counts.length - 1]).toEqual({ type: "count", key, done: total, total });
      expect(evs).toContainEqual({ type: "done", key, total });
    }
  });

  it("0 筆：只收到 (0, 0)，照樣有 done 與 ready", async () => {
    const evs = await events(make(fakeReader({ tasks: [], pulls: [], specs: [] })));
    for (const key of ["pulls", "specs", "timeline", "relations"] as LoadKey[]) {
      expect(evs.filter((e) => e.type === "count" && e.key === key)).toEqual([
        { type: "count", key, done: 0, total: 0 },
      ]);
    }
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
  });
});

describe("GET /api/load：失敗", () => {
  it("擋住進入的一類讀到一半丟例外：fail 帶原文，沒有 ready，串流關掉", async () => {
    const reader = fakeReader({
      listPulls: async (onProgress) => {
        onProgress?.(0, 2);
        onProgress?.(1, 2);
        throw new Error("GitHub 說不行");
      },
    });
    const evs = await events(make(reader));
    expect(evs).toContainEqual({ type: "fail", key: "pulls", reason: "GitHub 說不行" });
    expect(idx(evs, "ready")).toBe(-1);
    expect(idx(evs, "relations")).toBe(-1);
    // fail 之後不再送事件
    expect(evs[evs.length - 1]).toEqual({ type: "fail", key: "pulls", reason: "GitHub 說不行" });
  });

  it("listTasks 丟例外：tasks 的 fail，沒有 timeline 與 relations", async () => {
    const reader = { ...fakeReader(), listTasks: async () => { throw new Error("列不出來"); } } as ReadSource;
    const evs = await events(make(reader));
    expect(evs).toContainEqual({ type: "fail", key: "tasks", reason: "列不出來" });
    expect(idx(evs, "run", "timeline")).toBe(-1);
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("timeline 一筆丟例外：timeline 的 fail，沒有 ready", async () => {
    const reader = { ...fakeReader(), getTimeline: async () => { throw new Error("時間線壞了"); } } as ReadSource;
    const evs = await events(make(reader));
    expect(evs).toContainEqual({ type: "fail", key: "timeline", reason: "時間線壞了" });
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("關係一筆失敗：照樣有 ready 與 relations，那一筆標 unreadable，沒有 fail", async () => {
    const evs = await events(make(fakeReader({ relations: { 2: new Error("關係壞了") } })));
    expect(evs.some((e) => e.type === "fail")).toBe(false);
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    const rel = evs.find((e) => e.type === "relations");
    expect(rel?.type === "relations" && rel.body.relations[2]).toMatchObject({ status: "unreadable", reason: "關係壞了" });
    expect(rel?.type === "relations" && rel.body.relations[1]?.status).toBe("ok");
  });

  it("沒有 reader：console 照常 done，tasks 送 fail「找不到讀取來源」，沒有 ready", async () => {
    const evs = await events(make(undefined));
    expect(evs).toContainEqual({ type: "done", key: "console", total: null, repo: "a/b" });
    expect(evs).toContainEqual({ type: "fail", key: "tasks", reason: "找不到讀取來源" });
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("沒有 line：同樣是 tasks 的 fail", async () => {
    const evs = await events(make(fakeReader(), false));
    expect(evs).toContainEqual({ type: "fail", key: "tasks", reason: "找不到讀取來源" });
  });
});

describe("GET /api/load：開著的先讀走過的路", () => {
  const closed = (n: number): IssueRef => ({ ...issue(n), state: "closed" });
  // 任務 1、3 開著，2、4 已關。完整清單依這個順序。
  const mixed = [issue(1), closed(2), issue(3), closed(4)];

  // 記下時間線讀的順序，與 listTasks 完成的時間點。
  function tracked(opts: { listDelay?: number; failOpen?: boolean; failTimelineFor?: number; tasks?: IssueRef[] } = {}) {
    const log: string[] = [];
    const tasks = opts.tasks ?? mixed;
    const base = fakeReader({ tasks });
    const reader = {
      ...base,
      listTasks: async () => {
        await sleep(opts.listDelay ?? 0);
        log.push("listTasks done");
        return tasks;
      },
      listOpenTasks: async () => {
        if (opts.failOpen) throw new Error("開著的讀不到");
        return tasks.filter((t) => t.state === "open");
      },
      getTimeline: async (n: number) => {
        log.push(`timeline ${n}`);
        if (n === opts.failTimelineFor) throw new Error(`時間線 ${n} 壞了`);
        return [];
      },
    } as ReadSource;
    return { reader, log };
  }

  it("listTasks 慢：開著那幾筆的走過的路在它完成之前就開始讀，已關的在它之後才讀", async () => {
    const { reader, log } = tracked({ listDelay: 80 });
    await events(make(reader));
    const done = log.indexOf("listTasks done");
    expect(log.indexOf("timeline 1")).toBeLessThan(done);
    expect(log.indexOf("timeline 3")).toBeLessThan(done);
    expect(log.indexOf("timeline 2")).toBeGreaterThan(done);
    expect(log.indexOf("timeline 4")).toBeGreaterThan(done);
    // 開著的只讀一次
    expect(log.filter((l) => l === "timeline 1")).toHaveLength(1);
  });

  it("兩批都讀完才送 ready；timeline done 的筆數是完整清單", async () => {
    const evs = await events(make(tracked({ listDelay: 40 }).reader));
    expect(evs).toContainEqual({ type: "done", key: "timeline", total: 4 });
    expect(idx(evs, "done", "timeline")).toBeLessThan(idx(evs, "ready"));
  });

  it("共用一個計數：total 是完整清單的數，done 只增不減，最後一次是 (4, 4)", async () => {
    const evs = await events(make(tracked({ listDelay: 40 }).reader));
    const counts = evs.filter((e) => e.type === "count" && e.key === "timeline") as Extract<LoadEvent, { type: "count" }>[];
    expect(counts[counts.length - 1]).toEqual({ type: "count", key: "timeline", done: 4, total: 4 });
    for (let k = 1; k < counts.length; k++) expect(counts[k]!.done).toBeGreaterThanOrEqual(counts[k - 1]!.done);
  });

  it("步驟與順序跟修前一樣：timeline 在 tasks done 之後才 run，ready 內容依完整清單的順序", async () => {
    const evs = await events(make(tracked({ listDelay: 40 }).reader));
    expect(idx(evs, "run", "timeline")).toBeGreaterThan(idx(evs, "done", "tasks"));
    const ready = evs.find((e) => e.type === "ready");
    expect(ready?.type === "ready" && ready.tasks.map((t) => t.number)).toEqual([1, 2, 3, 4]);
  });

  it("開著那批的時間線失敗：timeline 的 fail，原文，沒有 ready", async () => {
    const evs = await events(make(tracked({ listDelay: 40, failTimelineFor: 3 }).reader));
    expect(evs).toContainEqual({ type: "fail", key: "timeline", reason: "時間線 3 壞了" });
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("listOpenTasks 失敗：timeline 的 fail，原文，沒有 ready", async () => {
    const evs = await events(make(tracked({ failOpen: true }).reader));
    expect(evs).toContainEqual({ type: "fail", key: "timeline", reason: "開著的讀不到" });
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("已關那批的時間線失敗：同樣是 timeline 的 fail", async () => {
    const evs = await events(make(tracked({ failTimelineFor: 2 }).reader));
    expect(evs).toContainEqual({ type: "fail", key: "timeline", reason: "時間線 2 壞了" });
    expect(idx(evs, "ready")).toBe(-1);
  });

  it("noMajor 的篩選也套在開著那批：重大的開著任務不讀走過的路", async () => {
    const major: IssueRef = { ...issue(3), labels: ["fac-sev-major"] };
    const { reader, log } = tracked({ tasks: [issue(1), closed(2), major, closed(4)] });
    const res = await call(make(reader), "/api/load?seed-severity=no-major");
    const evs = (await res.text())
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => JSON.parse(l) as LoadEvent);
    expect(log).not.toContain("timeline 3");
    expect(evs).toContainEqual({ type: "done", key: "timeline", total: 3 });
    const ready = evs.find((e) => e.type === "ready");
    expect(ready?.type === "ready" && ready.tasks.map((t) => t.number)).toEqual([1, 2, 4]);
  });
});

describe("GET /api/load：先讀與後讀", () => {
  const slowSpecs: ReadSource["listSpecFiles"] = async (onProgress) => {
    await sleep(60);
    onProgress?.(1, 1);
    return [spec("specs/a/spec.json")];
  };

  it("一，listSpecFiles 慢：ready 仍在 specs 的 done 之前", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: slowSpecs })));
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "ready")).toBeLessThan(idx(evs, "done", "specs"));
  });

  it("二，tasks 事件只一次、在 ready 之後，內容跟 /api/tasks 一樣", async () => {
    const app = make(fakeReader({ listSpecFiles: slowSpecs }));
    const evs = await events(app);
    const laters = evs.filter((e) => e.type === "tasks");
    expect(laters).toHaveLength(1);
    expect(idx(evs, "tasks")).toBeGreaterThan(idx(evs, "ready"));
    expect(idx(evs, "tasks")).toBeGreaterThan(idx(evs, "done", "specs"));
    expect(idx(evs, "tasks")).toBeGreaterThan(idx(evs, "done", "traces"));
    const api = (await (await call(app, "/api/tasks")).json()) as { tasks: Task[] };
    expect(laters[0]?.type === "tasks" && laters[0].tasks).toEqual(api.tasks);
  });

  it("三，兩類在 ready 之前就完成：沒有 tasks 事件，ready 帶完整的", async () => {
    // 讓擋住進入的 pulls 慢，specs 與 traces 一定先完成
    const reader = fakeReader({
      listPulls: async (onProgress) => {
        await sleep(60);
        onProgress?.(0, 0);
        return [];
      },
    });
    const app = make(reader);
    const evs = await events(app);
    expect(idx(evs, "done", "specs")).toBeLessThan(idx(evs, "ready"));
    expect(idx(evs, "done", "traces")).toBeLessThan(idx(evs, "ready"));
    expect(idx(evs, "tasks")).toBe(-1);
    const ready = evs.find((e) => e.type === "ready");
    const api = (await (await call(app, "/api/tasks")).json()) as { tasks: Task[] };
    expect(ready?.type === "ready" && ready.tasks).toEqual(api.tasks);
  });

  it("四，specs 丟例外：有該類的 fail、串流沒提早結束、有 ready 與 relations、沒有 tasks 事件", async () => {
    const reader = fakeReader({
      listSpecFiles: async () => {
        await sleep(20);
        throw new Error("規格讀不了");
      },
    });
    const evs = await events(make(reader));
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "specs", reason: "規格讀不了" }]);
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "relations")).toBeGreaterThan(-1);
    // 動作紀錄成功、ready 時規格檔案還沒結束：規格失敗之後用成功的那一類重組，送一次。
    expect(evs.filter((e) => e.type === "tasks")).toHaveLength(1);
    expect(idx(evs, "tasks")).toBeGreaterThan(idx(evs, "ready"));
  });

  it("四，traces 丟例外：同樣只標 traces", async () => {
    const evs = await events(make(fakeReader(), true, () => {
      throw new Error("動作紀錄壞了");
    }));
    expect(evs).toContainEqual({ type: "fail", key: "traces", reason: "動作紀錄壞了" });
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "tasks")).toBe(-1);
  });

  it("五，擋住進入的四類各丟一次例外：有 fail、沒有 ready、串流關掉", async () => {
    const check = (evs: LoadEvent[], key: LoadKey) => {
      expect(evs).toContainEqual({ type: "fail", key, reason: "x" });
      expect(idx(evs, "ready")).toBe(-1);
      expect(idx(evs, "tasks")).toBe(-1);
    };
    const boom = async (key: LoadKey, patch: Partial<ReadSource>) =>
      check(await events(make({ ...fakeReader(), ...patch } as ReadSource)), key);
    const x = async () => {
      throw new Error("x");
    };
    await boom("tasks", { listTasks: x });
    await boom("pulls", { listPulls: x });
    await boom("timeline", { getTimeline: x });
    // console：讀控制台設定丟例外。串流要關掉，不能掛到別的類上
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader(),
      line: undefined,
      consoleInfo: () => {
        throw new Error("x");
      },
    });
    const text = await (await app.request("/api/load")).text();
    const evs = text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
    check(evs, "console");
    expect(evs.filter((e) => e.type === "fail")).toHaveLength(1);
  });

  it("用真資料再組一次丟例外：標在 tasks，原因原文，不標 specs，沒有 tasks 事件", async () => {
    // ready 時動作紀錄正常；規格檔案讀完之後才讓動作紀錄壞掉，這樣只有再組那一次丟例外。
    let armed = false;
    const reader = fakeReader({
      listSpecFiles: async () => {
        await sleep(60);
        armed = true;
        return [spec("specs/a/spec.json")];
      },
    });
    const evs = await events(
      make(reader, true, () => ({
        get: () => {
          if (armed) throw new Error("組不起來");
          return [];
        },
      })),
    );
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "tasks")).toBe(-1);
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "tasks", reason: "組不起來" }]);
  });

  it("六，空的規格與空的動作紀錄組任務清單不丟例外：0 筆與多筆", async () => {
    for (const tasks of [[], [issue(1), issue(2), issue(3)]]) {
      const evs = await events(make(fakeReader({ tasks, listSpecFiles: slowSpecs })));
      const ready = evs.find((e) => e.type === "ready");
      expect(ready?.type === "ready" && ready.tasks).toHaveLength(tasks.length);
      expect(evs.some((e) => e.type === "fail")).toBe(false);
    }
  });
});

describe("GET /api/load：重組只看成功的類", () => {
  const round: RoundRead = {
    id: "r1",
    started_at: "2026-01-02T00:00:00Z",
    result: "success",
    turns: 3,
    model: "m",
    tokens: 10,
    cost: 0.1,
    blocked: 0,
    duration_ms: 1000,
    tools: [],
  };
  const withRounds = (): TraceIndex => ({ get: () => [round] });
  const broken = (): TraceIndex => {
    throw new Error("動作紀錄壞了");
  };
  // 任務 1 有一道規格 generated 而且還沒核准，所以它在等廠主。
  const gateSpec: SpecFile = {
    path: "specs/a/spec.json",
    content: JSON.stringify({ issue: 1, approvals: { requirements: { generated: true, approved: false } } }),
    sha: "s",
  };
  const okSpecs: ReadSource["listSpecFiles"] = async () => [gateSpec];
  const badSpecs: ReadSource["listSpecFiles"] = async () => {
    throw new Error("規格讀不了");
  };
  const lateBadSpecs: ReadSource["listSpecFiles"] = async () => {
    await sleep(60);
    throw new Error("規格讀不了");
  };
  // 讓 ready 一定晚於兩類（擋住進入的 pulls 慢）。
  const slowPulls: ReadSource["listPulls"] = async (onProgress) => {
    await sleep(60);
    onProgress?.(0, 0);
    return [];
  };

  const readyTasks = (evs: LoadEvent[]): Task[] => {
    const r = evs.find((e) => e.type === "ready");
    if (r?.type !== "ready") throw new Error("沒有 ready");
    return r.tasks;
  };
  const waitingOf = (tasks: Task[]) => tasks.map((t) => [t.number, t.line.waiting]);
  const traced = (tasks: Task[]) => tasks.some((t) => t.line.stations.some((s) => s.trace !== null));
  const failKeys = (evs: LoadEvent[]) => evs.flatMap((e) => (e.type === "fail" ? [e.key] : []));

  it("規格檔案成功、動作紀錄失敗：ready 的等廠主與兩類都成功時相同，只有 traces 的 fail", async () => {
    const both = await events(make(fakeReader({ listSpecFiles: okSpecs })));
    const evs = await events(make(fakeReader({ listSpecFiles: okSpecs }), true, broken));
    const expected = waitingOf(readyTasks(both));
    expect(expected).toContainEqual([1, ["核准或退回 requirements"]]);
    expect(waitingOf(readyTasks(evs))).toEqual(expected);
    expect(failKeys(evs)).toEqual(["traces"]);
    expect(idx(evs, "tasks")).toBe(-1);
  });

  it("動作紀錄成功、規格檔案失敗：任務清單用了動作紀錄，只有 specs 的 fail", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: badSpecs }), true, withRounds));
    expect(traced(readyTasks(evs))).toBe(true);
    expect(waitingOf(readyTasks(evs)).every(([, w]) => (w as string[]).length === 0)).toBe(true);
    expect(failKeys(evs)).toEqual(["specs"]);
    expect(idx(evs, "tasks")).toBe(-1);
  });

  it("兩類都成功、都在 ready 之前結束：ready 帶完整的，沒有 tasks 事件", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: okSpecs, listPulls: slowPulls }), true, withRounds));
    expect(traced(readyTasks(evs))).toBe(true);
    expect(waitingOf(readyTasks(evs))).toContainEqual([1, ["核准或退回 requirements"]]);
    expect(idx(evs, "tasks")).toBe(-1);
  });

  it("兩類都成功、規格檔案在 ready 之後結束：送一次 tasks 事件，帶完整的", async () => {
    const slow: ReadSource["listSpecFiles"] = async () => {
      await sleep(60);
      return [gateSpec];
    };
    const evs = await events(make(fakeReader({ listSpecFiles: slow }), true, withRounds));
    expect(waitingOf(readyTasks(evs)).every(([, w]) => (w as string[]).length === 0)).toBe(true);
    const later = evs.filter((e) => e.type === "tasks");
    expect(later).toHaveLength(1);
    const t = later[0];
    expect(t?.type === "tasks" && waitingOf(t.tasks)).toContainEqual([1, ["核准或退回 requirements"]]);
    expect(t?.type === "tasks" && traced(t.tasks)).toBe(true);
  });

  it("兩類都失敗：ready 是空與空，沒有 tasks 事件", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: badSpecs }), true, broken));
    const tasks = readyTasks(evs);
    expect(traced(tasks)).toBe(false);
    expect(tasks.every((t) => t.line.waiting.length === 0)).toBe(true);
    expect(failKeys(evs).sort()).toEqual(["specs", "traces"]);
    expect(idx(evs, "tasks")).toBe(-1);
  });

  it("兩類都失敗、規格檔案在 ready 之後才失敗：仍沒有 tasks 事件", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: lateBadSpecs }), true, broken));
    expect(idx(evs, "tasks")).toBe(-1);
    expect(failKeys(evs).sort()).toEqual(["specs", "traces"]);
  });

  it("動作紀錄成功、規格檔案在 ready 之後才失敗：送一次 tasks 事件，用動作紀錄", async () => {
    const evs = await events(make(fakeReader({ listSpecFiles: lateBadSpecs }), true, withRounds));
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "ready")).toBeLessThan(idx(evs, "fail", "specs"));
    const later = evs.filter((e) => e.type === "tasks");
    expect(later).toHaveLength(1);
    const t = later[0];
    expect(t?.type === "tasks" && traced(t.tasks)).toBe(true);
    expect(failKeys(evs)).toEqual(["specs"]);
  });

  it("重組不呼叫任何讀取：每個讀取各一次", async () => {
    const calls: Record<string, number> = {};
    const base = fakeReader({
      tasks: [issue(1), issue(2)],
      listSpecFiles: async () => {
        await sleep(60);
        return [gateSpec];
      },
    });
    const counted = Object.fromEntries(
      (["listTasks", "listPulls", "listSpecFiles", "getTimeline", "getRelations"] as const).map((k) => [
        k,
        (...a: unknown[]) => {
          calls[k] = (calls[k] ?? 0) + 1;
          return (base[k] as (...x: unknown[]) => unknown)(...a);
        },
      ]),
    );
    const evs = await events(make({ ...base, ...counted } as ReadSource, true, withRounds));
    expect(evs.filter((e) => e.type === "tasks")).toHaveLength(1);
    expect(calls).toEqual({ listTasks: 1, listPulls: 1, listSpecFiles: 1, getTimeline: 2, getRelations: 2 });
  });
});

describe("GET /api/load：合併佇列早一步讀", () => {
  const okQueue = { status: "ok", entries: [] } as unknown as Awaited<ReturnType<ReadSource["getMergeQueue"]>>;

  it("走過的路被拖慢：getMergeQueue 被呼叫的時間早於走過的路完成", async () => {
    const base = fakeReader({ timelineDelayMs: 150 });
    let queueAt = 0;
    let timelineDoneAt = 0;
    const reader = {
      ...base,
      getMergeQueue: async () => {
        queueAt = Date.now();
        return okQueue;
      },
      getTimeline: async (...a: Parameters<ReadSource["getTimeline"]>) => {
        const r = await base.getTimeline(...a);
        timelineDoneAt = Date.now();
        return r;
      },
    } as ReadSource;
    await events(make(reader));
    expect(queueAt).toBeGreaterThan(0);
    expect(timelineDoneAt).toBeGreaterThan(0);
    expect(queueAt).toBeLessThan(timelineDoneAt);
  });

  it("ready 的任務內容與合併佇列照舊（任務清單與 /api/tasks 一致）", async () => {
    const app = make(fakeReader({ timelineDelayMs: 20 }));
    const evs = await events(app);
    const ready = evs.find((e) => e.type === "ready");
    const tasks = (await (await call(app, "/api/tasks")).json()) as { tasks: Task[] };
    const later = evs.find((e) => e.type === "tasks");
    expect(later?.type === "tasks" ? later.tasks : ready?.type === "ready" ? ready.tasks : null).toEqual(tasks.tasks);
  });

  it("合併佇列讀不到：照常送 ready，沒有 fail", async () => {
    const reader = {
      ...fakeReader(),
      getMergeQueue: async () => {
        throw new Error("讀不到");
      },
    } as ReadSource;
    const evs = await events(make(reader));
    expect(idx(evs, "ready")).toBeGreaterThanOrEqual(0);
    expect(evs.some((e) => e.type === "fail")).toBe(false);
  });

  it("走過的路失敗、合併佇列永不完成：收得到 fail，不多等，沒有未處理的 rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      const reader = {
        ...fakeReader(),
        getTimeline: async () => {
          throw new Error("走過的路壞了");
        },
        getMergeQueue: () => new Promise<never>(() => {}),
      } as ReadSource;
      const t0 = Date.now();
      const evs = await events(make(reader));
      expect(Date.now() - t0).toBeLessThan(2000);
      expect(evs.some((e) => e.type === "fail" && e.key === "timeline")).toBe(true);
      expect(idx(evs, "ready")).toBe(-1);
      await sleep(50);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("走過的路失敗、合併佇列也失敗：沒有未處理的 rejection", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      const reader = {
        ...fakeReader(),
        getTimeline: async () => {
          await sleep(30);
          throw new Error("走過的路壞了");
        },
        getMergeQueue: async () => {
          throw new Error("佇列壞了");
        },
      } as ReadSource;
      await events(make(reader));
      await sleep(50);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("GET /api/load：用時行", () => {
  const capture = () => {
    const lines: MonitorLogLine[] = [];
    return { lines, writer: { write: (l: MonitorLogLine) => void lines.push(l) } as MonitorLogWriter };
  };
  const timingLines = (ls: MonitorLogLine[]) => ls.filter((l) => l.path === LOAD_TIMING_PATH);

  it("打開一次後日誌多一行用時行，兩個欄位是非負整數", async () => {
    const { lines, writer } = capture();
    await events(make(fakeReader(), true, undefined, writer));
    const t = timingLines(lines);
    expect(t).toHaveLength(1);
    const row = t[0] as unknown as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(["assemble_ms", "kind", "path", "queue_ms", "status", "t"]);
    for (const k of ["queue_ms", "assemble_ms"]) {
      expect(Number.isInteger(row[k])).toBe(true);
      expect(row[k] as number).toBeGreaterThanOrEqual(0);
    }
    expect(row.status).toBe(200);
    expect(row.kind).toBe("");
  });

  it("queue_ms 量的是合併佇列自己讀了多久", async () => {
    const { lines, writer } = capture();
    const reader = {
      ...fakeReader(),
      getMergeQueue: async () => {
        await sleep(80);
        return { status: "ok", entries: [] };
      },
    } as unknown as ReadSource;
    await events(make(reader, true, undefined, writer));
    const row = timingLines(lines)[0] as unknown as { queue_ms: number };
    expect(row.queue_ms).toBeGreaterThanOrEqual(70);
  });

  it("組任務丟例外時也寫一行，assemble_ms 仍是非負整數", async () => {
    const { lines, writer } = capture();
    const boom = () => ({
      get: () => {
        throw new Error("組不起來");
      },
    });
    const evs = await events(make(fakeReader({ tasks: [issue(1)] }), true, boom, writer));
    expect(evs.some((e) => e.type === "fail" && e.key === "tasks")).toBe(true);
    const t = timingLines(lines);
    expect(t).toHaveLength(1);
    expect(Number.isInteger((t[0] as unknown as { assemble_ms: number }).assemble_ms)).toBe(true);
  });

  it("沒有寫入器就不寫，也不報錯", async () => {
    const evs = await events(make(fakeReader()));
    expect(idx(evs, "ready")).toBeGreaterThanOrEqual(0);
  });

  it("日誌裡沒有任務內容", async () => {
    const { lines, writer } = capture();
    await events(make(fakeReader({ tasks: [issue(7)] }), true, undefined, writer));
    const text = JSON.stringify(lines);
    expect(text).not.toContain("title");
    expect(text).not.toContain("etag");
  });
});

describe("GET /api/load：內容跟既有三條路由一樣", () => {
  it("ready 的 info 與 tasks、relations 的 body 對得上 /api/console、/api/tasks、/api/relations", async () => {
    const reader = fakeReader({
      tasks: [issue(1), issue(2), issue(3)],
      relations: { 1: { ...none, sub_issues: [2] }, 2: { ...none, parent: 1, blocked_by: [3] }, 3: none },
    });
    const app = make(reader);
    const evs = await events(app);
    const ready = evs.find((e) => e.type === "ready");
    const rel = evs.find((e) => e.type === "relations");
    const info = (await (await call(app, "/api/console")).json()) as Console;
    const tasks = (await (await call(app, "/api/tasks")).json()) as { tasks: Task[] };
    const relations = (await (await call(app, "/api/relations")).json()) as RelationsResponse;
    expect(ready?.type === "ready" && ready.info).toEqual(info);
    // 最後生效的任務清單：有 tasks 事件就是它，沒有就是 ready 帶的。
    const later = evs.find((e) => e.type === "tasks");
    expect(later?.type === "tasks" ? later.tasks : ready?.type === "ready" ? ready.tasks : null).toEqual(tasks.tasks);
    expect(rel?.type === "relations" && rel.body).toEqual(relations);
  });
});

describe("GET /api/load：seed-fail（預覽造失敗）", () => {
  const MSG = "預覽模擬的讀取失敗";
  const get = async (source: "seed" | "github", query: string, timelineDelayMs?: number): Promise<LoadEvent[]> => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader({ timelineDelayMs }),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source, now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
      source,
    });
    const text = await (await app.request(`/api/load${query}`)).text();
    return text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
  };

  it("seed 模式 seed-fail=specs：specs 是 fail、串流不中斷、仍有 ready，traces 照常", async () => {
    const evs = await get("seed", "?seed-fail=specs");
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "specs", reason: MSG }]);
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "relations")).toBeGreaterThan(-1);
    expect(idx(evs, "done", "traces")).toBeGreaterThan(-1);
  });

  it("seed 模式 seed-fail=traces：只有 traces 是 fail", async () => {
    const evs = await get("seed", "?seed-fail=traces");
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "traces", reason: MSG }]);
    expect(idx(evs, "done", "specs")).toBeGreaterThan(-1);
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
  });

  it("seed 模式 seed-fail=specs,traces：兩類都是 fail，仍有 ready", async () => {
    const evs = await get("seed", "?seed-fail=specs,traces");
    expect(evs.filter((e) => e.type === "fail")).toEqual([
      { type: "fail", key: "specs", reason: MSG },
      { type: "fail", key: "traces", reason: MSG },
    ]);
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
  });

  it("不認得的值等同沒帶", async () => {
    for (const q of ["?seed-fail=pulls,tasks", "?seed-fail="]) {
      const evs = await get("seed", q);
      expect(evs.some((e) => e.type === "fail")).toBe(false);
    }
    const mixed = await get("seed", "?seed-fail=pulls,specs");
    expect(mixed.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "specs", reason: MSG }]);
  });

  it("seed 模式 seed-fail=relations、relations-once：relations 是 fail，沒有 relations 事件，ready 照送", async () => {
    for (const q of ["?seed-fail=relations", "?seed-fail=relations-once"]) {
      const evs = await get("seed", q);
      expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "relations", reason: MSG }]);
      expect(evs.some((e) => e.type === "relations")).toBe(false);
      expect(idx(evs, "ready")).toBeGreaterThan(-1);
    }
  });

  it("seed 模式 seed-fail=relations、relations-once：模擬的失敗不會變成沒處理的 rejection（會讓 server 結束）", async () => {
    const seen: unknown[] = [];
    const on = (e: unknown): void => {
      seen.push(e);
    };
    process.on("unhandledRejection", on);
    try {
      for (const q of ["?seed-fail=relations", "?seed-fail=relations-once"]) {
        await get("seed", q, 20);
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      process.off("unhandledRejection", on);
    }
    expect(seen).toEqual([]);
  });

  it("github 模式帶 relations、relations-once：被忽略，relations 照讀", async () => {
    for (const q of ["?seed-fail=relations", "?seed-fail=relations-once"]) {
      const evs = await get("github", q);
      const rel = evs.find((e) => e.type === "relations");
      expect(rel?.type === "relations" && rel.body.status).toBe("ok");
      expect(evs.some((e) => e.type === "fail")).toBe(false);
    }
  });

  it("seed 模式 seed-fail=relations-no-credential：送 no-credential 的 relations 事件，沒有 fail，其餘照常", async () => {
    const evs = await get("seed", "?seed-fail=relations-no-credential");
    expect(evs.some((e) => e.type === "fail")).toBe(false);
    const rel = evs.find((e) => e.type === "relations");
    expect(rel?.type === "relations" && rel.body).toEqual({ status: "no-credential", relations: {} });
    expect(idx(evs, "ready")).toBeGreaterThan(-1);
    expect(idx(evs, "done", "relations")).toBeGreaterThan(-1);
  });

  it("seed 模式 seed-fail=relations-no-credential,specs：兩個都生效", async () => {
    const evs = await get("seed", "?seed-fail=relations-no-credential,specs");
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "specs", reason: MSG }]);
    const rel = evs.find((e) => e.type === "relations");
    expect(rel?.type === "relations" && rel.body.status).toBe("no-credential");
  });

  it("github 模式帶 relations-no-credential：被忽略，relations 照讀", async () => {
    const evs = await get("github", "?seed-fail=relations-no-credential");
    const rel = evs.find((e) => e.type === "relations");
    expect(rel?.type === "relations" && rel.body.status).toBe("ok");
    expect(evs.some((e) => e.type === "fail")).toBe(false);
  });

  it("沒有傳 source 帶 relations-no-credential：被忽略", async () => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader(),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source: "seed", now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
    });
    const text = await (await app.request("/api/load?seed-fail=relations-no-credential")).text();
    expect(text).not.toContain("no-credential");
  });

  it("github 模式帶同一個參數：沒有任何 fail，事件跟不帶時一樣", async () => {
    const withParam = await get("github", "?seed-fail=specs,traces");
    const without = await get("github", "");
    expect(withParam.some((e) => e.type === "fail")).toBe(false);
    expect(withParam.map((e) => e.type).sort()).toEqual(without.map((e) => e.type).sort());
  });

  it("沒有傳 source：不看參數", async () => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader(),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source: "seed", now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
    });
    const text = await (await app.request("/api/load?seed-fail=specs")).text();
    expect(text).not.toContain('"type":"fail"');
  });
});

describe("GET /api/load：seed-severity（預覽情境：沒有任何重大）", () => {
  const sev = (number: number, labels: string[]): IssueRef => ({ ...issue(number), labels });
  const tasks = [
    sev(1, ["fac-sev-major"]),
    sev(2, ["fac-sev-normal"]),
    sev(3, []),
    sev(4, ["fac-sev-normal", "fac-sev-major"]),
    sev(5, ["fac-sev-major", "fac-ready"]),
  ];
  const get = async (source: "seed" | "github", query: string): Promise<number[]> => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader({ tasks }),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source, now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
      source,
    });
    const text = await (await app.request(`/api/load${query}`)).text();
    const evs = text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
    const ready = evs.find((e) => e.type === "ready");
    if (ready?.type !== "ready") throw new Error("沒有 ready");
    const later = evs.find((e) => e.type === "tasks");
    return (later?.type === "tasks" ? later.tasks : ready.tasks).map((t) => t.number);
  };

  it("seed 模式 seed-severity=no-major：拿掉 level 為 major 的，其他都在（矛盾的 level 是 null，留著）", async () => {
    expect(await get("seed", "?seed-severity=no-major")).toEqual([2, 3, 4]);
  });

  it("不帶、帶別的值：任務都在", async () => {
    for (const q of ["", "?seed-severity=", "?seed-severity=major", "?seed-severity=No-Major", "?seed-severity=no-major,x"]) {
      expect(await get("seed", q)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it("github 模式帶 no-major：不讀這個參數，任務都在", async () => {
    expect(await get("github", "?seed-severity=no-major")).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("GET /api/load：seed-load-slow（預覽情境：整座工廠讀得慢）", () => {
  const KEYS: LoadKey[] = ["tasks", "pulls", "specs", "traces", "timeline", "relations"];
  // 每一類 run 到 done 花了多久（毫秒）。
  const spans = async (source: "seed" | "github", query: string): Promise<Partial<Record<LoadKey, number>>> => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: fakeReader(),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source, now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
      source,
    });
    const res = await app.request(`/api/load${query}`);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    const runAt: Partial<Record<LoadKey, number>> = {};
    const out: Partial<Record<LoadKey, number>> = {};
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) {
        const e = JSON.parse(l) as LoadEvent;
        if (e.type === "run") runAt[e.key] = Date.now();
        if (e.type === "done" && runAt[e.key] !== undefined) out[e.key] = Date.now() - runAt[e.key]!;
      }
    }
    return out;
  };

  it("seed 模式帶 seed-load-slow=300：每一類都延遲", async () => {
    const s = await spans("seed", "?seed-load-slow=300");
    for (const k of KEYS) expect(s[k], k).toBeGreaterThanOrEqual(280);
  });

  it("github 模式帶了不延遲", async () => {
    const s = await spans("github", "?seed-load-slow=300");
    for (const k of KEYS) expect(s[k], k).toBeLessThan(150);
  });

  it("不帶、帶非整數：不延遲", async () => {
    for (const q of ["", "?seed-load-slow=", "?seed-load-slow=abc", "?seed-load-slow=-5", "?seed-load-slow=1.5"]) {
      const s = await spans("seed", q);
      for (const k of KEYS) expect(s[k], `${q} ${k}`).toBeLessThan(150);
    }
  });

  it("超過上限的值被夾住", () => {
    expect(seedLoadSlowMs("99999")).toBe(5000);
    expect(seedLoadSlowMs("5000")).toBe(5000);
    expect(seedLoadSlowMs("1000")).toBe(1000);
    expect(seedLoadSlowMs("0")).toBe(0);
    expect(seedLoadSlowMs(undefined)).toBe(0);
  });
});

describe("GET /api/load：seed-board（預覽情境：產線圖沒有任務）", () => {
  const lab = (number: number, labels: string[], state: "open" | "closed" = "open"): IssueRef => ({ ...issue(number), labels, state });
  const tasks = [
    lab(1, []), // 沒有狀態標籤，落在分辨
    lab(2, ["fac-ready"]), // 中帶
    lab(3, ["fac-needs-info"]), // 待補充
    lab(4, ["fac-needs-decision"]), // 待裁決
    lab(5, ["fac-wont-do"]), // 不處理
    lab(6, ["fac-evidence"]), // 驗證關卡
    lab(7, ["fac-wont-do"], "closed"), // 關掉的
    lab(8, [], "closed"),
  ];
  // 補送的 tasks 事件要有：traces 先到，specs 晚到失敗，ready 之前沒有兩類都結束。
  const get = async (source: "seed" | "github", query: string, late = false): Promise<number[]> => {
    const app = new Hono();
    registerLoadRoutes(app, {
      reader: {
        ...fakeReader({ tasks }),
        ...(late
          ? {
              listSpecFiles: async () => {
                await sleep(60);
                return [];
              },
            }
          : {}),
      } as ReadSource,
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      consoleInfo: () => ({ repo: "a/b", has_credential: false, source, now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
      source,
    });
    const text = await (await app.request(`/api/load${query}`)).text();
    const evs = text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
    const ready = evs.find((e) => e.type === "ready");
    if (ready?.type !== "ready") throw new Error("沒有 ready");
    const later = evs.find((e) => e.type === "tasks");
    if (late && later?.type !== "tasks") throw new Error("沒有補送的 tasks 事件");
    return (later?.type === "tasks" ? later.tasks : ready.tasks).map((t) => t.number);
  };

  it("下帶四框與 layout.ts 的 CELLS 裡 row 是 bottom 的框相同", () => {
    expect([...BOTTOM_BOXES]).toEqual(CELLS.filter((c) => c.row === "bottom").map((c) => c.box));
  });

  it("empty：開著的任務都拿掉，關掉的仍在", async () => {
    expect(await get("seed", "?seed-board=empty")).toEqual([7, 8]);
  });

  it("bottom-empty：待補充、待裁決、不處理、異常的開著任務拿掉，其他都在", async () => {
    expect(await get("seed", "?seed-board=bottom-empty")).toEqual([1, 2, 6, 7, 8]);
  });

  it("其他值與空值：任務都在", async () => {
    for (const q of ["", "?seed-board=", "?seed-board=Empty", "?seed-board=all", "?seed-board=empty,bottom-empty"]) {
      expect(await get("seed", q)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    }
  });

  it("github 模式帶 empty：不讀這個參數，任務都在", async () => {
    expect(await get("github", "?seed-board=empty")).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("補送的 tasks 事件也是濾過的", async () => {
    expect(await get("seed", "?seed-board=empty", true)).toEqual([7, 8]);
    expect(await get("seed", "?seed-board=bottom-empty", true)).toEqual([1, 2, 6, 7, 8]);
  });

  it("與 seed-severity 並存", async () => {
    expect(await get("seed", "?seed-severity=no-major&seed-board=empty")).toEqual([7, 8]);
  });
});

describe("GET /api/load：守衛", () => {
  it("Host 不是本機：擋掉", async () => {
    const res = await call(make(fakeReader()), "/api/load", { Host: "evil.example" });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("Host 是 localhost:<埠>：放行（跟既有路由一樣經過 guard）", async () => {
    const res = await call(make(fakeReader()), "/api/load", { Host: `localhost:${PORT}` });
    expect(res.status).toBe(200);
  });

  it("回應文字掃不到權杖的樣子", async () => {
    const app = make(fakeReader());
    const text = await (await call(app, "/api/load")).text();
    expect(text).not.toMatch(/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|Bearer\s/);
  });
});
