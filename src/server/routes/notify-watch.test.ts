import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pendingGates } from "../../shared/gate-notify.ts";
import type { PollResponse } from "../../shared/model.ts";
import type { NotifyWatchResponse } from "../../shared/notify-watch.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource, SpecFile, TimelineEvent } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const SEED_NOW = readFileSync(join(seedDir, "now.txt"), "utf8").trim();

const line = () => ({
  table,
  account: "seed-owner",
  dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
  traces: () => ({ get: () => [] as never[] }),
});

interface Clock {
  ms: number;
}

function make(reader: ReadSource | undefined, clock: Clock, source: "seed" | "github" = "seed") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => new Date(clock.ms).toISOString(),
    seedDir,
    ...(reader ? { reader, line: line() } : {}),
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });
const watch = async (app: ReturnType<typeof make>, qs = ""): Promise<NotifyWatchResponse> =>
  (await (await get(app, `/api/notify-watch${qs}`)).json()) as NotifyWatchResponse;

// 計數用的假來源：只有開著的版本，讀取次數記在 counts。
const T = Date.parse("2026-12-11T00:00:00.000Z");
const SPEC: SpecFile = { path: "specs/x/requirements.md", content: "", sha: "s1" };
function countingReader(counts: Record<string, number>, state: { fail?: string } = {}): ReadSource {
  const seed = createSeedSource(seedDir);
  const mk = (n: number, st: "open" | "closed"): IssueRef => ({
    number: n,
    title: `範例：通知 ${n}`,
    body: "",
    state: st,
    labels: st === "open" ? ["fac-needs-decision"] : [],
    created_at: new Date(T - 86_400_000).toISOString(),
    updated_at: new Date(T - 3_600_000).toISOString(),
  });
  const base = {
    ...seed,
    listTasks: async () => [mk(1001, "open"), mk(1002, "open"), mk(1003, "closed")],
    listOpenTasks: async () => {
      if (state.fail) throw new Error(state.fail);
      return [mk(1001, "open"), mk(1002, "open")];
    },
    listOpenPullsLight: async (): Promise<PullInfo[]> => [],
    listSpecFilesLight: async (): Promise<SpecFile[]> => [SPEC],
    listSpecFiles: async (): Promise<SpecFile[]> => [SPEC],
    getTimeline: async (n: number): Promise<TimelineEvent[]> => [
      { type: "labeled", label: "fac-needs-decision", at: new Date(T - 60_000 * (n - 1000)).toISOString(), actor: "x" },
    ],
  } as ReadSource;
  return new Proxy(base, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function") return v;
      return (...args: unknown[]) => {
        counts[String(prop)] = (counts[String(prop)] ?? 0) + 1;
        return (v as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("GET /api/notify-watch", () => {
  it("回 200，tasks 全是開著的，不快取", async () => {
    const counts: Record<string, number> = {};
    const app = make(countingReader(counts), { ms: T }, "github");
    const res = await get(app, "/api/notify-watch");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as NotifyWatchResponse;
    expect(body.tasks.map((t) => t.number).sort()).toEqual([1001, 1002]);
    expect(body.tasks.every((t) => t.state === "open")).toBe(true);
  });

  it("每筆任務帶 place、status_labels、gate_labels（手機泡泡判親自決定要用）", async () => {
    const app = make(countingReader({}), { ms: T }, "github");
    const body = await watch(app);
    expect(body.tasks.length).toBeGreaterThan(0);
    for (const t of body.tasks) {
      expect(t.place).toBeDefined();
      expect(Array.isArray(t.status_labels)).toBe(true);
      expect(Array.isArray(t.gate_labels)).toBe(true);
    }
  });

  it("沒有 reader 回 404；查詢字串超過 8 KB 回 414", async () => {
    expect((await get(make(undefined, { ms: T }), "/api/notify-watch")).status).toBe(404);
    const app = make(countingReader({}), { ms: T }, "github");
    expect((await get(app, `/api/notify-watch?junk=${"a".repeat(8200)}`)).status).toBe(414);
  });

  it("同一份任務算出的 pendingGates 與 /api/poll 的相同（seed 全部資料）", async () => {
    const clock = { ms: Date.parse(SEED_NOW) };
    const app = make(createSeedSource(seedDir), clock);
    const poll = (await (await get(app, "/api/poll")).json()) as PollResponse;
    const w = await watch(app);
    expect(pendingGates(w.tasks)).toEqual(pendingGates(poll.tasks));
    expect(pendingGates(w.tasks).length).toBeGreaterThan(0);
  });

  it("讀失敗：沒舊的回 502 且訊息不含路徑；有舊的回舊的", async () => {
    const state: { fail?: string } = { fail: "ENOENT /home/secret/dir/file.json" };
    const clock = { ms: T };
    const app = make(countingReader({}, state), clock, "github");
    const bad = await get(app, "/api/notify-watch");
    expect(bad.status).toBe(502);
    expect(await bad.text()).not.toContain("/home/secret");

    delete state.fail;
    expect((await watch(app)).tasks.length).toBe(2);
    state.fail = "boom";
    clock.ms += 20_000; // 過期：背景重讀失敗，舊的留著
    const stale = await get(app, "/api/notify-watch");
    expect(stale.status).toBe(200);
    expect(((await stale.json()) as NotifyWatchResponse).tasks.length).toBe(2);
  });

  it("開著的 PR 清單讀失敗、沒有舊的：回 502，內文不含路徑", async () => {
    const reader = {
      ...countingReader({}),
      listOpenPullsLight: async (): Promise<PullInfo[]> => {
        throw new Error("ENOENT /home/secret/dir/pulls.json");
      },
    } as ReadSource;
    const res = await get(make(reader, { ms: T }, "github"), "/api/notify-watch");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("/home/secret");
  });

  it("時間線讀失敗、沒有舊的：回 502，內文不含路徑", async () => {
    const reader = {
      ...countingReader({}),
      getTimeline: async (): Promise<TimelineEvent[]> => {
        throw new Error("ENOENT /home/secret/dir/timeline.json");
      },
    } as ReadSource;
    const res = await get(make(reader, { ms: T }, "github"), "/api/notify-watch");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("/home/secret");
  });

  it("讀取丟的不是 Error（字串）：回 502", async () => {
    const reader = {
      ...countingReader({}),
      listOpenTasks: async (): Promise<IssueRef[]> => {
        throw "boom /home/secret/x";
      },
    } as ReadSource;
    const res = await get(make(reader, { ms: T }, "github"), "/api/notify-watch");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("/home/secret");
  });

  it("時間線讀失敗、暫存有舊的且已過期：回 200 與舊的那一份", async () => {
    const fail = { on: false };
    const base = countingReader({});
    const reader = {
      ...base,
      getTimeline: async (n: number): Promise<TimelineEvent[]> => {
        if (fail.on) throw new Error("timeline down");
        return base.getTimeline(n);
      },
    } as ReadSource;
    const clock = { ms: T };
    const app = make(reader, clock, "github");
    expect((await watch(app)).tasks.length).toBe(2);
    fail.on = true;
    clock.ms += 20_000;
    const stale = await get(app, "/api/notify-watch");
    expect(stale.status).toBe(200);
    expect(((await stale.json()) as NotifyWatchResponse).tasks.length).toBe(2);
  });

  it("seed 模式帶讓模擬失敗的參數：回 200，不是 502", async () => {
    const app = make(createSeedSource(seedDir), { ms: Date.parse(SEED_NOW) });
    const res = await get(app, "/api/notify-watch?step=1&seed-script=fail");
    expect(res.status).toBe(200);
  });

  it("/api/poll 讀完餵暫存：10 秒內打 /api/notify-watch 只有開著清單多讀 1 次（算外迴圈狀況）", async () => {
    const counts: Record<string, number> = {};
    const clock = { ms: T };
    const app = make(countingReader(counts), clock, "github");
    expect((await get(app, "/api/poll")).status).toBe(200);
    const before = { ...counts };
    clock.ms += 5_000;
    const w = await watch(app);
    expect(w.tasks.map((t) => t.number).sort()).toEqual([1001, 1002]);
    // PR、時間線、規格照舊 0 次新讀取。
    expect(counts).toEqual({ ...before, listOpenTasks: before["listOpenTasks"]! + 1 });
  });

  it("模擬過的來源不讀也不餵暫存", async () => {
    const clock = { ms: Date.parse(SEED_NOW) };
    const app = make(createSeedSource(seedDir), clock);
    const noSim = await watch(app);
    await watch(app, "?step=1&seed-script=gate-arrives");
    // 模擬那一次不污染暫存：之後不帶參數，內容與沒模擬時相同。
    expect(await watch(app)).toEqual(noSim);
  });
});

describe("GET /api/notify-watch：外迴圈狀況", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  const outerTask: IssueRef = {
    number: 90,
    title: "範例：外迴圈",
    body: "",
    state: "open",
    labels: ["fac-outer"],
    created_at: new Date(T - 86_400_000).toISOString(),
    updated_at: new Date(T - 3_600_000).toISOString(),
  };

  function outerApp(clock: Clock, reader?: ReadSource) {
    const dir = mkdtempSync(join(tmpdir(), "notify-outer-"));
    dirs.push(dir);
    const write = (stage: string) => writeFileSync(join(dir, "90.json"), JSON.stringify({ issue: 90, stage }));
    write("find");
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => new Date(clock.ms).toISOString(),
      reader: reader ?? ({ ...countingReader({}), listOpenTasks: async () => [outerTask], getTimeline: async () => [] } as ReadSource),
      line: line(),
      outerDir: dir,
    });
    return { app, write };
  }

  it("回應帶 outer；狀態檔改了，下一次回應就變", async () => {
    const clock = { ms: T };
    const { app, write } = outerApp(clock);
    expect((await watch(app)).outer).toMatchObject({ ok: true, ran: true, badge: { tone: "station" } });
    write("failed");
    clock.ms += 2_000;
    expect((await watch(app)).outer).toMatchObject({ ok: true, badge: { tone: "error" } });
  });

  it("?only=outer 只回 now 與 outer，不讀 PR 與時間線", async () => {
    const counts: Record<string, number> = {};
    const app = make(countingReader(counts), { ms: T }, "github");
    const res = await get(app, "/api/notify-watch?only=outer");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ now: new Date(T).toISOString(), outer: { ok: true, ran: false, badge: null } });
    expect(counts).toEqual({ listOpenTasks: 1 });
    // 沒有餵任務暫存：下一次一般請求照樣讀得到任務。
    expect((await watch(app)).tasks.length).toBe(2);
  });

  it("任務清單讀不到：?only=outer 回 ok: false；一般請求有舊任務就回舊的、outer 是 ok: false", async () => {
    const state: { fail?: string } = {};
    const clock = { ms: T };
    const app = make(countingReader({}, state), clock, "github");
    expect((await watch(app)).tasks.length).toBe(2);
    state.fail = "ENOENT /home/secret/x";
    clock.ms += 20_000;
    const only = await get(app, "/api/notify-watch?only=outer");
    expect(await only.json()).toEqual({ now: new Date(clock.ms).toISOString(), outer: { ok: false } });
    const stale = await watch(app);
    expect(stale.tasks.length).toBe(2);
    expect(stale.outer).toEqual({ ok: false });
  });

  it("沒有讀取來源：?only=outer 回 404", async () => {
    expect((await get(make(undefined, { ms: T }), "/api/notify-watch?only=outer")).status).toBe(404);
  });

  it("預覽的模擬來源直接讀，不併", async () => {
    const app = make(createSeedSource(seedDir), { ms: Date.parse(SEED_NOW) });
    expect((await watch(app, "?step=1&seed-script=gate-arrives")).outer).toEqual({ ok: true, ran: false, badge: null });
  });
});

// 背景通知不補讀 PR，合併過的任務看起來像沒有 PR。開著、帶 fac-evidence 的要照樣補讀。
describe("GET /api/notify-watch：合併過的任務", () => {
  const MERGED_AT = new Date(T - 3_600_000).toISOString();
  const issue = (n: number, label: string): IssueRef => ({
    number: n,
    title: `範例：通知 ${n}`,
    body: "",
    state: "open",
    labels: [label],
    created_at: new Date(T - 86_400_000).toISOString(),
    updated_at: new Date(T - 3_600_000).toISOString(),
  });
  const merged: PullInfo = {
    number: 3001,
    title: "",
    body: "",
    branch: "task/1001",
    state: "merged",
    head_sha: "abc1234",
    ci: "success",
    reviews: [],
    comments: [],
    merged_at: MERGED_AT,
  };
  // 1001 帶 fac-evidence，1002 帶 fac-needs-decision。兩筆的時間線都提到一個不在開著清單裡的 PR。
  function mergedReader(asked: number[]): ReadSource {
    const issues = [issue(1001, "fac-evidence"), issue(1002, "fac-needs-decision")];
    return {
      ...countingReader({}),
      listOpenTasks: async () => issues,
      getTimeline: async (n: number): Promise<TimelineEvent[]> => [
        { type: "labeled", label: issues[n - 1001]!.labels[0]!, at: MERGED_AT, actor: "x" },
        { type: "cross-referenced", pull_number: n + 2000, at: MERGED_AT },
      ],
      getPull: async (n: number) => {
        asked.push(n);
        return n === 3001 ? merged : undefined;
      },
    } as ReadSource;
  }

  it("是等上線，不算進通知；沒帶 fac-evidence 的任務照舊不補讀", async () => {
    const asked: number[] = [];
    const body = await watch(make(mergedReader(asked), { ms: T }, "github"));
    const t = body.tasks.find((x) => x.number === 1001);
    expect(t?.place?.ship).toBe("waiting");
    expect(t?.line.waiting_items).toEqual([]);
    expect(pendingGates(body.tasks).map((g) => g.number)).toEqual([1002]);
    expect(asked).toEqual([3001]);
  });

  it("請求預算：同一個已合併的 PR，5 分鐘內最多讀 1 次", async () => {
    const asked: number[] = [];
    const clock = { ms: T };
    const app = make(mergedReader(asked), clock, "github");
    // 最後一次是第 4 分 50 秒。
    for (let t = 0; t < 5 * 60_000; t += 10_000) {
      await watch(app);
      await flush();
      clock.ms += 10_000;
    }
    expect(asked).toEqual([3001]);
  });
});

describe("請求預算", () => {
  it("60 秒、3 個分頁每 10 秒各打一次：開著的任務與 PR 清單各不超過 8 次，規格與 getPull 為 0", async () => {
    const counts: Record<string, number> = {};
    const clock = { ms: T };
    const app = make(countingReader(counts), clock, "github");
    // 行程剛起讀一次規格並記住。預算從這之後算。
    await get(app, "/api/notify-watch");
    await flush();
    for (const k of Object.keys(counts)) delete counts[k];
    clock.ms += 10_000;

    for (let t = 0; t < 60_000; t += 10_000) {
      await Promise.all([get(app, "/api/notify-watch"), get(app, "/api/notify-watch"), get(app, "/api/notify-watch")]);
      await flush();
      clock.ms += 10_000;
    }
    expect(counts["listOpenTasks"] ?? 0).toBeLessThanOrEqual(8);
    expect(counts["listOpenPullsLight"] ?? 0).toBeLessThanOrEqual(8);
    expect(counts["listSpecFilesLight"] ?? 0).toBe(0);
    expect(counts["listSpecFiles"] ?? 0).toBe(0);
    expect(counts["getPull"] ?? 0).toBe(0);
    expect(counts["listOpenTasks"] ?? 0).toBeGreaterThan(0);
  });

  // 算外迴圈狀況每一次都重算。同時打的併成一次，錯開打的每個分頁一次。
  async function outerBudget(staggerMs: number): Promise<number> {
    const counts: Record<string, number> = {};
    const clock = { ms: T };
    const app = make(countingReader(counts), clock, "github");
    await get(app, "/api/notify-watch");
    await flush();
    for (const k of Object.keys(counts)) delete counts[k];
    clock.ms += 10_000;

    for (let t = 0; t < 60_000; t += 10_000) {
      const tab = async () => {
        await watch(app);
        await flush();
      };
      if (staggerMs === 0) {
        await Promise.all([tab(), tab(), tab()]);
        clock.ms += 10_000;
      } else {
        for (let i = 0; i < 3; i += 1) {
          await tab();
          clock.ms += staggerMs;
        }
        clock.ms += 10_000 - 3 * staggerMs;
      }
    }
    return counts["listOpenTasks"] ?? 0;
  }

  it("60 秒、3 個分頁同時打：listOpenTasks 不超過 8 次", async () => {
    const reads = await outerBudget(0);
    expect(reads).toBeGreaterThanOrEqual(6);
    expect(reads).toBeLessThanOrEqual(8);
  });

  it("60 秒、3 個分頁錯開打：listOpenTasks 不超過 19 次", async () => {
    const reads = await outerBudget(3_000);
    expect(reads).toBeGreaterThanOrEqual(18);
    expect(reads).toBeLessThanOrEqual(19);
  });

  it("沒有請求，60 秒內讀取為 0", async () => {
    const counts: Record<string, number> = {};
    const clock = { ms: T };
    make(countingReader(counts), clock, "github");
    clock.ms += 60_000;
    await new Promise((r) => setTimeout(r, 20));
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(0);
  });
});
