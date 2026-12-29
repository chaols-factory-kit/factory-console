import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { matchPulls } from "../line/pull.ts";
import { parseSeedTasks, visibleTasks } from "./seed-scope.ts";
import { createSeedSource } from "./seed.ts";
import { readSeedIssues, readSeedPulls, writeSeedIssues, writeSeedPulls } from "./seed-data.ts";

// 記下讀過哪幾個檔，行為不變。驗「清單外的檔案不讀內容」。
const reads = vi.hoisted(() => ({ paths: [] as string[] }));
vi.mock("../local/fs-cache.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../local/fs-cache.ts")>();
  const note =
    <A extends [string, ...unknown[]], R>(fn: (...a: A) => R) =>
    (...a: A): R => {
      reads.paths.push(a[0].replaceAll("\\", "/"));
      return fn(...a);
    };
  return {
    ...real,
    readTextCached: note(real.readTextCached),
    readBytesCached: note(real.readBytesCached),
    readJsonCached: note(real.readJsonCached),
  };
});

const SEED = resolve(import.meta.dirname, "..", "..", "..", "seed");

describe("parseSeedTasks", () => {
  it("逗號分開的正整數，去重、由小到大", () => {
    expect(parseSeedTasks("9701")).toEqual([9701]);
    expect(parseSeedTasks("12,3,12,7")).toEqual([3, 7, 12]);
  });

  it.each([undefined, null, "", "all", "abc", "1,abc", "1,", ",1", "0", "-3", "1.5", " 1", "1 ,2", "01", "1e3", "99999999999999999999"])(
    "%j 讀整包",
    (raw) => {
      expect(parseSeedTasks(raw)).toBeUndefined();
    },
  );
});

interface Rel {
  parent?: number;
  sub_issues?: number[];
  blocked_by?: number[];
}

const issue = (number: number, relations?: Rel, extra: Record<string, unknown> = {}) => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "open",
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
  timeline: [{ type: "labeled", label: "fac-ready", at: "2026-01-01T00:00:00Z", actor: "owner" }],
  ...(relations ? { relations } : {}),
  ...extra,
});

const pull = (number: number, branch: string, body = "") => ({
  number,
  title: `PR ${number}`,
  body,
  branch,
  state: "open",
  head_sha: "a".repeat(40),
  ci: "none",
  reviews: [],
  comments: [],
  diff: `diff --git a/${number} b/${number}`,
});

function put(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// 10 是 20 的主任務（寫在子任務那一邊），20 是 30 的主任務（寫在主任務那一邊）。
// 40 是 30 的子任務（第二層）。50 擋住 20。60 不相干。
function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "seed-scope-"));
  writeSeedIssues(dir, [
    issue(10),
    issue(20, { parent: 10, sub_issues: [30], blocked_by: [50] }),
    issue(30),
    issue(40, { parent: 30 }),
    issue(50),
    issue(60, { blocked_by: [20] }),
    issue(70, undefined, { hidden_until: "later" }),
  ]);
  writeSeedPulls(dir, [
    pull(120, "task/20"),
    pull(160, "task/60"),
    pull(161, "feature/x", "closes #30"),
    pull(162, "feature/y", "closes #50"),
  ]);
  for (const [name, n] of [["mine", 20], ["other", 60]] as const) {
    put(join(dir, "specs", name, "spec.json"), JSON.stringify({ issue: n }));
    put(join(dir, "specs", name, "design.md"), `# ${name}`);
    put(join(dir, "spec-versions", name, "design.md.json"), JSON.stringify([]));
  }
  put(join(dir, "specs", "broken", "spec.json"), "{");
  put(join(dir, "specs", "no-issue", "design.md"), "# x");
  put(join(dir, "update-log", "20.json"), JSON.stringify({ title: "二十" }));
  put(join(dir, "update-log", "60.json"), JSON.stringify({ title: "六十" }));
  for (const n of [120, 160]) {
    put(join(dir, "evidence", `pr-${n}`, "shots", "a.png"), "x");
    put(join(dir, "pull-details", `${n}.json`), JSON.stringify({ body: `細節 ${n}` }));
  }
  put(
    join(dir, "ci.json"),
    JSON.stringify({
      runs: {
        "task/20": [{ id: 1, workflow: "ci", status: "completed", conclusion: "success", at: "2026-01-01T00:00:00Z", url: "u", head_sha: "a" }],
        "task/60": [{ id: 2, workflow: "ci", status: "completed", conclusion: "success", at: "2026-01-01T00:00:00Z", url: "u", head_sha: "a" }],
      },
      commits: { "120": [{ sha: "a", message: "二十", at: "x", url: "u" }], "160": [{ sha: "b", message: "六十", at: "x", url: "u" }] },
    }),
  );
  put(
    join(dir, "merge-queue.json"),
    JSON.stringify({
      entries: [
        { position: 1, pull: 160, state: "queued" },
        { position: 2, pull: 120, state: "queued" },
      ],
      trails: {
        "120": [{ kind: "enqueued", at: "2026-01-01T00:00:00Z" }],
        "160": [{ kind: "enqueued", at: "2026-01-01T00:00:00Z" }],
      },
      merged: { "160": "2026-01-02T00:00:00Z" },
    }),
  );
  return dir;
}

const sorted = (s: Iterable<number>) => [...s].sort((a, b) => a - b);

describe("visibleTasks", () => {
  it("清單加主任務與子任務各一層，兩邊任一邊寫關係都算", () => {
    const dir = fixture();
    // 20 的主任務 10 寫在 20 這邊；子任務 30 寫在 20 這邊。40 是第二層，50、60 是先後關係。
    expect(sorted(visibleTasks(dir, [20]))).toEqual([10, 20, 30]);
    // 30 的主任務 20 只寫在 20 的 sub_issues；子任務 40 只寫在 40 的 parent。
    expect(sorted(visibleTasks(dir, [30]))).toEqual([20, 30, 40]);
    // 10 的子任務 20 只寫在 20 的 parent。
    expect(sorted(visibleTasks(dir, [10]))).toEqual([10, 20]);
  });

  it("清單裡沒有的編號略過；主任務指到不存在的編號也不算", () => {
    const dir = fixture();
    expect(sorted(visibleTasks(dir, [999]))).toEqual([]);
    expect(sorted(visibleTasks(dir, [999, 50]))).toEqual([50]);
  });
});

describe("createSeedSource 的 only", () => {
  const scoped = (dir: string, listed: number[], delayMs = 0) =>
    createSeedSource(dir, { only: visibleTasks(dir, listed), delayMs });

  it("任務清單、單一任務、時間線、隱藏任務只有看得到的", async () => {
    const src = scoped(fixture(), [20]);
    expect((await src.listTasks()).map((t) => t.number)).toEqual([10, 20, 30]);
    expect((await src.listOpenTasks()).map((t) => t.number)).toEqual([10, 20, 30]);
    expect((await src.getTask(20)).kind).toBe("found");
    expect((await src.getTask(60)).kind).toBe("deleted");
    expect((await src.getTimeline(20)).length).toBe(1);
    expect(await src.getTimeline(60)).toEqual([]);
    expect(await src.listHiddenTasks!()).toEqual([]);
    expect((await scoped(fixture(), [70]).listHiddenTasks!()).map((t) => t.number)).toEqual([70]);
  });

  it("關係照原檔回編號，不刪清單外的；擋住的照整包算", async () => {
    const src = scoped(fixture(), [20]);
    expect(await src.getRelations(20)).toEqual({ parent: 10, sub_issues: [30], blocked_by: [50], mentioned_by: [] });
    expect(await src.getBlocking(20)).toEqual([60]);
    expect(await src.getRelations(60)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("PR 只有配得上看得到的任務的；清單外的 PR 細節回空的", async () => {
    const src = scoped(fixture(), [20]);
    const progress: [number, number][] = [];
    expect((await src.listPulls((d, t) => progress.push([d, t]))).map((p) => p.number)).toEqual([120, 161]);
    expect(progress.at(-1)).toEqual([2, 2]);
    expect((await src.getPull(120))?.number).toBe(120);
    expect(await src.getPull(160)).toBeUndefined();
    expect(await src.listPullsForTask(60)).toEqual([]);
    expect(await src.getDiff(120)).toBeDefined();
    expect(await src.getDiff(160)).toBeUndefined();
    expect(await src.getPullDetail(120)).toMatchObject({ body: "細節 120" });
    expect(await src.getPullDetail(160)).toMatchObject({ status: "ok", body: "", files: [], change_request: null, round_notes: [] });
    expect((await src.listEvidence(120)).length).toBe(1);
    expect(await src.listEvidence(160)).toEqual([]);
    expect(await src.readEvidence(120, "shots/a.png")).toBeDefined();
    expect(await src.readEvidence(160, "shots/a.png")).toBeUndefined();
    expect((await src.listPullCommits!(120)).length).toBe(1);
    expect(await src.listPullCommits!(160)).toEqual([]);
    expect((await src.listCiRuns!("task/20")).length).toBe(1);
    expect(await src.listCiRuns!("task/60")).toEqual([]);
  });

  it("合併佇列只留看得到的 PR，位置號碼不重編", async () => {
    const src = scoped(fixture(), [20]);
    expect(await src.getMergeQueue()).toEqual({ status: "ok", entries: [{ position: 2, pull: 120, state: "queued" }] });
    expect(await src.getQueueTrail(120)).toMatchObject({ enqueued: 1 });
    const hidden = await src.getQueueTrail(160);
    expect(hidden).toEqual({ status: "ok", events: [], enqueued: 0, removed: 0 });
  });

  it("規格只有 issue 看得到的資料夾；更新日誌只有看得到的編號", async () => {
    const src = scoped(fixture(), [20]);
    const paths = (await src.listSpecFiles()).map((f) => f.path).sort();
    expect(paths).toEqual(["docs/update-log/20.json", "specs/mine/design.md", "specs/mine/spec.json"]);
    expect((await src.listSpecFilesLight!(new Map())).map((f) => f.path).sort()).toEqual(paths);
    expect(await src.readSpecVersions!("specs/mine/design.md")).toEqual([]);
    await expect(src.readSpecVersions!("specs/other/design.md")).rejects.toThrow("預覽沒有這一份的歷史版本");
  });

  it("清單裡的編號全不存在：空的工廠", async () => {
    const src = scoped(fixture(), [999]);
    expect(await src.listTasks()).toEqual([]);
    expect(await src.listPulls()).toEqual([]);
    expect(await src.listSpecFiles()).toEqual([]);
    expect(await src.getMergeQueue()).toEqual({ status: "ok", entries: [] });
  });

  it("清單外的檔案不讀內容", async () => {
    const dir = fixture();
    const only = visibleTasks(dir, [20]);
    const src = createSeedSource(dir, { only });
    reads.paths.length = 0;
    for (const t of await src.listTasks()) await src.getTimeline(t.number);
    await src.getTask(60);
    await src.getTimeline(60);
    await src.getRelations(60);
    await src.listSpecFiles();
    await src.getPullDetail(160);
    await src.listEvidence(160);
    const touched = reads.paths.filter((p) => p.startsWith(dir.replaceAll("\\", "/"))).map((p) => p.slice(dir.length + 1));
    expect(touched).not.toContain("issues/60.json");
    expect(touched).not.toContain("specs/other/design.md");
    expect(touched).not.toContain("update-log/60.json");
    expect(touched).not.toContain("pull-details/160.json");
    expect(touched).toContain("issues/20.json");
  });

  it("清單外的不等 delayMs", async () => {
    vi.useFakeTimers();
    try {
      const src = scoped(fixture(), [20], 60_000);
      // 沒有推時間：有等的話這幾個 promise 永遠不會回來。
      await expect(src.getTimeline(60)).resolves.toEqual([]);
      await expect(src.getRelations(60)).resolves.toMatchObject({ blocked_by: [] });
      await expect(scoped(fixture(), [999], 60_000).listPulls()).resolves.toEqual([]);
      await expect(scoped(fixture(), [999], 60_000).listSpecFiles()).resolves.toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("沒給 only 行為不變", async () => {
    const dir = fixture();
    const src = createSeedSource(dir);
    expect((await src.listTasks()).map((t) => t.number)).toEqual([10, 20, 30, 40, 50, 60]);
    expect((await src.listPulls()).length).toBe(4);
    expect((await src.listSpecFiles()).length).toBe(8);
  });

  it("真的 seed/：任務、PR、規格、更新日誌沒有清單外的", async () => {
    const all = readSeedIssues(SEED);
    const listed = readSeedPulls(SEED)
      .map((p) => /^task\/(\d+)$/.exec(p.branch)?.[1])
      .flatMap((n) => (n === undefined ? [] : [Number(n)]))
      .find((n) => all.some((i) => i.number === n)) as number;
    const only = visibleTasks(SEED, [listed]);
    const src = createSeedSource(SEED, { only });
    const tasks = await src.listTasks();
    expect(tasks.map((t) => t.number)).toContain(listed);
    expect(tasks.every((t) => only.has(t.number))).toBe(true);
    const whole = await createSeedSource(SEED).listPulls();
    const expected = new Set([...only].flatMap((n) => matchPulls(n, whole).map((p) => p.number)));
    expect(new Set((await src.listPulls()).map((p) => p.number))).toEqual(expected);
    for (const f of await src.listSpecFiles()) {
      const log = /^docs\/update-log\/(\d+)\.json$/.exec(f.path);
      if (log) expect(only.has(Number(log[1]))).toBe(true);
      if (/^specs\/[^/]+\/spec\.json$/.test(f.path)) expect(only.has((JSON.parse(f.content) as { issue: number }).issue)).toBe(true);
    }
  });
});
