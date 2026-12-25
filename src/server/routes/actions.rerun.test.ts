import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import type { WaitingRecord } from "../local/dispatch-waiting.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { TimelineEvent } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

const ISSUE_ROUTE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const ADD_ROUTE = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";

// 名稱不是 fac-gate-rerun：證明路由貼的是 gates.json 讀到的那個。
const RERUN = "label-from-gates-json";
const GATES = JSON.stringify({ rerun_label: RERUN });

interface Opts {
  labels?: string[];
  state?: "open" | "closed";
  waiting?: WaitingRecord | null;
  running?: boolean;
  failRoutes?: string[];
  credential?: boolean;
  timeline?: TimelineEvent[];
  gates?: string | null;
}

const waiting = (label: string, code: string): WaitingRecord => ({ label, code, human: false, reason: "x" });
const FAILED = waiting("fac-ready", "worker-failed");
const TRIAGE_FAILED = waiting("fac-triage", "worker-failed");
const CUT_BODY = "<!-- fac-station: dispatch -->\n派工：`fac-implement` 的工人連續 3 次跑到一半被砍掉（機器重開）。派工停下來，不再重派。\n";

function make(opts: Opts = {}) {
  // 貼上去之後 GitHub 上的標籤真的多一個，第二次按才看得到差別。
  const labels = [...(opts.labels ?? ["fac-ready", "fac-kind-bug", "fac-sev-normal"])];
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  let gatesReads = 0;
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      if (route === ISSUE_ROUTE) return { data: { state: opts.state ?? "open", labels: labels.map((name) => ({ name })) } };
      if (route === ADD_ROUTE) labels.push(...(params.labels as string[]));
      return { data: {} };
    },
  };
  const seedReader = createSeedSource(seedDir);
  const text = opts.gates === undefined ? GATES : opts.gates;
  const reader = {
    ...seedReader,
    readDefaultBranchFile: async (path: string) => {
      if (path === ".factory/gates.json") gatesReads += 1;
      if (text === null) throw new Error("讀不到");
      return { content: text, sha: "g1" };
    },
    getTimeline: async (n: number) => (n === 105 && opts.timeline ? opts.timeline : seedReader.getTimeline(n)),
    listTasks: async () =>
      (await seedReader.listTasks()).map((i) =>
        i.number !== 105 ? i : { ...i, labels: [...labels], state: opts.state ?? "open", body: "內文原樣" },
      ),
  };
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" });
  const w = opts.waiting === undefined ? FAILED : opts.waiting;
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source: "seed",
    hasCredential: () => opts.credential ?? true,
    webRoot: "/nonexistent",
    reader,
    events,
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
      traces: () => ({ get: () => [] }),
      runningTasks: () => new Set(opts.running ? [105] : []),
      waitingRecords: () => (w === null ? ({} as Record<number, WaitingRecord>) : { 105: w }),
    },
  });
  const rerun = async (body: unknown) => {
    const res = await app.request("/api/tasks/105/rerun", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return { status: res.status, json: (await res.json()) as { ok: boolean; error?: string } };
  };
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  return { rerun, calls, writes, labels, gatesReads: () => gatesReads };
}

const SEEN = { seen: ["fac-ready"] };
const TRIAGE_SEEN = { seen: ["fac-triage"] };
const TRIAGE = ["fac-triage", "fac-kind-bug", "fac-sev-normal"];

const cutTimeline = (): TimelineEvent[] => [
  { type: "labeled", label: "fac-needs-decision", at: "2026-12-24T09:00:00Z", actor: "bot" },
  { type: "commented", body: CUT_BODY, at: "2026-12-24T10:00:00Z", actor: "seed-owner", id: 9001 },
];

function expectOnlyLabelAdded(t: ReturnType<typeof make>) {
  expect(t.writes().map((c) => c.route)).toEqual([ADD_ROUTE]);
  expect(t.writes()[0]!.params).toMatchObject({ issue_number: 105, labels: [RERUN] });
}

describe("POST /api/tasks/:number/rerun", () => {
  it.each([
    ["failed", "worker-failed"],
    ["stopped", "worker-stopped"],
    ["stuck", "advanced-stuck"],
  ])("%s：成功，送出的只有貼 rerun 標籤", async (_k, code) => {
    const t = make({ waiting: waiting("fac-ready", code) });
    const r = await t.rerun(SEEN);
    expect(r.json).toEqual({ ok: true });
    expectOnlyLabelAdded(t);
    expect(t.labels).toEqual(["fac-ready", "fac-kind-bug", "fac-sev-normal", RERUN]);
  });

  it("cut：被砍掉成功，送出的只有貼 rerun 標籤", async () => {
    const t = make({ labels: ["fac-needs-decision", "fac-kind-bug"], waiting: null, timeline: cutTimeline() });
    const r = await t.rerun({ seen: ["fac-needs-decision"] });
    expect(r.json).toEqual({ ok: true });
    expectOnlyLabelAdded(t);
  });

  it("分辨站失敗：成功，貼的是 rerun 標籤，不撕 fac-triage", async () => {
    const t = make({ labels: TRIAGE, waiting: TRIAGE_FAILED });
    const r = await t.rerun(TRIAGE_SEEN);
    expect(r.json).toEqual({ ok: true });
    expectOnlyLabelAdded(t);
    expect(t.labels).toContain("fac-triage");
  });

  it("沒有憑證：回「沒有憑證，按鈕不會送出」，不碰 GitHub", async () => {
    const t = make({ credential: false });
    const r = await t.rerun(SEEN);
    expect(r.json).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    expect(t.calls).toHaveLength(0);
  });

  it("seen 過期：拒絕，沒有寫入", async () => {
    const t = make();
    const r = await t.rerun({ seen: ["fac-needs-info"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("缺 seen：拒絕，沒有寫入", async () => {
    const t = make();
    expect((await t.rerun({})).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("不是四種情況（有標籤、沒有等待理由）：拒絕，訊息寫現在的狀態", async () => {
    const t = make({ waiting: null });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("fac-ready");
    expect(t.writes()).toHaveLength(0);
  });

  it("等待理由是別的（不是四種）：拒絕，訊息寫現在的狀態與等待理由", async () => {
    const t = make({ waiting: waiting("fac-ready", "some-other") });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("fac-ready");
    expect(r.json.error).toContain("some-other");
    expect(t.writes()).toHaveLength(0);
  });

  it("分辨站但不是 worker-failed：拒絕", async () => {
    const t = make({ labels: TRIAGE, waiting: waiting("fac-triage", "some-other") });
    const r = await t.rerun(TRIAGE_SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("some-other");
    expect(t.writes()).toHaveLength(0);
  });

  it("分辨站沒有等待理由：拒絕", async () => {
    const t = make({ labels: TRIAGE, waiting: null });
    const r = await t.rerun(TRIAGE_SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("（沒有）");
    expect(t.writes()).toHaveLength(0);
  });

  it("狀態標籤不是剛好一個 fac-triage：分辨站失敗的路不通", async () => {
    const labels = ["fac-triage", "fac-needs-info"];
    const t = make({ labels, waiting: TRIAGE_FAILED });
    const r = await t.rerun({ seen: labels });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("有工人在跑：拒絕", async () => {
    const t = make({ running: true });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("工人在跑");
    expect(t.writes()).toHaveLength(0);
  });

  it("已關掉的任務：拒絕", async () => {
    const t = make({ state: "closed" });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("已經關掉");
    expect(t.writes()).toHaveLength(0);
  });

  it("gates.json 讀不到：失敗，沒有寫入", async () => {
    const t = make({ gates: null });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("GitHub 失敗：回失敗原因，不回成功", async () => {
    const t = make({ failRoutes: [ADD_ROUTE] });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toBe("GitHub 說不行");
  });

  it("連按第二次：被擋下，只貼一次", async () => {
    const t = make();
    expect((await t.rerun(SEEN)).json.ok).toBe(true);
    const second = await t.rerun(SEEN);
    expect(second.json.ok).toBe(false);
    expect(second.json.error).toContain("已經按過");
    expect(t.writes()).toHaveLength(1);
  });

  it("app.ts 的路由表沒有新增路徑：rerun 還是同一條", () => {
    // 路徑清單的長度由 ACTION_ROUTES 管；這裡只確認 rerun 在裡面且只有一條。
    return import("./actions.ts").then(({ ACTION_ROUTES }) => {
      expect(ACTION_ROUTES.filter((p) => p.includes("rerun"))).toEqual(["/api/tasks/:number/rerun"]);
      expect(ACTION_ROUTES).toHaveLength(18);
    });
  });
});

// 請求預算：按一次 rerun，對 GitHub 的請求有寫死的上限，超過就紅。
const BUDGET = { issueReads: 1, gatesReads: 1, labelWrites: 1, otherWrites: 0 };

describe("rerun 的請求預算", () => {
  it.each([
    ["一般站", { waiting: FAILED }, SEEN],
    ["分辨站", { labels: TRIAGE, waiting: TRIAGE_FAILED }, TRIAGE_SEEN],
  ] as const)("%s：按一次只讀一次任務、一次 gates.json、貼一次標籤", async (_n, opts, body) => {
    const t = make(opts);
    expect((await t.rerun(body)).json.ok).toBe(true);
    expect(t.calls.filter((c) => c.route === ISSUE_ROUTE).length).toBeLessThanOrEqual(BUDGET.issueReads);
    expect(t.gatesReads()).toBeLessThanOrEqual(BUDGET.gatesReads);
    expect(t.writes().filter((c) => c.route === ADD_ROUTE).length).toBe(BUDGET.labelWrites);
    expect(t.writes().length).toBe(BUDGET.labelWrites + BUDGET.otherWrites);
  });
});
