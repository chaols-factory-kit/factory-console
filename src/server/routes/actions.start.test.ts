import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

const PATCH_ROUTE = "PATCH /repos/{owner}/{repo}/issues/{issue_number}";
const LABELS_ROUTE = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const REMOVE_ROUTE = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";

const PARKED = "先放著，等廠主說開始。";

interface Opts {
  body?: string;
  labels?: string[];
  state?: "open" | "closed";
  failRoutes?: string[];
}

function make(opts: Opts = {}) {
  const labels = opts.labels ?? ["fac-needs-decision", "fac-kind-chore"];
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      if (route === "GET /repos/{owner}/{repo}/issues/{issue_number}") {
        return { data: { state: opts.state ?? "open", labels: labels.map((name) => ({ name })) } };
      }
      return { data: { html_url: "https://example.test/x" } };
    },
  };
  const seedReader = createSeedSource(seedDir);
  const reader = {
    ...seedReader,
    listTasks: async () =>
      (await seedReader.listTasks()).map((i) =>
        i.number !== 105 ? i : { ...i, labels, state: opts.state ?? "open", body: opts.body ?? `${PARKED}\n\n想換框架。` },
      ),
  };
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" });
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source: "seed",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    reader,
    events,
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
      traces: () => ({ get: () => [] }),
    },
  });
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  const start = async (body: unknown) => {
    const res = await app.request("/api/tasks/105/start", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return { status: res.status, json: (await res.json()) as { ok: boolean; error?: string } };
  };
  return { start, calls, writes };
}

const SEEN = { seen: ["fac-needs-decision"] };

describe("POST /api/tasks/:number/start", () => {
  it("第一行加其餘內文：先 PATCH 內文（只拿掉第一行與一個空行），後換標籤", async () => {
    const t = make({ body: `${PARKED}\n\n想換框架。\n\n第二段` });
    const r = await t.start(SEEN);
    expect(r.json.ok).toBe(true);
    const w = t.writes();
    expect(w.map((c) => c.route)).toEqual([PATCH_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    expect(w[0]!.params).toMatchObject({ issue_number: 105, body: "想換框架。\n\n第二段" });
    expect(w[1]!.params).toMatchObject({ labels: ["fac-triage"] });
    expect(w[2]!.params).toMatchObject({ name: "fac-needs-decision" });
  });

  it("只有那一行：內文寫回空字串", async () => {
    const t = make({ body: PARKED });
    expect((await t.start(SEEN)).json.ok).toBe(true);
    expect(t.writes()[0]!.route).toBe(PATCH_ROUTE);
    expect(t.writes()[0]!.params.body).toBe("");
    expect(t.writes()).toHaveLength(3);
  });

  it("第一行不是先放著：失敗，不送 PATCH，也不換標籤", async () => {
    const t = make({ body: "想換框架。" });
    const r = await t.start(SEEN);
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("已關掉的任務：失敗，沒有寫入", async () => {
    const t = make({ state: "closed" });
    const r = await t.start(SEEN);
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("改內文失敗：沒有任何換標籤的呼叫，回應是失敗", async () => {
    const t = make({ failRoutes: [PATCH_ROUTE] });
    const r = await t.start(SEEN);
    expect(r.json.ok).toBe(false);
    expect(t.writes().map((c) => c.route)).toEqual([PATCH_ROUTE]);
  });

  it("seen 對不上：失敗，沒有任何寫入", async () => {
    const t = make();
    const r = await t.start({ seen: ["fac-triage"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("缺 seen：失敗，沒有任何寫入", async () => {
    const t = make();
    expect((await t.start({})).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("狀態標籤不是剛好一個 fac-needs-decision：失敗，沒有任何寫入", async () => {
    for (const labels of [["fac-ready"], ["fac-needs-decision", "fac-needs-info"], ["fac-kind-chore"]]) {
      const t = make({ labels });
      const r = await t.start({ seen: labels.filter((l) => l !== "fac-kind-chore") });
      expect(r.json.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    }
  });
});
