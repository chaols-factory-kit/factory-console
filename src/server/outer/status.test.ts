import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OuterTaskRef } from "../../shared/outer-loop.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import { createOuterStatus, OPEN_REUSE_MS, outerViewOf } from "./status.ts";
import type { StartedOuter } from "./started.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function outerDir(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "outer-status-"));
  dirs.push(dir);
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}

const issue = (number: number, labels: string[] = ["fac-outer"]): IssueRef => ({
  number,
  title: `範例：任務 ${number}`,
  body: "",
  state: "open",
  labels,
  created_at: "2026-12-29T00:00:00Z",
});

const T = Date.parse("2026-12-30T00:00:00Z");

function setup(opts: { tasks?: IssueRef[]; dir?: string; started?: StartedOuter } = {}) {
  const clock = { ms: T };
  const listOpenTasks = vi.fn(async (): Promise<IssueRef[]> => opts.tasks ?? []);
  const other = vi.fn(async () => []);
  const reader = { listOpenTasks, listPulls: other } as unknown as ReadSource;
  const made = createOuterStatus({ reader, started: opts.started, dir: opts.dir, now: () => new Date(clock.ms).toISOString() });
  return { ...made, clock, listOpenTasks, other };
}

describe("shared.listOpenTasks", () => {
  it("同一時間叫兩次只讀一次；其他方法原樣", async () => {
    const s = setup({ tasks: [issue(90)] });
    const [a, b] = await Promise.all([s.shared.listOpenTasks(), s.shared.listOpenTasks()]);
    expect(s.listOpenTasks).toHaveBeenCalledTimes(1);
    expect(a).toEqual([issue(90)]);
    expect(b).toEqual([issue(90)]);
    await s.shared.listPulls();
    expect(s.other).toHaveBeenCalledTimes(1);
  });

  it("1 秒內再叫回複本，超過就重讀", async () => {
    const s = setup({ tasks: [issue(90)] });
    const first = await s.shared.listOpenTasks();
    first[0]!.labels = [];
    first.length = 0;
    s.clock.ms += OPEN_REUSE_MS - 1;
    expect(await s.shared.listOpenTasks()).toEqual([issue(90)]);
    expect(s.listOpenTasks).toHaveBeenCalledTimes(1);
    s.clock.ms += 1;
    await s.shared.listOpenTasks();
    expect(s.listOpenTasks).toHaveBeenCalledTimes(2);
  });

  it("讀失敗丟出去，不記住", async () => {
    const s = setup({ tasks: [issue(90)] });
    s.listOpenTasks.mockRejectedValueOnce(new Error("boom"));
    await expect(s.shared.listOpenTasks()).rejects.toThrow("boom");
    expect(await s.shared.listOpenTasks()).toEqual([issue(90)]);
    expect(s.listOpenTasks).toHaveBeenCalledTimes(2);
  });
});

describe("status", () => {
  it("只看帶 fac-outer 的任務", async () => {
    const s = setup({ tasks: [issue(95, ["fac-ready"]), issue(90)] });
    expect(await s.status()).toMatchObject({ ok: true, ran: true, badge: { tone: "queue" } });
    expect(await setup({ tasks: [issue(95, ["fac-ready"])] }).status()).toEqual({ ok: true, ran: false, badge: null });
  });

  it("照狀態檔算，狀態檔改了下一次就變", async () => {
    const dir = outerDir({ "90.json": { issue: 90, stage: "find" } });
    const s = setup({ tasks: [issue(90)], dir });
    expect(await s.status()).toMatchObject({ badge: { tone: "station" } });
    writeFileSync(join(dir, "90.json"), JSON.stringify({ issue: 90, stage: "failed", stopped_at: "查原因" }));
    expect(await s.status()).toMatchObject({ badge: { tone: "error", text: "外迴圈：停在「查原因」" } });
  });

  it("剛啟動、清單裡還沒有的那一筆算得到灰色", async () => {
    const just: OuterTaskRef = { number: 91, labels: ["fac-outer"], created_at: "2026-12-30T00:00:00Z" };
    const missing = vi.fn(async () => just);
    const s = setup({ started: { remember: () => {}, missing } });
    expect(await s.status()).toMatchObject({ ok: true, ran: true, badge: { tone: "queue" } });
  });

  it("清單丟例外回 { ok: false }", async () => {
    const s = setup();
    s.listOpenTasks.mockRejectedValue(new Error("/home/secret"));
    expect(await s.status()).toEqual({ ok: false });
  });

  it("剛啟動的那一筆問不到回 { ok: false }", async () => {
    const missing = vi.fn(async (): Promise<null> => {
      throw new Error("boom");
    });
    expect(await setup({ started: { remember: () => {}, missing } }).status()).toEqual({ ok: false });
  });

  it("狀態檔壞掉回 { ok: false }，原因不帶出來", async () => {
    expect(await setup({ dir: outerDir({ "90.json": "{ 壞掉" }) }).status()).toEqual({ ok: false });
    expect(await setup({ dir: outerDir({ "90.json": { stage: "沒有這種" } }) }).status()).toEqual({ ok: false });
  });

  it("給了另一個來源就直接讀它，不併", async () => {
    const s = setup();
    const listOpenTasks = vi.fn(async () => [issue(90)]);
    expect(await s.status({ listOpenTasks } as unknown as ReadSource)).toMatchObject({ badge: { tone: "queue" } });
    expect(listOpenTasks).toHaveBeenCalledTimes(1);
    expect(s.listOpenTasks).not.toHaveBeenCalled();
  });
});

describe("outerViewOf", () => {
  it("沒給目錄是還沒跑過", () => {
    expect(outerViewOf([], undefined)).toMatchObject({ ok: true, view: { phase: "never" } });
  });

  it("狀態檔讀不了回原因", () => {
    expect(outerViewOf([], outerDir({ "90.json": "{ 壞掉" }))).toEqual({ ok: false, reason: "狀態檔 90.json 讀不了" });
  });
});
