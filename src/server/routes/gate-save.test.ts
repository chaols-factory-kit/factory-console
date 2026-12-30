// POST /api/tasks/:number/gate（specs/task-decide-mode/design.md 第 6 節「儲存的路由」）。
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { judge } from "../../shared/gate-change.ts";
import type { GateCell, GateStateResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { createLineContext, standingDirs } from "../main.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const config = { source: "seed" as const, local_path: ROOT };
const base = createSeedSource(SEED);
const line = createLineContext(config, ROOT);

const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const UNLABEL = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";

interface Opts {
  // GitHub 現在的標籤。沒給就照 seed。
  github?: Record<number, string[]>;
  failDelete?: boolean;
}

function make(o: Opts = {}) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === UNLABEL && o.failDelete) throw Object.assign(new Error("撕不掉"), { status: 500 });
      if (route !== "GET /repos/{owner}/{repo}/issues/{issue_number}") return { data: {} };
      const n = params.issue_number as number;
      const labels = o.github?.[n] ?? (await base.listTasks()).find((i) => i.number === n)?.labels ?? [];
      return { data: { state: "open", labels: labels.map((name) => ({ name })) } };
    },
  };
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader: base, account: "seed-owner" });
  const app = createApp({
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => true,
    webRoot: join(ROOT, "nonexistent"),
    reader: base,
    events,
    line,
    seedDir: SEED,
    standing: standingDirs(config, ROOT),
  });
  const post = async (number: number, body: unknown, query = "?seed-factory=preset") => {
    const res = await app.request(`/api/tasks/${number}/gate${query}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Host: HOST, Origin: `http://${HOST}`, "Content-Type": "application/json" },
    });
    return (await res.json()) as { ok: boolean; error?: string };
  };
  // 畫面打開視窗時讀到的那一份。
  const read = async (number: number) => {
    const res = await app.request(`/api/tasks/${number}/gate-state?seed-factory=preset`, { headers: { Host: HOST } });
    return (await res.json()) as GateStateResponse;
  };
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  const sent = () => writes().map((c) => (c.route === LABELS ? `+${(c.params.labels as string[]).join(",")}` : `-${c.params.name}`));
  return { post, read, writes, sent };
}

const cells = (requirements: GateCell, design: GateCell, tasks: GateCell, review: GateCell, verify: GateCell) => ({
  requirements,
  design,
  tasks,
  review,
  verify,
});
const ALL_STOP = cells("stop", "stop", "stop", "stop", "stop");
const ALL_AUTO = cells("auto", "auto", "auto", "auto", "auto");

// 畫面按「我了解」時帶的字串。
async function ackOf(t: ReturnType<typeof make>, number: number, draft: Record<string, GateCell>): Promise<string> {
  const ack = judge(await t.read(number), draft).confirm?.ack;
  if (ack === undefined) throw new Error("這一組不需要提醒");
  return ack;
}

describe("POST /api/tasks/:number/gate", () => {
  it("改嚴：一次貼、再撕舊的，不用 ack，只作用在路徑上那一筆", async () => {
    const t = make();
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null })).toEqual({ ok: true });
    expect(t.sent()).toEqual(["+fac-gate-engineer", "-fac-gate-pm"]);
    expect(t.writes().every((c) => c.params.issue_number === 9343)).toBe(true);
  });

  it("cells 是 null：照預設", async () => {
    const t = make();
    const draft = null;
    const ack = judge(await t.read(9343), draft).confirm?.ack ?? null;
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: draft, ack })).toEqual({ ok: true });
    expect(t.sent()).toEqual(["-fac-gate-pm"]);
  });

  it("改鬆要 ack：沒帶或對不上回「狀況變了，請再看一次」，對得上才送", async () => {
    const t = make();
    for (const ack of [null, "舊的"]) {
      expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_AUTO, ack })).toEqual({ ok: false, error: "狀況變了，請再看一次" });
    }
    expect(t.writes()).toEqual([]);
    const ack = await ackOf(t, 9343, ALL_AUTO);
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_AUTO, ack })).toEqual({ ok: true });
    expect(t.sent()).toEqual(["+fac-gate-autopilot", "-fac-gate-pm"]);
  });

  it("撕失敗回「只改了一半」加原文", async () => {
    const t = make({ failDelete: true });
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null })).toMatchObject({ error: "只改了一半。撕不掉" });
  });

  it("GitHub 上的關卡標籤跟 seen 不同回「別人先改了」，什麼都不送", async () => {
    const t = make({ github: { 9343: ["fac-evidence", "fac-gate-autopilot"] } });
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null })).toEqual({ ok: false, error: "別人先改了" });
    expect(t.writes()).toEqual([]);
  });

  it("seen 帶到看過了那一類標籤不算關卡設定", async () => {
    const t = make({ github: { 9343: ["fac-evidence", "fac-gate-pm", "fac-gate-reviewed"] } });
    expect(await t.post(9343, { seen: ["fac-gate-pm", "fac-gate-reviewed"], cells: ALL_STOP, ack: null })).toEqual({ ok: true });
    expect(t.sent()).toEqual(["+fac-gate-engineer", "-fac-gate-pm"]);
  });

  // 快取的任務清單比 GitHub 舊：清單上是 PM，GitHub 上已經是工程師。照 PM 判的話，改成 PM 不算改鬆。
  it("判法照 seen，不照清單上的舊標籤：改鬆照樣要 ack", async () => {
    const t = make({ github: { 9343: ["fac-evidence", "fac-gate-engineer"] } });
    const pm = cells("stop", "auto", "auto", "auto", "stop");
    expect(await t.post(9343, { seen: ["fac-gate-engineer"], cells: pm, ack: null })).toEqual({ ok: false, error: "狀況變了，請再看一次" });
    expect(t.writes()).toEqual([]);
  });

  it("工人在跑：改鬆回 judge 的提示，什麼都不送；改嚴可以", async () => {
    const t = make();
    expect(await t.post(9342, { seen: ["fac-gate-pm"], cells: ALL_AUTO, ack: null })).toEqual({
      ok: false,
      error: "工人正在跑，現在不能改鬆。等這一輪跑完再改。",
    });
    expect(t.writes()).toEqual([]);
    expect(await t.post(9342, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null })).toEqual({ ok: true });
  });

  it("沒有改動：不送", async () => {
    const t = make();
    const pm = cells("stop", "auto", "auto", "auto", "stop");
    expect(await t.post(9343, { seen: ["fac-gate-pm"], cells: pm, ack: null })).toEqual({ ok: false, error: "沒有改動，不送" });
    expect(t.writes()).toEqual([]);
  });

  it("設定讀不懂：回 judge 的提示", async () => {
    const t = make();
    const r = await t.post(9343, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null }, "?seed-factory=broken");
    expect(r).toEqual({ ok: false, error: "讀不到這座工廠的設定，不知道這一筆會停在哪幾關。" });
    expect(t.writes()).toEqual([]);
  });

  it("任務已經關掉：不送", async () => {
    const t = make();
    expect((await t.post(9350, { seen: ["fac-gate-pm"], cells: ALL_STOP, ack: null })).ok).toBe(false);
    expect(t.writes()).toEqual([]);
  });

  it("內容不對：缺 seen、缺 cells、cells 不是物件、五格不齊或值不認得，都不送", async () => {
    const t = make();
    const bad = [
      { cells: ALL_STOP, ack: null },
      { seen: ["fac-gate-pm"], ack: null },
      { seen: ["fac-gate-pm"], cells: "fac-gate-pm", ack: null },
      { seen: ["fac-gate-pm"], cells: ["stop"], ack: null },
      { seen: ["fac-gate-pm"], cells: {}, ack: null },
      { seen: ["fac-gate-pm"], cells: { ...ALL_STOP, verify: "off" }, ack: null },
      { seen: ["fac-gate-pm"], add: "fac-gate-general" },
    ];
    for (const body of bad) expect((await t.post(9343, body)).ok, JSON.stringify(body)).toBe(false);
    expect(t.writes()).toEqual([]);
  });
});
