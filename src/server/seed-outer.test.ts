import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { countByHandling } from "../shared/handling.ts";
import type { Task } from "../shared/model.ts";
import type { OuterLoopResponse, OuterView } from "../shared/outer-loop.ts";
import type { AppOptions } from "./app.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, outerDir } from "./main.ts";
import { createNotifyContext } from "./notify/context.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { parseSeedOuter, SEED_OUTER_KINDS } from "./source/seed-outer.ts";

// 預覽 ?seed-outer=<種類>。規則見 specs/outer-loop-page/design.md 第 6 節「預覽」。
const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const NOW = readSeedNow(SEED);
const CONFIG = { source: "seed" as const, local_path: ROOT };
const TASK = 9960;
const PULL = 9961;

function options(): AppOptions {
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return {
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: built.reader!,
    scopedReader: built.scopedReader!,
    line: createLineContext(CONFIG, ROOT),
    seedDir: SEED,
    outerDir: outerDir(CONFIG, ROOT),
    now: () => NOW,
    startedAt: NOW,
  };
}

const app = createConsoleApp(options());
async function json<T>(path: string): Promise<T> {
  const res = await app.request(path, { headers: { Host: HOST } });
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}
const tasksOf = async (query = "") => (await json<{ tasks: Task[] }>(`/api/tasks${query}`)).tasks;
const outer = (kind: string) => json<OuterLoopResponse>(`/api/outer-loop?seed-outer=${kind}`);
async function view(kind: string): Promise<OuterView> {
  const r = await outer(kind);
  if (!r.ok) throw new Error(`${kind}：${r.reason}`);
  return r.view;
}

const PHASES = {
  waiting: "waiting",
  running: "finding",
  decide: "deciding",
  rewriting: "deciding",
  applying: "applying",
  merging: "merging",
  different: "different",
  done: "done",
  nothing: "nothing",
  failed: "failed",
  closed: "closed",
  checking: "applying",
  blocked: "blocked",
  mismatch: "different",
  picked: "merging",
  "picked-done": "done",
  shared: "different",
  filters: "deciding",
} as const;
// 狀態檔讀不懂的兩種：任務沒有待裁決的、有待裁決的。
const UNREADABLE = ["unreadable", "unreadable-asked"] as const;

describe("預覽的外迴圈", () => {
  it("種類跟 seed/outer/ 的資料夾一樣", () => {
    expect([...SEED_OUTER_KINDS].sort()).toEqual(readdirSync(join(SEED, "outer")).sort());
    expect([...SEED_OUTER_KINDS].sort()).toEqual([...Object.keys(PHASES), ...UNREADABLE].sort());
  });

  it.each(Object.entries(PHASES))("%s 回 phase %s", async (kind, phase) => {
    expect((await view(kind)).phase).toBe(phase);
  });

  it.each(UNREADABLE)("%s 回失敗", async (kind) => {
    expect(await outer(kind)).toEqual({ ok: false, reason: `狀態檔 ${TASK}.json 的 stage 認不得` });
  });

  it("只認清單裡的種類，不能拿來指別的路徑", async () => {
    expect(parseSeedOuter("decide")).toBe("decide");
    for (const bad of [undefined, "", "../issues", "decide/..", "別的"]) expect(parseSeedOuter(bad)).toBeUndefined();
    expect((await json<OuterLoopResponse>("/api/outer-loop?seed-outer=../outer/decide")) as unknown).toMatchObject({ view: { phase: "never" } });
  });

  it("沒帶參數是「還沒跑過」，任務清單與待決定數量不變", async () => {
    expect(await json<OuterLoopResponse>("/api/outer-loop")).toMatchObject({ ok: true, view: { phase: "never", can_start: true } });
    const plain = await tasksOf();
    expect(plain.some((t) => t.number === TASK)).toBe(false);

    const context = createNotifyContext(options().reader!);
    const count = async (tasks: Task[]) => countByHandling(tasks, await context.handling(tasks, NOW));
    const before = await count(plain);
    await tasksOf("?seed-outer=decide");
    expect(await count(await tasksOf())).toEqual(before);
  });

  it.each(Object.keys(PHASES))("%s 只多一筆外迴圈任務", async (kind) => {
    const plain = (await tasksOf()).map((t) => t.number);
    const withOuter = (await tasksOf(`?seed-outer=${kind}`)).map((t) => t.number);
    expect(withOuter.filter((n) => !plain.includes(n))).toEqual([TASK]);
    expect(withOuter).toHaveLength(plain.length + 1);
  });

  it("跟 seed-tasks 一起帶：清單裡的加上外迴圈那一筆", async () => {
    const numbers = (await tasksOf("?seed-tasks=9701&seed-outer=decide")).map((t) => t.number);
    expect(numbers).toContain(9701);
    expect(numbers).toContain(TASK);
    expect((await tasksOf("?seed-tasks=9701")).map((t) => t.number)).not.toContain(TASK);
  });

  it("done 有已合併的 PR，merging 的 PR 還開著", async () => {
    expect((await view("done")).apply!.pull).toBe(PULL);
    expect((await view("merging")).apply!.pull).toBe(PULL);
    const pullsOf = async (kind: string) => (await tasksOf(`?seed-outer=${kind}`)).find((t) => t.number === TASK)!.pulls;
    expect(await pullsOf("done")).toMatchObject([{ number: PULL, state: "merged" }]);
    expect(await pullsOf("merging")).toMatchObject([{ number: PULL, state: "open" }]);
    expect(await pullsOf("decide")).toEqual([]);
  });

  it("極端的量：沒有問題、很多問題、很長的字", async () => {
    expect((await view("nothing")).find!.problems).toEqual([]);
    expect((await view("applying")).find!.problems.length).toBeGreaterThanOrEqual(20);
    const long = await view("different");
    for (const text of [long.find!.problems[0]!.title, long.suggestions[0]!.title, long.suggestions[0]!.before, long.apply!.extra[0]]) {
      expect(text!.length).toBeGreaterThan(100);
    }
  });

  it("decide 有兩個待決定的建議，一個標不確定", async () => {
    const v = await view("decide");
    expect(v.count).toBe(2);
    expect(v.suggestions.map((s) => s.unsure_scaffold)).toEqual([false, true]);
  });

  it("checking 看得出正在比對，blocked 帶停下來的原因", async () => {
    expect(await view("checking")).toMatchObject({ stage: "check", apply: { step: "check" } });
    expect((await view("blocked")).apply!.asked).toContain("要廠主決定");
  });

  it("different 是只有多出檔案與沒有記帳；mismatch 是內容不一樣，選了一個、還剩一個", async () => {
    expect(await view("different")).toMatchObject({ different: [], apply: { no_ledger: true } });
    const v = await view("mismatch");
    expect(v).toMatchObject({ different: [1, 2], picks: { "1": "keep" } });
    expect(v.suggestions.map((s) => s.check?.same)).toEqual([false, false]);
    expect(v.suggestions.every((s) => s.if_not !== null && s.check?.why)).toBe(true);
  });

  it.each([
    ["picked", "merging"],
    ["picked-done", "done"],
  ])("%s 是兩個都核准，一個留下、一個不改，看得到 PR", async (kind, stage) => {
    const v = await view(kind);
    expect(v).toMatchObject({ stage, different: [1, 2], picks: { "1": "keep", "2": "drop" }, apply: { pull: PULL } });
    expect(v.suggestions.map((s) => s.decision)).toEqual(["approved", "approved"]);
  });

  it("shared 是兩個核准的建議改同一個檔案，都不一樣、都還沒選", async () => {
    const v = await view("shared");
    expect(v).toMatchObject({ different: [1, 2], picks: {} });
    expect(v.suggestions.map((s) => [s.decision, s.files])).toEqual([
      ["approved", ["CLAUDE.md"]],
      ["approved", ["CLAUDE.md"]],
    ]);
  });

  it("rewriting 只剩一個等決定", async () => {
    expect(await view("rewriting")).toMatchObject({ count: 1, rewrite: 2 });
  });

  // 篩選要用的資料。規則見 specs/outer-loop-filters/design.md 第 6 節 B1。
  it("filters：18 個問題，「驗證」加「失敗」剛好 7 個，要查的 12 個、有原因的 10 個", async () => {
    const problems = (await view("filters")).find!.problems;
    const stations = (s: string | null) => (s ?? "").split("、").map((x) => x.replace(/站$/, ""));
    expect(problems).toHaveLength(18);
    expect(problems.filter((p) => p.kind === "error" && stations(p.station).includes("驗證"))).toHaveLength(7);
    const picked = problems.filter((p) => p.investigate === true);
    expect(picked).toHaveLength(12);
    expect(picked.filter((p) => p.cause !== null)).toHaveLength(10);
    // 查原因與分層級兩張表的列數跟著這兩個數字走：沒挑的不帶原因。
    expect(problems.filter((p) => p.cause !== null)).toHaveLength(10);
  });

  it("filters：三種層級都有，認不得與沒寫的各一個，有很長的標題", async () => {
    const problems = (await view("filters")).find!.problems;
    const caused = problems.filter((p) => p.cause !== null);
    expect(new Set(caused.map((p) => p.level))).toEqual(new Set(["factory", "scaffold", "unsure", null]));
    expect(caused.filter((p) => p.level === null)).toHaveLength(1);
    expect(problems.filter((p) => p.station === "對話")).toHaveLength(1);
    expect(problems.filter((p) => p.station === null)).toHaveLength(1);
    expect(problems.filter((p) => p.kind === null)).toHaveLength(1);
    expect(problems.filter((p) => p.station === "派工")).toHaveLength(1);
    expect(problems.some((p) => (p.title ?? "").length > 100)).toBe(true);
  });

  it("filters：有一站的某個種類是 0（那一顆按鈕會變淡）", async () => {
    const problems = (await view("filters")).find!.problems;
    const review = problems.filter((p) => p.station === "審查站");
    expect(review.length).toBeGreaterThan(0);
    expect(review.some((p) => p.kind === "error")).toBe(false);
  });

  it("filters：至少 3 列有來源，各指到不同的任務", async () => {
    const problems = (await view("filters")).find!.problems;
    const rows = problems.filter((p) => p.sources.length > 0);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(new Set(rows.map((p) => p.sources[0]!.task)).size).toBe(rows.length);
  });

  it("情境登記：「外迴圈篩選：表超過 8 列」", () => {
    const scenario = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3408-outer-filters.json"), "utf8")) as Record<string, string>;
    expect(scenario.name).toBe("外迴圈篩選：表超過 8 列");
    expect(scenario.tasks).toBe("all");
    expect(scenario.from).toBe("specs/outer-loop-filters/");
    for (const url of ["/?seed-outer=filters#/outer-loop", "/?seed-outer=filters#/m/outer-loop", "#/outer-loop-log", "#/m/outer-loop-log"]) {
      expect(scenario.how).toContain(url);
    }
  });

  it("狀態檔目錄：seed 讀 seed/outer/，github 讀工廠的 .factory/outer/", () => {
    expect(outerDir(CONFIG, ROOT)).toBe(join(ROOT, "seed", "outer"));
    expect(outerDir({ source: "github", local_path: "/f" }, ROOT)).toBe(join("/f", ".factory", "outer"));
  });
});
