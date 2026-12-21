import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import type { WaitingRecord } from "../local/dispatch-waiting.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

const ISSUE_ROUTE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const REMOVE_ROUTE = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";

interface Opts {
  labels?: string[];
  state?: "open" | "closed";
  waiting?: WaitingRecord | null;
  running?: boolean;
  failRoutes?: string[];
  credential?: boolean;
}

const FAILED: WaitingRecord = { label: "fac-triage", code: "worker-failed", human: false, reason: "工人失敗" };

function make(opts: Opts = {}) {
  // 撕掉之後 GitHub 上的標籤真的少一個，第二次按才看得到差別。
  const labels = [...(opts.labels ?? ["fac-triage", "fac-kind-bug", "fac-sev-normal"])];
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      if (route === ISSUE_ROUTE) return { data: { state: opts.state ?? "open", labels: labels.map((name) => ({ name })) } };
      if (route === REMOVE_ROUTE) {
        const i = labels.indexOf(String(params.name));
        if (i >= 0) labels.splice(i, 1);
      }
      return { data: {} };
    },
  };
  const seedReader = createSeedSource(seedDir);
  const reader = {
    ...seedReader,
    listTasks: async () =>
      (await seedReader.listTasks()).map((i) =>
        i.number !== 105 ? i : { ...i, labels: [...labels], state: opts.state ?? "open", body: "內文原樣" },
      ),
  };
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" });
  const waiting = opts.waiting === undefined ? FAILED : opts.waiting;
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
      waitingRecords: () => (waiting === null ? ({} as Record<number, WaitingRecord>) : { 105: waiting }),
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
  return { rerun, calls, writes, labels };
}

const SEEN = { seen: ["fac-triage"] };

describe("POST /api/tasks/:number/rerun", () => {
  it("成功：只送一個 DELETE 撕掉 fac-triage，其他標籤與內文沒動", async () => {
    const t = make();
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([REMOVE_ROUTE]);
    expect(t.writes()[0]!.params).toMatchObject({ issue_number: 105, name: "fac-triage" });
    expect(t.labels).toEqual(["fac-kind-bug", "fac-sev-normal"]);
  });

  it("沒有憑證：回「沒有憑證，按鈕不會送出」，不碰 GitHub", async () => {
    const t = make({ credential: false });
    const r = await t.rerun(SEEN);
    expect(r.json).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    expect(t.calls).toHaveLength(0);
  });

  it("seen 過期：拒絕，不撕任何東西", async () => {
    const t = make();
    const r = await t.rerun({ seen: ["fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("缺 seen：拒絕，不撕任何東西", async () => {
    const t = make();
    expect((await t.rerun({})).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("不是 fac-triage：拒絕，訊息寫現在的狀態", async () => {
    const t = make({ labels: ["fac-ready", "fac-kind-bug"] });
    const r = await t.rerun({ seen: ["fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("fac-ready");
    expect(t.writes()).toHaveLength(0);
  });

  it("狀態標籤不是剛好一個 fac-triage：拒絕", async () => {
    const labels = ["fac-triage", "fac-needs-info"];
    const t = make({ labels });
    const r = await t.rerun({ seen: labels });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("不是 worker-failed：拒絕，訊息寫現在的等待理由", async () => {
    const t = make({ waiting: { ...FAILED, code: "some-other" } });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("some-other");
    expect(t.writes()).toHaveLength(0);
  });

  it("沒有等待理由：拒絕", async () => {
    const t = make({ waiting: null });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("（沒有）");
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

  it("GitHub 失敗：回失敗原因，不回成功", async () => {
    const t = make({ failRoutes: [REMOVE_ROUTE] });
    const r = await t.rerun(SEEN);
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toBe("GitHub 說不行");
  });

  it("連按第二次：被擋下，只有一次 DELETE", async () => {
    const t = make();
    expect((await t.rerun(SEEN)).json.ok).toBe(true);
    const second = await t.rerun(SEEN);
    expect(second.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(1);
  });
});
