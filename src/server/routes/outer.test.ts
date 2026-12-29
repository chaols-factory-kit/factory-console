import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OuterLoopResponse, OuterView } from "../../shared/outer-loop.ts";
import { createApp } from "../app.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";

const PORT = 4877;
const HOST = `127.0.0.1:${PORT}`;
// 拼起來寫：整串放在原始碼裡會被推送掃描擋下。
const FAKE = "ghp_" + "a1B2".repeat(9);

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function outerDir(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "outer-"));
  dirs.push(dir);
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}

const task = (number: number, labels: string[] = []): IssueRef => ({
  number,
  title: "外迴圈 2026-12-29",
  body: "",
  state: "open",
  labels: ["fac-outer", ...labels],
  created_at: "2026-12-29T00:00:00Z",
});

const state = (stage: string, over: Record<string, unknown> = {}) => ({
  issue: 90,
  stage,
  since: "2026-12-21",
  next_due: "2027-01-04",
  started: "2026-12-28T02:00:00Z",
  ...over,
});

const pull = (over: Partial<PullInfo> = {}): PullInfo => ({
  number: 401,
  title: "外迴圈 #90",
  body: "Closes #90",
  branch: "outer/90",
  state: "merged",
  head_sha: "abc",
  ci: "success",
  reviews: [],
  comments: [],
  ...over,
});

function setup(opts: { dir?: string; tasks?: IssueRef[]; pulls?: PullInfo[] } = {}) {
  const reader = {
    listOpenTasks: vi.fn(async () => opts.tasks ?? []),
    listTasks: vi.fn(async () => opts.tasks ?? []),
    listPulls: vi.fn(async () => opts.pulls ?? []),
    listPullsForTask: vi.fn(async () => opts.pulls ?? []),
    getTimeline: vi.fn(async () => []),
  };
  const readRunTail = vi.fn((): never => {
    throw new Error("這條路由不讀執行紀錄");
  });
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    reader: reader as unknown as ReadSource,
    readRunTail,
    ...(opts.dir === undefined ? {} : { outerDir: opts.dir }),
  });
  const get = async () => {
    const res = await app.request("/api/outer-loop", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    return (await res.json()) as OuterLoopResponse;
  };
  const view = async (): Promise<OuterView> => {
    const r = await get();
    if (!r.ok) throw new Error(r.reason);
    return r.view;
  };
  return { app, reader, readRunTail, get, view };
}

describe("GET /api/outer-loop", () => {
  it("目錄不存在回「還沒跑過」", async () => {
    const { view } = setup({ dir: join(tmpdir(), "outer-nowhere", "x") });
    expect(await view()).toMatchObject({ phase: "never", can_start: true });
  });

  it("沒給目錄也是「還沒跑過」", async () => {
    expect(await setup().view()).toMatchObject({ phase: "never" });
  });

  it("讀狀態檔，別的檔案與資料夾不讀", async () => {
    const dir = outerDir({ "90.json": state("decide"), "declined.json": "{ 壞掉", "log.jsonl": "壞掉" });
    mkdirSync(join(dir, "sub.json.d"));
    expect(await setup({ dir, tasks: [task(90)] }).view()).toMatchObject({ phase: "deciding", issue: 90 });
  });

  it("不是 fac-outer 的任務不算", async () => {
    const other: IssueRef = { ...task(90), labels: ["fac-ready"] };
    expect(await setup({ tasks: [other] }).view()).toMatchObject({ phase: "never", can_start: true });
  });

  it("狀態檔壞掉回 ok: false 與原因", async () => {
    const dir = outerDir({ "90.json": "{ 壞掉" });
    expect(await setup({ dir }).get()).toEqual({ ok: false, reason: "狀態檔 90.json 讀不了" });
  });

  it("目錄讀不了回 ok: false，原因不含路徑", async () => {
    const dir = outerDir({ file: "x" });
    const r = await setup({ dir: join(dir, "file") }).get();
    expect(r).toEqual({ ok: false, reason: "外迴圈狀態讀取失敗（ENOTDIR）" });
  });

  it("任務清單讀不到回 ok: false 與原因", async () => {
    const { reader, get } = setup();
    reader.listOpenTasks.mockRejectedValue(new Error(`GitHub 502 ${FAKE}`));
    expect(await get()).toEqual({ ok: false, reason: "任務清單讀不到：GitHub 502 [已遮]" });
  });

  it("沒有讀取來源回 ok: false", async () => {
    const app = createApp({ port: PORT, repo: "a/b", source: "github", hasCredential: () => false, webRoot: "/nonexistent" });
    const res = await app.request("/api/outer-loop", { headers: { Host: HOST } });
    expect(await res.json()).toEqual({ ok: false, reason: "任務清單讀不到：沒有 GitHub 憑證" });
  });

  it("狀態檔變了，下一次讀到新的", async () => {
    const dir = outerDir({ "90.json": state("decide") });
    const { view } = setup({ dir, tasks: [task(90)] });
    expect((await view()).phase).toBe("deciding");
    writeFileSync(join(dir, "90.json"), JSON.stringify(state("apply", { apply: { step: "edit" } })));
    expect((await view()).phase).toBe("applying");
  });

  it("工人寫的每一個字出來時已經遮掉", async () => {
    const t = `看 ${FAKE} 這裡`;
    const dir = outerDir({
      "90.json": state("decide", {
        reason: t,
        stopped_at: t,
        find: {
          since: "2026-12-21",
          problems: [
            { title: t, station: t, cause: t, kind: "error", count: 2, investigate: true, level: "factory", sources: [{ task: 1, run: t, action: t, quote: t }] },
          ],
        },
        suggestions: [{ title: t, files: [t], before: t, after: t, if_not: t, check: { same: false, why: t }, problem: 0, version: "v" }],
        apply: { step: "compare", branch: t, head: "abc", files: [t], extra: [t], asked: t },
      }),
    });
    const body = JSON.stringify(await setup({ dir, tasks: [task(90)] }).view());
    expect(body).not.toContain(FAKE);
    // title、station、cause、run、action、quote；建議的 title、files、before、after、if_not、check.why；reason、stopped_at；branch、files、extra、asked
    expect(body.split("[已遮]").length - 1).toBe(18);
  });
});

describe("找 PR", () => {
  const applying = (step: string) => state("merging", { apply: { step, branch: "outer/90", head: "abc" } });

  it("請求預算：任務清單 1 次、PR 0 次、執行紀錄 0 次", async () => {
    const dir = outerDir({ "90.json": state("decide", { apply: { step: "compare" } }) });
    const { reader, readRunTail, view } = setup({ dir, tasks: [task(90)] });
    await view();
    expect(readRunTail).not.toHaveBeenCalled();
    expect(reader.listOpenTasks).toHaveBeenCalledTimes(1);
    expect(reader.listTasks).not.toHaveBeenCalled();
    expect(reader.listPulls).not.toHaveBeenCalled();
    expect(reader.listPullsForTask).not.toHaveBeenCalled();
    expect(reader.getTimeline).not.toHaveBeenCalled();
  });

  it.each(["edit", "compare"])("step 是 %s 不找", async (step) => {
    const dir = outerDir({ "90.json": applying(step) });
    const { reader, view } = setup({ dir, pulls: [pull()] });
    expect((await view()).apply!.pull).toBeNull();
    expect(reader.listPullsForTask).not.toHaveBeenCalled();
  });

  it.each(["merge", "record", "close"])("step 是 %s：找一次，找到記在記憶體", async (step) => {
    const dir = outerDir({ "90.json": applying(step) });
    const { reader, view } = setup({ dir, pulls: [pull()] });
    expect((await view()).apply!.pull).toBe(401);
    expect((await view()).apply!.pull).toBe(401);
    expect(reader.listPullsForTask).toHaveBeenCalledTimes(1);
    expect(reader.listPullsForTask).toHaveBeenCalledWith(90);
    expect(reader.listPulls).not.toHaveBeenCalled();
  });

  it("還沒找到就下一次再找", async () => {
    const dir = outerDir({ "90.json": applying("merge") });
    const { reader, view } = setup({ dir, pulls: [pull({ branch: "task/5" })] });
    expect((await view()).apply!.pull).toBeNull();
    expect((await view()).apply!.pull).toBeNull();
    expect(reader.listPullsForTask).toHaveBeenCalledTimes(2);
  });

  it("PR 讀不到，整頁照樣讀得到", async () => {
    const dir = outerDir({ "90.json": applying("merge") });
    const { reader, view } = setup({ dir });
    reader.listPullsForTask.mockRejectedValue(new Error("壞了"));
    expect((await view()).apply!.pull).toBeNull();
  });
});
