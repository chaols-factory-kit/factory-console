// GET /api/tasks/:number/gate-state（specs/task-decide-mode/design.md 第 6 節「路由回傳」）。
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { GateStateResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { createLineContext, standingDirs } from "../main.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const config = { source: "seed" as const, local_path: ROOT };
const base = createSeedSource(SEED);
const line = createLineContext(config, ROOT);

interface Opts {
  reader?: ReadSource;
  runningFile?: string;
  reviewPassed?: Record<number, string>;
}

function make(o: Opts = {}) {
  const passed = o.reviewPassed;
  return createApp({
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: o.reader ?? base,
    line: passed ? { ...line, account: line.account, reviewPassed: () => passed } : line,
    seedDir: SEED,
    standing: { ...standingDirs(config, ROOT), ...(o.runningFile ? { runningFile: o.runningFile } : {}) },
  });
}

async function get(number: number, o: Opts = {}, query = "?seed-factory=preset") {
  const res = await make(o).request(`/api/tasks/${number}/gate-state${query}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  return (await res.json()) as GateStateResponse;
}

async function ok(number: number, o: Opts = {}, query?: string) {
  const body = await get(number, o, query);
  if (!body.ok) throw new Error(body.reason);
  return body;
}

const childrenOf = async (number: number, o: Opts = {}) => {
  const { children } = await ok(number, o);
  if (children === "unreadable") throw new Error("子任務讀不到");
  return children;
};

const boom = async (): Promise<never> => {
  throw new Error("讀不到了");
};

describe("GET /api/tasks/:number/gate-state", () => {
  it("#9346 回四筆子任務，帶標題與各自的事實", async () => {
    const children = await childrenOf(9346);
    expect(children.map((c) => c.number)).toEqual([9345, 9347, 9348, 9349]);
    expect(children.find((c) => c.number === 9347)!.running).toEqual({ station: "實作" });
    expect(children.find((c) => c.number === 9345)!.running).toBe(false);
    expect(children.find((c) => c.number === 9348)!.gate_labels).toEqual(["fac-gate-engineer"]);
    expect(children.find((c) => c.number === 9349)).toMatchObject({ status: "fac-evidence", pull: "open", review_passed: true });
    expect(children[0]!.title).not.toBe("");
  });

  it("子任務回主任務的關卡標籤", async () => {
    expect((await ok(9345)).parent).toEqual({ number: 9346, gate_labels: ["fac-gate-pm"] });
    expect((await ok(9346)).parent).toBeNull();
  });

  it("#9342 回工人在跑", async () => {
    const { task } = await ok(9342);
    expect(task).toMatchObject({ number: 9342, state: "open", status: "fac-ready", running: { station: "實作" } });
  });

  it("#9344 回已排進合併", async () => {
    expect((await ok(9344)).task).toMatchObject({ queue: "queued", pull: "open", running: false });
  });

  it("#9343 正在等看證據；#9341 規格預先核准；#9350 已關掉；#9351 重大", async () => {
    expect((await ok(9343)).task).toMatchObject({ status: "fac-evidence", queue: "no", pull: "open", review_passed: true, major: false });
    expect((await ok(9341, {}, "")).task.spec).toMatchObject({ preapproved: true });
    expect((await ok(9350)).task).toMatchObject({ state: "closed", pull: "merged" });
    expect((await ok(9351)).task.major).toBe(true);
  });

  it("設定照 seed-factory；讀不懂時照樣回 ok，原因在 settings", async () => {
    expect((await ok(9340)).settings.preset).toBe("pm");
    expect((await ok(9340, {}, "?seed-factory=broken")).settings.status).toBe("unreadable");
  });

  it("審查看過了：派工記的 head 對得上 PR 的 head 才算", async () => {
    expect((await ok(9353)).task.review_passed).toBe(false);
    const [pull] = await base.listPullsForTask(9353);
    expect((await ok(9353, { reviewPassed: { 9353: pull!.head_sha } })).task.review_passed).toBe(true);
    expect((await ok(9353, { reviewPassed: { 9353: "0000000" } })).task.review_passed).toBe(false);
  });

  it("PR 已合併的子任務不列；關掉的也不列", async () => {
    const reader: ReadSource = {
      ...base,
      listPulls: async () => (await base.listPulls()).map((p) => (p.branch === "task/9349" ? { ...p, state: "merged" } : p)),
      listTasks: async () => (await base.listTasks()).map((i) => (i.number === 9345 ? { ...i, state: "closed" } : i)),
    };
    expect((await childrenOf(9346, { reader })).map((c) => c.number)).toEqual([9347, 9348]);
  });

  it("關係讀不到：主任務與子任務是 unreadable", async () => {
    const body = await ok(9346, { reader: { ...base, getRelations: boom } });
    expect(body.parent).toBe("unreadable");
    expect(body.children).toBe("unreadable");
  });

  it("子任務不在任務清單裡：子任務是 unreadable", async () => {
    const reader: ReadSource = { ...base, listTasks: async () => (await base.listTasks()).filter((i) => i.number !== 9348) };
    expect((await ok(9346, { reader })).children).toBe("unreadable");
  });

  it("規格檔案讀不到：規格是 unreadable", async () => {
    expect((await ok(9343, { reader: { ...base, listSpecFiles: boom } })).task.spec).toBe("unreadable");
  });

  it("合併佇列讀不到：佇列是 unreadable", async () => {
    expect((await ok(9343, { reader: { ...base, getMergeQueue: boom } })).task.queue).toBe("unreadable");
  });

  it("派工在跑清單壞掉：工人在不在跑是 unreadable", async () => {
    const runningFile = join(mkdtempSync(join(tmpdir(), "gate-state-")), "dispatch-running.json");
    writeFileSync(runningFile, "{ 壞掉");
    expect((await ok(9342, { runningFile })).task.running).toBe("unreadable");
  });

  it("任務清單讀不到、找不到任務：ok 是 false，帶原因", async () => {
    expect(await get(9346, { reader: { ...base, listTasks: boom } })).toEqual({ ok: false, reason: "讀不到了" });
    expect(await get(1, {})).toEqual({ ok: false, reason: "找不到任務 #1" });
  });

  it("編號不合法：400", async () => {
    const res = await make().request("/api/tasks/abc/gate-state", { headers: { Host: HOST } });
    expect(res.status).toBe(400);
  });
});
