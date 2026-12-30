import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ReadSource } from "../source/types.ts";
import { createEventContext, type EventRequester } from "./context.ts";
import * as writer from "./writer.ts";

const gatesText = readFileSync(new URL("../../../seed/factory/gates.json", import.meta.url), "utf8");
const gatesDoc = JSON.parse(gatesText) as { presets: { label: string }[]; reviewed_label: string };
const PRESETS = gatesDoc.presets.map((p) => p.label);
const REVIEWED = gatesDoc.reviewed_label;
const [FIRST, SECOND] = PRESETS as [string, string];

const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const CREATE = "POST /repos/{owner}/{repo}/issues";

type Handler = (params: Record<string, unknown>) => unknown;

function setup(handlers: Record<string, Handler>, gatesOk = true) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const h = handlers[route];
      if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      return { data: h(params) };
    },
  };
  const reader = {
    readDefaultBranchFile: async (path: string) => {
      if (!gatesOk || path !== ".factory/gates.json") throw new Error("讀不到");
      return { content: gatesText, sha: "g1" };
    },
  } as unknown as ReadSource;
  const ctx = createEventContext({ octokit, owner: "o", repo: "r", reader, account: null });
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  return { ctx, calls, writes };
}

const issue = (state: string, labels: string[]) => () => ({ state, labels: labels.map((name) => ({ name })) });

// setGateLabels 的測試在 gate-save.test.ts。
describe("markReviewed", () => {
  it("只貼 reviewed_label，不撕任何標籤", async () => {
    const f = setup({ [ISSUE]: issue("open", ["fac-review-flagged"]), [LABELS]: () => [] });
    expect(await writer.markReviewed(f.ctx, { issue: 4 })).toEqual({ ok: true });
    expect(f.writes().map((c) => c.route)).toEqual([LABELS]);
    expect(f.writes()[0]?.params).toMatchObject({ labels: [REVIEWED] });
  });

  it("已經帶了：回成功，不重貼", async () => {
    const f = setup({ [ISSUE]: issue("open", ["fac-review-flagged", REVIEWED]) });
    expect(await writer.markReviewed(f.ctx, { issue: 4 })).toEqual({ ok: true });
    expect(f.writes()).toEqual([]);
  });

  it("貼失敗：回 GitHub 原文，不算成功", async () => {
    const f = setup({
      [ISSUE]: issue("open", []),
      [LABELS]: () => {
        throw Object.assign(new Error("denied"), { status: 403 });
      },
    });
    expect(await writer.markReviewed(f.ctx, { issue: 4 })).toEqual({ ok: false, status: 403, error: "denied" });
  });
});

describe("createTask 帶標籤", () => {
  it("帶模式標籤：建立的同時貼上，不貼狀態標籤", async () => {
    const f = setup({ [CREATE]: () => ({ html_url: "u" }) });
    expect(await writer.createTask(f.ctx, { title: "a", body: "b", labels: [FIRST] })).toEqual({ ok: true, url: "u" });
    expect(f.calls[0]?.params).toMatchObject({ labels: [FIRST] });
  });

  it("帶其他標籤被拒，不送", async () => {
    const f = setup({ [CREATE]: () => ({}) });
    for (const labels of [["fac-triage"], [FIRST, "fac-ready"], [REVIEWED]]) {
      expect((await writer.createTask(f.ctx, { title: "a", body: "b", labels })).ok).toBe(false);
    }
    expect(f.calls).toEqual([]);
  });

  it("帶兩個模式標籤被拒", async () => {
    const f = setup({ [CREATE]: () => ({}) });
    expect((await writer.createTask(f.ctx, { title: "a", body: "b", labels: [FIRST, SECOND] })).ok).toBe(false);
    expect(f.calls).toEqual([]);
  });

  it("不帶或帶空陣列：不帶任何標籤，也不讀 gates.json", async () => {
    const f = setup({ [CREATE]: () => ({}) }, false);
    expect((await writer.createTask(f.ctx, { title: "a", body: "b" })).ok).toBe(true);
    expect((await writer.createTask(f.ctx, { title: "a", body: "b", labels: [] })).ok).toBe(true);
    for (const c of f.calls) expect(c.params).not.toHaveProperty("labels");
  });
});
