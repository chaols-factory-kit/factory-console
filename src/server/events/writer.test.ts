import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { QueueState } from "../../shared/queue.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";
import { createEventContext, type EventRequester } from "./context.ts";
import * as writer from "./writer.ts";

type Handler = (params: Record<string, unknown>) => unknown;

function fake(handlers: Record<string, Handler>) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const h = handlers[route];
      if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      return { data: h(params) };
    },
  };
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  return { octokit, calls, writes };
}

const ACCOUNT = "owner-acct";
const HEAD = "abcdef1234567890";

function pull(over: Partial<PullInfo> = {}): PullInfo {
  return {
    number: 5,
    title: "t",
    body: "",
    branch: "task/10",
    state: "open",
    head_sha: HEAD,
    ci: "success",
    reviews: [],
    comments: [{ body: "## 證據 — abcdef1\n\n錄影", at: "2026-01-01T00:00:00Z", actor: ACCOUNT }],
    ...over,
  };
}

// 預設有一筆對得上 pull() 的任務（分支 task/10），審查做過了。
function taskOf(labels: string[]): IssueRef {
  return { number: 10, title: "t", body: "", state: "open", labels, created_at: "2026-01-01T00:00:00Z" };
}

const OFF: QueueState = { status: "off" };

function reader(
  p: PullInfo | undefined,
  tasks: IssueRef[] = [taskOf(["fac-review-clean", "fac-kind-feature"])],
  queue: QueueState = OFF,
): ReadSource {
  return { getPull: async () => p, listTasks: async () => tasks, getMergeQueue: async () => queue } as unknown as ReadSource;
}

function ctxOf(octokit: EventRequester, p: PullInfo | null = pull(), tasks?: IssueRef[], queue: QueueState = OFF) {
  return createEventContext({ octokit, owner: "o", repo: "r", reader: reader(p ?? undefined, tasks, queue), account: ACCOUNT });
}

const issueLabels = (names: string[]) => () => ({ labels: names.map((name) => ({ name })) });

const STALE = "畫面上的狀態已經舊了，請重新整理";

describe("writer 的介面", () => {
  it("匯出二十個事件函式、一個內文處理函式加一個 STALE 文字", () => {
    const { FACTORY_STALE, ...fns } = writer;
    expect(typeof FACTORY_STALE).toBe("string");
    expect(Object.keys(fns).sort()).toEqual(
      [
        "closeTask",
        "setTaskBody",
        "stripParkedLine",
        "commitEvidenceMarks",
        "commitFactoryJson",
        "commitFeedback",
        "commitFile",
        "createTask",
        "markReviewed",
        "mergePull",
        "postComment",
        "addRerunLabel",
        "createOuterTask",
        "addOuterLabel",
        "createUpgradeRequest",
        "createSkipRequest",
        "confirmUpgrade",
        "setGateLabels",
        "submitReview",
        "swapKindLabel",
        "swapStatusLabel",
      ].sort(),
    );
    for (const fn of Object.values(fns)) expect(typeof fn).toBe("function");
  });

  it("closeTask：PATCH 的內容只有 state 與 state_reason", async () => {
    const f = fake({
      "GET /repos/{owner}/{repo}/issues/{issue_number}": () => ({ state: "open", labels: [] }),
      "PATCH /repos/{owner}/{repo}/issues/{issue_number}": () => ({}),
    });
    expect(await writer.closeTask(ctxOf(f.octokit), { issue: 7 })).toEqual({ ok: true });
    expect(f.writes()).toHaveLength(1);
    expect(f.writes()[0]!.route).toBe("PATCH /repos/{owner}/{repo}/issues/{issue_number}");
    const { owner, repo, ...rest } = f.writes()[0]!.params;
    expect([owner, repo]).toEqual(["o", "r"]);
    expect(rest).toEqual({ issue_number: 7, state: "closed", state_reason: "not_planned" });
  });

  it("closeTask：已經關掉的任務不送 PATCH", async () => {
    const f = fake({ "GET /repos/{owner}/{repo}/issues/{issue_number}": () => ({ state: "closed", labels: [] }) });
    const r = await writer.closeTask(ctxOf(f.octokit), { issue: 7 });
    expect(r.ok).toBe(false);
    expect(f.writes()).toHaveLength(0);
  });

  it.each(["fac-outer-keep-1", "fac-outer-drop-2", "fac-outer-drop"])("addOuterLabel：%s 是選擇的標籤，送得出去", async (label) => {
    const f = fake({ "POST /repos/{owner}/{repo}/issues/{issue_number}/labels": () => ({}) });
    expect((await writer.addOuterLabel(ctxOf(f.octokit), { issue: 7, label })).ok).toBe(true);
    expect(f.writes()).toHaveLength(1);
  });

  it.each(["fac-ready", "fac-outer", "fac-outer-approve-1", "fac-outer-approve-3-a1b2c3d4", "fac-outer-drop-3"])(
    "addOuterLabel：%s 不是決定或選擇的標籤，不送",
    async (label) => {
      const f = fake({});
      expect((await writer.addOuterLabel(ctxOf(f.octokit), { issue: 7, label })).ok).toBe(false);
      expect(f.calls).toHaveLength(0);
    },
  );

  describe("腳手架的三個事件", () => {
    const CREATE = "POST /repos/{owner}/{repo}/issues";
    const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
    const COMMIT = "f9e8d7c6b5a4938271605f4e3d2c1b0a98765432";
    const sent = (f: ReturnType<typeof fake>) => {
      const { owner: _o, repo: _r, ...rest } = f.writes()[0]!.params;
      return rest;
    };

    it("升級：開一筆任務，標題版本前有空格，只貼 fac-upgrade", async () => {
      const f = fake({ [CREATE]: () => ({ html_url: "u" }) });
      // 呼叫端偷塞的標籤與標題沒有用。
      const r = await writer.createUpgradeRequest(ctxOf(f.octokit), { commit: COMMIT, labels: ["fac-ready"], title: "x" } as never);
      expect(r).toEqual({ ok: true, url: "u" });
      expect(f.writes().map((c) => c.route)).toEqual([CREATE]);
      expect(sent(f)).toEqual({ title: `升級腳手架 ${COMMIT}`, body: "控制台按了升級。", labels: ["fac-upgrade"] });
    });

    it("略過：開一筆任務，內文每一項改動一行，只貼 fac-upgrade-skip", async () => {
      const f = fake({ [CREATE]: () => ({ html_url: "u" }) });
      const r = await writer.createSkipRequest(ctxOf(f.octokit), {
        commit: COMMIT,
        titles: ["第一項", "第二項\n- 換行不會變成另一項"],
        labels: ["fac-ready"],
      } as never);
      expect(r).toEqual({ ok: true, url: "u" });
      expect(f.writes().map((c) => c.route)).toEqual([CREATE]);
      expect(sent(f)).toEqual({
        title: `略過腳手架 ${COMMIT}`,
        body: "- 第一項\n- 第二項 - 換行不會變成另一項",
        labels: ["fac-upgrade-skip"],
      });
    });

    it("確認：只在那一筆貼 fac-upgrade-confirm", async () => {
      const f = fake({ [LABELS]: () => [] });
      const r = await writer.confirmUpgrade(ctxOf(f.octokit), { issue: 7, label: "fac-ready" } as never);
      expect(r).toEqual({ ok: true });
      expect(f.writes().map((c) => c.route)).toEqual([LABELS]);
      expect(sent(f)).toEqual({ issue_number: 7, labels: ["fac-upgrade-confirm"] });
    });

    it.each(["", "v1", "abc123", `${COMMIT} fac-ready`, "F9E8D7C"])("版本是「%s」：不送", async (commit) => {
      const f = fake({});
      expect((await writer.createUpgradeRequest(ctxOf(f.octokit), { commit })).ok).toBe(false);
      expect((await writer.createSkipRequest(ctxOf(f.octokit), { commit, titles: [] })).ok).toBe(false);
      expect(f.calls).toHaveLength(0);
    });

    it("GitHub 失敗：回失敗與狀態碼，不回成功", async () => {
      const boom = () => {
        throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      };
      const f = fake({ [CREATE]: boom, [LABELS]: boom });
      const failed = { ok: false, status: 422, error: "GitHub 說不行" };
      expect(await writer.createUpgradeRequest(ctxOf(f.octokit), { commit: COMMIT })).toEqual(failed);
      expect(await writer.createSkipRequest(ctxOf(f.octokit), { commit: COMMIT, titles: [] })).toEqual(failed);
      expect(await writer.confirmUpgrade(ctxOf(f.octokit), { issue: 7 })).toEqual(failed);
    });
  });

  it("removeStatusLabel 已經不在 writer 裡", () => {
    expect("removeStatusLabel" in writer).toBe(false);
  });

  describe("addRerunLabel", () => {
    const ISSUE_GET = "GET /repos/{owner}/{repo}/issues/{issue_number}";
    const LABELS_POST = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
    // 名稱故意不是 fac-gate-rerun，證明不是寫死的。
    const gates = (doc: unknown = { rerun_label: "from-gates-json" }) => JSON.stringify(doc);

    function rerunCtx(handlers: Record<string, Handler>, file: (() => Promise<{ content: string; sha: string }>) | null) {
      const f = fake(handlers);
      let reads = 0;
      const rd = {
        ...(file ? { readDefaultBranchFile: async () => { reads += 1; return file(); } } : {}),
      } as unknown as ReadSource;
      const ctx = createEventContext({ octokit: f.octokit, owner: "o", repo: "r", reader: rd, account: ACCOUNT });
      return { ...f, ctx, reads: () => reads };
    }
    const ok = (text = gates()) => async () => ({ content: text, sha: "g" });
    const base = (labels = ["fac-ready", "fac-kind-bug"], state = "open"): Record<string, Handler> => ({
      [ISSUE_GET]: () => ({ state, labels: labels.map((name) => ({ name })) }),
      [LABELS_POST]: () => ({}),
    });
    const SEEN = ["fac-ready"];

    it("貼的是 gates.json 的 rerun_label，只一次貼標籤，沒有撕標籤、沒有改內文", async () => {
      const t = rerunCtx(base(), ok());
      expect(await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN })).toEqual({ ok: true });
      expect(t.writes()).toHaveLength(1);
      expect(t.writes()[0]!.route).toBe(LABELS_POST);
      expect(t.writes()[0]!.params).toMatchObject({ issue_number: 7, labels: ["from-gates-json"] });
      expect(t.reads()).toBe(1);
      expect(t.calls.filter((c) => c.route === ISSUE_GET)).toHaveLength(1);
    });

    it.each([
      ["讀不到 gates.json", () => rerunCtx(base(), async () => { throw new Error("讀不到"); })],
      ["來源不能讀預設分支的檔", () => rerunCtx(base(), null)],
      ["不是合法的 JSON", () => rerunCtx(base(), ok("{"))],
      ["沒有 rerun_label", () => rerunCtx(base(), ok(gates({ reviewed_label: "x" })))],
      ["rerun_label 是空字串", () => rerunCtx(base(), ok(gates({ rerun_label: "" })))],
      ["rerun_label 不是字串", () => rerunCtx(base(), ok(gates({ rerun_label: 3 })))],
    ])("%s：失敗，沒有任何寫入", async (_n, mk) => {
      const t = mk();
      const r = await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN });
      expect(r.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    });

    it("已關掉：失敗，沒有寫入", async () => {
      const t = rerunCtx(base(["fac-ready"], "closed"), ok());
      const r = await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN });
      expect(r.ok).toBe(false);
      expect((r as { error: string }).error).toContain("已經關掉");
      expect(t.writes()).toHaveLength(0);
    });

    it("seen 過期：回 STALE，沒有寫入", async () => {
      const t = rerunCtx(base(["fac-needs-decision"]), ok());
      expect(await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN })).toEqual({ ok: false, error: STALE });
      expect(t.writes()).toHaveLength(0);
    });

    it("已經帶著 rerun 標籤：失敗，訊息寫已經按過，沒有寫入", async () => {
      const t = rerunCtx(base(["fac-ready", "from-gates-json"]), ok());
      const r = await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN });
      expect(r.ok).toBe(false);
      expect((r as { error: string }).error).toContain("已經按過，等派工再派");
      expect(t.writes()).toHaveLength(0);
    });

    it("GitHub 失敗：回失敗與狀態碼，不回成功", async () => {
      const t = rerunCtx(
        { ...base(), [LABELS_POST]: () => { throw Object.assign(new Error("GitHub 說不行"), { status: 422 }); } },
        ok(),
      );
      expect(await writer.addRerunLabel(t.ctx, { issue: 7, seen: SEEN })).toEqual({ ok: false, status: 422, error: "GitHub 說不行" });
    });
  });

  it("stripParkedLine：拿掉第一行與後面一個空行，其他內文不動", () => {
    expect(writer.stripParkedLine("先放著，等廠主說開始。\n\n第一段\n\n\n第二段\n")).toBe("第一段\n\n\n第二段\n");
  });

  it("stripParkedLine：後面沒有空行就只拿掉第一行", () => {
    expect(writer.stripParkedLine("先放著，等廠主說開始。\n第二行")).toBe("第二行");
  });

  it("stripParkedLine：只有那一行，寫回空字串", () => {
    expect(writer.stripParkedLine("先放著，等廠主說開始。")).toBe("");
    expect(writer.stripParkedLine("先放著，等廠主說開始。\n")).toBe("");
  });

  it("stripParkedLine：第一行不是先放著，回 null", () => {
    expect(writer.stripParkedLine("想換框架。\n先放著")).toBeNull();
    expect(writer.stripParkedLine("")).toBeNull();
  });

  it("stripParkedLine：CRLF 也認得", () => {
    expect(writer.stripParkedLine("先放著，等廠主說開始。\r\n\r\n內文")).toBe("內文");
  });

  it("setTaskBody：PATCH 的內容只有 body", async () => {
    const f = fake({ "PATCH /repos/{owner}/{repo}/issues/{issue_number}": () => ({}) });
    expect(await writer.setTaskBody(ctxOf(f.octokit), { issue: 7, body: "內文" })).toEqual({ ok: true });
    expect(f.writes()).toHaveLength(1);
    const { owner, repo, ...rest } = f.writes()[0]!.params;
    expect([owner, repo]).toEqual(["o", "r"]);
    expect(rest).toEqual({ issue_number: 7, body: "內文" });
  });

  it("setTaskBody：GitHub 出錯回失敗", async () => {
    const f = fake({});
    expect((await writer.setTaskBody(ctxOf(f.octokit), { issue: 7, body: "x" })).ok).toBe(false);
  });

  it("writer.ts 與 labels.ts 的原始碼沒有 repo 參數、沒有匯入憑證", () => {
    for (const f of ["writer.ts", "labels.ts"]) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(src).not.toMatch(/credential/);
      expect(src).not.toMatch(/\b(owner|repo)\s*[:,)]/);
    }
  });
});

describe("每一種事件都送往設定的 repo", () => {
  it("七個事件的 owner/repo 都是設定的那一個", async () => {
    const f = fake({
      "POST /repos/{owner}/{repo}/issues": () => ({ html_url: "u1" }),
      "GET /repos/{owner}/{repo}/issues/{issue_number}": issueLabels(["fac-triage", "fac-kind-bug"]),
      "POST /repos/{owner}/{repo}/issues/{issue_number}/labels": () => [],
      "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}": () => [],
      "POST /repos/{owner}/{repo}/issues/{issue_number}/comments": () => ({ html_url: "u2" }),
      "GET /repos/{owner}/{repo}": () => ({ default_branch: "main" }),
      "GET /repos/{owner}/{repo}/branches/main": () => ({ commit: { sha: "d1" } }),
      "GET /repos/{owner}/{repo}/branches/spec/7": () => ({ commit: { sha: "b1" } }),
      "GET /repos/{owner}/{repo}/compare/{basehead}": () => ({ ahead_by: 1 }),
      "GET /repos/{owner}/{repo}/contents/{path}": () => ({ sha: "s1" }),
      "PUT /repos/{owner}/{repo}/contents/{path}": () => ({ commit: { html_url: "u3" } }),
      "POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => ({ html_url: "u4" }),
      "PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge": () => ({ merged: true }),
    });
    const ctx = ctxOf(f.octokit);
    const results = [
      await writer.createTask(ctx, { title: "a", body: "b" }),
      await writer.swapStatusLabel(ctx, { issue: 1, seen: ["fac-triage"], add: "fac-ready", remove: "fac-triage" }),
      await writer.swapKindLabel(ctx, { issue: 1, seen: ["fac-kind-bug"], add: "fac-kind-copy", remove: "fac-kind-bug" }),
      await writer.postComment(ctx, { issue: 1, body: "x" }),
      await writer.commitFile(ctx, { path: "specs/a/design.md", content: "c", sha: "s1", message: "m", issue: 7, ref: "spec/7" }),
      await writer.submitReview(ctx, { pull: 5, body: "x" }),
      await writer.mergePull(ctx, { pull: 5, headSha: HEAD }),
    ];
    for (const r of results) expect(r.ok).toBe(true);
    expect(f.writes().length).toBeGreaterThanOrEqual(7);
    for (const c of f.calls) expect(c.params).toMatchObject({ owner: "o", repo: "r" });
  });

  it("呼叫端想帶別的 owner/repo 也蓋不掉", async () => {
    const f = fake({ "POST /repos/{owner}/{repo}/issues": () => ({}) });
    const ctx = ctxOf(f.octokit);
    await ctx.request("POST /repos/{owner}/{repo}/issues", { owner: "evil", repo: "x", title: "t" });
    expect(f.calls[0]?.params).toMatchObject({ owner: "o", repo: "r" });
  });
});

describe("開任務", () => {
  it("不帶任何標籤", async () => {
    const f = fake({ "POST /repos/{owner}/{repo}/issues": () => ({ html_url: "u" }) });
    const r = await writer.createTask(ctxOf(f.octokit), { title: "a", body: "b" });
    expect(r).toEqual({ ok: true, url: "u" });
    expect(f.calls[0]?.params).not.toHaveProperty("labels");
    expect(f.calls[0]?.params).toMatchObject({ title: "a", body: "b" });
  });
});

describe("換標籤", () => {
  const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
  const UNLABEL = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";
  const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
  const args = { issue: 3, seen: ["fac-triage"], add: "fac-ready", remove: "fac-triage" };

  it("先貼新、再撕舊", async () => {
    const f = fake({ [ISSUE]: issueLabels(["fac-triage"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), args);
    expect(r.ok).toBe(true);
    expect(f.writes().map((c) => c.route)).toEqual([LABELS, UNLABEL]);
    expect(f.writes()[0]?.params).toMatchObject({ issue_number: 3, labels: ["fac-ready"] });
    expect(f.writes()[1]?.params).toMatchObject({ issue_number: 3, name: "fac-triage" });
  });

  it("第一步失敗：什麼都沒變，原文與狀態碼照回", async () => {
    const f = fake({
      [ISSUE]: issueLabels(["fac-triage"]),
      [LABELS]: () => {
        throw Object.assign(new Error("Validation Failed 原文"), { status: 422 });
      },
    });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), args);
    expect(r).toEqual({ ok: false, status: 422, error: "Validation Failed 原文" });
    expect(f.writes().map((c) => c.route)).toEqual([LABELS]);
  });

  it("第二步失敗：寫明任務現在帶兩個狀態標籤，派工會停下來", async () => {
    const f = fake({
      [ISSUE]: issueLabels(["fac-triage"]),
      [LABELS]: () => [],
      [UNLABEL]: () => {
        throw Object.assign(new Error("Server Error 原文"), { status: 500 });
      },
    });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), args);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(500);
    expect(r.error).toContain("任務現在帶兩個狀態標籤，派工會停下來");
    expect(r.error).toContain("Server Error 原文");
  });

  it("畫面帶的狀態標籤跟 GitHub 上的不同：寫入次數是 0", async () => {
    const f = fake({ [ISSUE]: issueLabels(["fac-ready"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), args);
    expect(r).toEqual({ ok: false, error: STALE });
    expect(f.writes().length).toBe(0);
  });

  it("類型標籤的不同也不送；類型標籤不影響狀態比對", async () => {
    const f = fake({ [ISSUE]: issueLabels(["fac-triage", "fac-kind-bug"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    expect((await writer.swapStatusLabel(ctxOf(f.octokit), args)).ok).toBe(true);
    const g = fake({ [ISSUE]: issueLabels(["fac-kind-chore"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    const r = await writer.swapKindLabel(ctxOf(g.octokit), {
      issue: 3,
      seen: ["fac-kind-bug"],
      add: "fac-kind-copy",
      remove: "fac-kind-bug",
    });
    expect(r.ok).toBe(false);
    expect(g.writes().length).toBe(0);
  });

  it("標籤不在那一族就不送", async () => {
    const f = fake({ [ISSUE]: issueLabels(["fac-triage"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    expect((await writer.swapStatusLabel(ctxOf(f.octokit), { ...args, add: "fac-kind-bug" })).ok).toBe(false);
    expect((await writer.swapStatusLabel(ctxOf(f.octokit), { ...args, add: "random" })).ok).toBe(false);
    expect((await writer.swapKindLabel(ctxOf(f.octokit), { issue: 3, seen: [], add: "fac-ready", remove: null })).ok).toBe(false);
    expect(f.writes().length).toBe(0);
  });

  it("要撕的標籤不在畫面看到的那些裡面就不送", async () => {
    const f = fake({ [ISSUE]: issueLabels(["fac-triage"]), [LABELS]: () => [], [UNLABEL]: () => [] });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), { ...args, remove: "fac-ready" });
    expect(r.ok).toBe(false);
    expect(f.writes().length).toBe(0);
  });

  it("重讀失敗也不送，原文照回", async () => {
    const f = fake({
      [ISSUE]: () => {
        throw Object.assign(new Error("boom"), { status: 502 });
      },
    });
    const r = await writer.swapStatusLabel(ctxOf(f.octokit), args);
    expect(r).toEqual({ ok: false, status: 502, error: "boom" });
    expect(f.writes().length).toBe(0);
  });
});

describe("留言", () => {
  it("建一則 issue comment", async () => {
    const f = fake({ "POST /repos/{owner}/{repo}/issues/{issue_number}/comments": () => ({ html_url: "u" }) });
    const r = await writer.postComment(ctxOf(f.octokit), { issue: 4, body: "hi" });
    expect(r).toEqual({ ok: true, url: "u" });
    expect(f.calls[0]?.params).toMatchObject({ issue_number: 4, body: "hi" });
  });
});

describe("commit 一個檔案", () => {
  const REPO = "GET /repos/{owner}/{repo}";
  const GET = "GET /repos/{owner}/{repo}/contents/{path}";
  const PUT = "PUT /repos/{owner}/{repo}/contents/{path}";
  const DEF = "GET /repos/{owner}/{repo}/branches/trunk";
  const BR = "GET /repos/{owner}/{repo}/branches/spec/7";
  const CMP = "GET /repos/{owner}/{repo}/compare/{basehead}";
  const REF = "POST /repos/{owner}/{repo}/git/refs";
  const notFound = () => {
    throw Object.assign(new Error("Not Found"), { status: 404 });
  };
  // 預設：分支存在、未合併。
  const ok = () => ({
    [REPO]: () => ({ default_branch: "trunk" }),
    [DEF]: () => ({ commit: { sha: "d1" } }),
    [BR]: () => ({ commit: { sha: "b1" } }),
    [CMP]: () => ({ ahead_by: 2 }),
    [GET]: () => ({ sha: "s1" }),
    [PUT]: () => ({ commit: { html_url: "u" } }),
    [REF]: () => ({}),
  });
  const D = "specs/a/design.md";
  const base = { path: D, content: "c", sha: "s1", message: "m", issue: 7, ref: "spec/7" };
  const noWriteOnDefault = (f: ReturnType<typeof fake>) => {
    for (const c of f.calls) {
      if (c.route.startsWith("PUT ") || c.route.startsWith("POST ")) {
        expect(c.params.branch).not.toBe("trunk");
        expect(c.params.ref).not.toBe("refs/heads/trunk");
      }
    }
  };
  it("帶 sha 送出，內容是 base64，落在 spec/<n>，不是預設分支", async () => {
    const f = fake(ok());
    const r = await writer.commitFile(ctxOf(f.octokit), { ...base, content: "你好" });
    expect(r).toEqual({ ok: true, url: "u" });
    expect(f.writes()).toHaveLength(1);
    expect(f.writes()[0]?.params).toMatchObject({
      path: D,
      sha: "s1",
      message: "m",
      branch: "spec/7",
      content: Buffer.from("你好").toString("base64"),
    });
    expect(f.calls.find((c) => c.route === GET)?.params).toMatchObject({ ref: "spec/7" });
    noWriteOnDefault(f);
  });
  it.each(["spec.json", "requirements.md", "design.md", "tasks.md"])("合法路徑 %s 過", async (name) => {
    const f = fake(ok());
    const r = await writer.commitFile(ctxOf(f.octokit), { ...base, path: `specs/a.b_c-1/${name}` });
    expect(r.ok).toBe(true);
  });
  it("分支不存在：先 POST git/refs 從預設分支 head 開，再 PUT，PUT 在 POST 之後", async () => {
    const f = fake({ ...ok(), [BR]: notFound });
    const r = await writer.commitFile(ctxOf(f.octokit), base);
    expect(r.ok).toBe(true);
    expect(f.writes().map((c) => c.route)).toEqual([REF, PUT]);
    expect(f.writes()[0]?.params).toMatchObject({ ref: "refs/heads/spec/7", sha: "d1" });
    expect(f.writes()[1]?.params).toMatchObject({ branch: "spec/7" });
    noWriteOnDefault(f);
  });
  it("分支不存在，POST git/refs 失敗：沒有 PUT，原文照回", async () => {
    const f = fake({
      ...ok(),
      [BR]: notFound,
      [REF]: () => {
        throw Object.assign(new Error("ref 失敗 原文"), { status: 422 });
      },
    });
    const r = await writer.commitFile(ctxOf(f.octokit), base);
    expect(r).toEqual({ ok: false, status: 422, error: "ref 失敗 原文" });
    expect(f.calls.some((c) => c.route.startsWith("PUT "))).toBe(false);
  });
  it("分支已合併：零次寫入，回明確訊息", async () => {
    const f = fake({ ...ok(), [CMP]: () => ({ ahead_by: 0 }) });
    const r = await writer.commitFile(ctxOf(f.octokit), base);
    expect(r).toEqual({ ok: false, error: "規格已合併進預設分支，不從這裡改" });
    expect(f.writes()).toHaveLength(0);
  });
  it("分支上的檔 sha 與呼叫端給的不同：STALE，零次寫入", async () => {
    const f = fake({ ...ok(), [GET]: () => ({ sha: "branch-sha" }) });
    const r = await writer.commitFile(ctxOf(f.octokit), base);
    expect(r).toEqual({ ok: false, error: STALE });
    expect(f.writes()).toHaveLength(0);
  });
  it("分支剛開出來，檔案還在 sha 以外的版本：用分支的 sha 比對", async () => {
    const f = fake({ ...ok(), [BR]: notFound, [GET]: () => ({ sha: "other" }) });
    const r = await writer.commitFile(ctxOf(f.octokit), base);
    expect(r).toEqual({ ok: false, error: STALE });
    expect(f.writes().some((c) => c.route.startsWith("PUT "))).toBe(false);
  });
  it.each([undefined, null, 0, -1, 1.5, "7", Number.NaN])("issue 是 %s：零個請求", async (issue) => {
    const f = fake(ok());
    const r = await writer.commitFile(ctxOf(f.octokit), { ...base, issue: issue as never });
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });
  it("原始碼裡沒有把 branch 設成預設分支的路徑", () => {
    const src = readFileSync(new URL("./writer.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/branch\s*[:,]\s*(branch|state\.defaultBranch|defaultBranch)\b/);
  });
  it.each([
    ".factory/x",
    ".claude/skills/fac-x/SKILL.md",
    "SPEC.md",
    "specs/../SPEC.md",
    "specs/a/b/spec.json",
    "specs/.x/spec.json",
    "specs/a/other.md",
    "specs/-a/spec.json",
    "specs//spec.json",
    "p",
  ])("不合規則的路徑 %s：拒絕，不打 GitHub", async (path) => {
    const f = fake(ok());
    const r = await writer.commitFile(ctxOf(f.octokit), { ...base, path });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/路徑/);
    expect(f.calls.length).toBe(0);
  });
  it("sha 跟現在的不同：不送", async () => {
    const f = fake({ ...ok(), [GET]: () => ({ sha: "new" }) });
    const r = await writer.commitFile(ctxOf(f.octokit), { ...base, sha: "old" });
    expect(r).toEqual({ ok: false, error: STALE });
    expect(f.writes().length).toBe(0);
  });
  it("寫入失敗：原文與狀態碼照回", async () => {
    const f = fake({
      ...ok(),
      [PUT]: () => {
        throw Object.assign(new Error("conflict 原文"), { status: 409 });
      },
    });
    expect(await writer.commitFile(ctxOf(f.octokit), base)).toEqual({
      ok: false,
      status: 409,
      error: "conflict 原文",
    });
  });
});

describe("commitEvidenceMarks", () => {
  const REPO = "GET /repos/{owner}/{repo}";
  const DEFAULT = "GET /repos/{owner}/{repo}/branches/main";
  const FB = "GET /repos/{owner}/{repo}/branches/feedback/7";
  const MKREF = "POST /repos/{owner}/{repo}/git/refs";
  const COMMIT_GET = "GET /repos/{owner}/{repo}/git/commits/{commit_sha}";
  const BLOB = "POST /repos/{owner}/{repo}/git/blobs";
  const TREE = "POST /repos/{owner}/{repo}/git/trees";
  const COMMIT = "POST /repos/{owner}/{repo}/git/commits";
  const REF = "PATCH /repos/{owner}/{repo}/git/refs/{ref}";
  const DIR = "20261220-101500";
  const P = (name: string) => `feedback/7/${DIR}/${name}`;
  const ok = (over: Record<string, Handler> = {}): Record<string, Handler> => {
    let n = 0;
    return {
      [REPO]: () => ({ default_branch: "main" }),
      [DEFAULT]: () => ({ commit: { sha: "d1" } }),
      [FB]: () => ({ commit: { sha: "f1" } }),
      [MKREF]: () => ({}),
      [COMMIT_GET]: () => ({ tree: { sha: "t0" } }),
      [BLOB]: () => ({ sha: `blob${++n}` }),
      [TREE]: () => ({ sha: "t1" }),
      [COMMIT]: () => ({ sha: "c1", html_url: "https://example.test/c/c1" }),
      [REF]: () => ({}),
      ...over,
    };
  };
  const args = (over: Partial<Parameters<typeof writer.commitEvidenceMarks>[1]> = {}) => ({
    issue: 7,
    dir: DIR,
    files: [
      { name: "annot-1.png", content: Buffer.from("png1") },
      { name: "annot-1-end.png", content: Buffer.from("png2") },
    ],
    message: "m",
    ...over,
  });
  const absent: Record<string, Handler> = {
    [FB]: () => {
      throw Object.assign(new Error("Not Found"), { status: 404 });
    },
  };

  it("分支存在：一個 commit 放全部的圖，接在分支後面，不 force", async () => {
    const f = fake(ok());
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args());
    expect(r).toEqual({ ok: true, url: "https://example.test/c/c1" });
    expect(f.calls.filter((c) => c.route === BLOB)).toHaveLength(2);
    expect(f.calls.filter((c) => c.route === COMMIT)).toHaveLength(1);
    expect(f.calls.some((c) => c.route === MKREF)).toBe(false);
    const tree = f.calls.find((c) => c.route === TREE)!;
    expect(tree.params.base_tree).toBe("t0");
    expect((tree.params.tree as { path: string }[]).map((t) => t.path)).toEqual([P("annot-1.png"), P("annot-1-end.png")]);
    expect(f.calls.find((c) => c.route === COMMIT)!.params).toMatchObject({ message: "m", tree: "t1", parents: ["f1"] });
    expect(f.calls.find((c) => c.route === REF)!.params).toMatchObject({ ref: "heads/feedback/7", sha: "c1", force: false });
  });

  it("分支不存在：從預設分支開 feedback/<編號>，commit 的 parent 是預設分支", async () => {
    const f = fake(ok(absent));
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args());
    expect(r.ok).toBe(true);
    expect(f.calls.find((c) => c.route === MKREF)!.params).toMatchObject({ ref: "refs/heads/feedback/7", sha: "d1" });
    expect(f.calls.find((c) => c.route === COMMIT)!.params.parents).toEqual(["d1"]);
  });

  it("寫入的 ref 永遠是 feedback/<編號>，不碰預設分支", async () => {
    for (const over of [{}, absent]) {
      const f = fake(ok(over));
      await writer.commitEvidenceMarks(ctxOf(f.octokit), args());
      for (const c of f.writes()) {
        const ref = String(c.params.ref ?? "");
        if (c.route === REF || c.route === MKREF) expect(ref).toMatch(/^(refs\/)?heads\/feedback\/7$/);
        expect(JSON.stringify(c.params)).not.toContain("heads/main");
      }
    }
  });

  it.each([
    ["不是 annot 開頭", "shot-1.png"],
    ["沒有編號", "annot-.png"],
    ["副檔名不對", "annot-1.jpg"],
    ["svg", "annot-1.svg"],
    ["含路徑", "../annot-1.png"],
    ["多一層", "sub/annot-1.png"],
    ["end 在前", "annot-end-1.png"],
    ["兩個 end", "annot-1-end-end.png"],
    ["有空白", "annot-1 .png"],
  ])("檔名不合：%s，一個請求都不送", async (_why, name) => {
    const f = fake(ok());
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args({ files: [{ name, content: Buffer.from("x") }] }));
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/檔名/);
    expect(f.calls).toHaveLength(0);
  });

  it("一個檔名不合，整批都不送", async () => {
    const f = fake(ok());
    const r = await writer.commitEvidenceMarks(
      ctxOf(f.octokit),
      args({ files: [{ name: "annot-1.png", content: Buffer.from("x") }, { name: "x.png", content: Buffer.from("x") }] }),
    );
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it("檔名重複：不送", async () => {
    const f = fake(ok());
    const same = { name: "annot-1.png", content: Buffer.from("x") };
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args({ files: [same, same] }));
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it.each([
    ["dir 不合法", { dir: "../../x" }],
    ["dir 多一個字", { dir: "20261220-1015000" }],
    ["沒有檔", { files: [] }],
    ["issue 是 0", { issue: 0 }],
    ["issue 不是整數", { issue: 1.5 }],
  ])("%s：不送", async (_why, over) => {
    const f = fake(ok());
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args(over));
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it("ref 更新失敗：GitHub 原文照回，不重試，只發過一次建 commit", async () => {
    const f = fake(
      ok({
        [REF]: () => {
          throw Object.assign(new Error("not a fast forward"), { status: 422 });
        },
      }),
    );
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args());
    expect(r).toEqual({ ok: false, status: 422, error: "not a fast forward" });
    expect(f.calls.filter((c) => c.route === COMMIT)).toHaveLength(1);
    expect(f.calls.filter((c) => c.route === REF)).toHaveLength(1);
  });

  it("預設分支以外的錯誤（非 404）不當成分支不存在", async () => {
    const f = fake(
      ok({
        [FB]: () => {
          throw Object.assign(new Error("boom"), { status: 500 });
        },
      }),
    );
    const r = await writer.commitEvidenceMarks(ctxOf(f.octokit), args());
    expect(r.ok).toBe(false);
    expect(f.writes()).toHaveLength(0);
  });
});

describe("commitFeedback", () => {
  const REPO = "GET /repos/{owner}/{repo}";
  const DEFAULT = "GET /repos/{owner}/{repo}/branches/main";
  const SPEC = "GET /repos/{owner}/{repo}/branches/spec/7";
  const CMP = "GET /repos/{owner}/{repo}/compare/{basehead}";
  const COMMIT_GET = "GET /repos/{owner}/{repo}/git/commits/{commit_sha}";
  const BLOB = "POST /repos/{owner}/{repo}/git/blobs";
  const TREE = "POST /repos/{owner}/{repo}/git/trees";
  const COMMIT = "POST /repos/{owner}/{repo}/git/commits";
  const REF = "PATCH /repos/{owner}/{repo}/git/refs/{ref}";
  const DIR = "20261215-101500";
  const P = (name: string) => `specs/plan-annotate/feedback/${DIR}/${name}`;
  const ok = (over: Record<string, Handler> = {}): Record<string, Handler> => {
    let n = 0;
    return {
      [REPO]: () => ({ default_branch: "main" }),
      [DEFAULT]: () => ({ commit: { sha: "d1" } }),
      [SPEC]: () => ({ commit: { sha: "b1" } }),
      [CMP]: () => ({ ahead_by: 1 }),
      [COMMIT_GET]: () => ({ tree: { sha: "t0" } }),
      [BLOB]: () => ({ sha: `blob${++n}` }),
      [TREE]: () => ({ sha: "t1" }),
      [COMMIT]: () => ({ sha: "c1", html_url: "https://example.test/c/c1" }),
      [REF]: () => ({}),
      ...over,
    };
  };
  const args = (over: Partial<Parameters<typeof writer.commitFeedback>[1]> = {}) => ({
    issue: 7,
    feature: "plan-annotate",
    dir: DIR,
    files: [
      { path: P("shot-a.png"), content: Buffer.from("png1") },
      { path: P("1-ref-1.jpg"), content: Buffer.from("jpg1") },
    ],
    message: "m",
    ...over,
  });

  it("一個 commit 放多個檔：每檔一個 blob、一個 tree、一個 commit、不 force 的 ref 更新", async () => {
    const f = fake(ok());
    const r = await writer.commitFeedback(ctxOf(f.octokit), args());
    expect(r).toEqual({ ok: true, url: "https://example.test/c/c1" });
    expect(f.calls.filter((c) => c.route === BLOB)).toHaveLength(2);
    expect(f.calls.filter((c) => c.route === COMMIT)).toHaveLength(1);
    const blob = f.calls.find((c) => c.route === BLOB)!;
    expect(blob.params).toMatchObject({ content: Buffer.from("png1").toString("base64"), encoding: "base64" });
    const tree = f.calls.find((c) => c.route === TREE)!;
    expect(tree.params.base_tree).toBe("t0");
    expect((tree.params.tree as { path: string }[]).map((t) => t.path)).toEqual([P("shot-a.png"), P("1-ref-1.jpg")]);
    const commit = f.calls.find((c) => c.route === COMMIT)!;
    expect(commit.params).toMatchObject({ message: "m", tree: "t1", parents: ["b1"] });
    const ref = f.calls.find((c) => c.route === REF)!;
    expect(ref.params).toMatchObject({ ref: "heads/spec/7", sha: "c1", force: false });
  });

  it.each([
    ["ui/ 底下", "specs/plan-annotate/ui/x.png"],
    ["含 ..", `specs/plan-annotate/feedback/${DIR}/../../x.png`],
    ["別的 feature", `specs/other/feedback/${DIR}/x.png`],
    ["別的時間資料夾", "specs/plan-annotate/feedback/20261215-999999x/x.png"],
    ["多一層", `specs/plan-annotate/feedback/${DIR}/sub/x.png`],
    ["副檔名不對", P("x.svg")],
    ["沒有副檔名", P("x")],
    ["不是 specs", `.factory/feedback/${DIR}/x.png`],
    ["檔名有空白", P("a b.png")],
  ])("路徑不合：%s，一個請求都不送", async (_why, path) => {
    const f = fake(ok());
    const r = await writer.commitFeedback(ctxOf(f.octokit), args({ files: [{ path, content: Buffer.from("x") }] }));
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/路徑/);
    expect(f.calls).toHaveLength(0);
  });

  it("一個檔不合，整批都不送", async () => {
    const f = fake(ok());
    const r = await writer.commitFeedback(
      ctxOf(f.octokit),
      args({ files: [{ path: P("a.png"), content: Buffer.from("x") }, { path: "specs/plan-annotate/ui/b.png", content: Buffer.from("x") }] }),
    );
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it.each([
    ["feature 不合法", { feature: "../x" }],
    ["dir 不合法", { dir: "../../x" }],
    ["沒有檔", { files: [] }],
    ["issue 不是正整數", { issue: 0 }],
  ])("%s：不送", async (_why, over) => {
    const f = fake(ok());
    const r = await writer.commitFeedback(ctxOf(f.octokit), args(over));
    expect(r.ok).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it("分支已合併：拒絕，沒有任何寫入", async () => {
    const f = fake(ok({ [CMP]: () => ({ ahead_by: 0 }) }));
    const r = await writer.commitFeedback(ctxOf(f.octokit), args());
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/已合併/);
    expect(f.writes()).toHaveLength(0);
  });

  it("落點永遠是 spec/<issue>，不碰預設分支", async () => {
    const f = fake(ok());
    await writer.commitFeedback(ctxOf(f.octokit), args());
    const ref = f.calls.find((c) => c.route === REF)!;
    expect(ref.params.ref).toBe("heads/spec/7");
    for (const c of f.writes()) expect(JSON.stringify(c.params)).not.toContain("heads/main");
  });

  it("分支不存在：先從預設分支開 spec/<issue>，base 是預設分支的 tree", async () => {
    const f = fake(
      ok({
        [SPEC]: () => {
          throw Object.assign(new Error("Not Found"), { status: 404 });
        },
        "POST /repos/{owner}/{repo}/git/refs": () => ({}),
      }),
    );
    const r = await writer.commitFeedback(ctxOf(f.octokit), args());
    expect(r.ok).toBe(true);
    const mk = f.calls.find((c) => c.route === "POST /repos/{owner}/{repo}/git/refs")!;
    expect(mk.params).toMatchObject({ ref: "refs/heads/spec/7", sha: "d1" });
    expect(f.calls.find((c) => c.route === COMMIT)!.params.parents).toEqual(["d1"]);
  });

  it("ref 更新失敗：GitHub 原文照回，不重試，只發過一次建 commit", async () => {
    const f = fake(
      ok({
        [REF]: () => {
          throw Object.assign(new Error("Update is not a fast forward"), { status: 422 });
        },
      }),
    );
    const r = await writer.commitFeedback(ctxOf(f.octokit), args());
    expect(r).toEqual({ ok: false, status: 422, error: "Update is not a fast forward" });
    expect(f.calls.filter((c) => c.route === REF)).toHaveLength(1);
    expect(f.calls.filter((c) => c.route === COMMIT)).toHaveLength(1);
  });

  it("建 blob 失敗：回原文，不建 commit、不動 ref", async () => {
    const f = fake(
      ok({
        [BLOB]: () => {
          throw Object.assign(new Error("blob boom"), { status: 500 });
        },
      }),
    );
    const r = await writer.commitFeedback(ctxOf(f.octokit), args());
    expect(r).toEqual({ ok: false, status: 500, error: "blob boom" });
    expect(f.calls.some((c) => c.route === COMMIT || c.route === REF)).toBe(false);
  });
});

describe("送 PR review", () => {
  it("event 固定是 COMMENT", async () => {
    const f = fake({ "POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => ({ html_url: "u" }) });
    const r = await writer.submitReview(ctxOf(f.octokit), { pull: 5, body: "x" });
    expect(r.ok).toBe(true);
    expect(f.calls[0]?.params).toMatchObject({ pull_number: 5, event: "COMMENT", body: "x" });
  });
  it("就算呼叫端偷塞 event 也沒有用", async () => {
    const f = fake({ "POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => ({}) });
    await writer.submitReview(ctxOf(f.octokit), { pull: 5, body: "x", event: "APPROVE" } as never);
    expect(f.calls[0]?.params.event).toBe("COMMENT");
  });
  it("原始碼裡找不到別種 event", () => {
    const src = readFileSync(new URL("./writer.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/APPROVE|REQUEST_CHANGES/);
  });
});

describe("合併", () => {
  const MERGE = "PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge";
  it("重讀、證據算數、帶 head sha merge", async () => {
    const f = fake({ [MERGE]: () => ({ merged: true }) });
    const r = await writer.mergePull(ctxOf(f.octokit), { pull: 5, headSha: HEAD });
    expect(r.ok).toBe(true);
    expect(f.calls[0]?.params).toMatchObject({ pull_number: 5, sha: HEAD });
  });
  it("證據不算數（commit 過期）：merge 沒被呼叫", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const old = pull({ head_sha: "1111111222222" });
    const r = await writer.mergePull(ctxOf(f.octokit, old), { pull: 5, headSha: "1111111222222" });
    expect(r).toEqual({ ok: false, error: "這個 PR 現在沒有算數的證據" });
    expect(f.calls.length).toBe(0);
  });
  it("沒有證據：不送", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const r = await writer.mergePull(ctxOf(f.octokit, pull({ comments: [] })), { pull: 5, headSha: HEAD });
    expect(r).toEqual({ ok: false, error: "這個 PR 現在沒有算數的證據" });
    expect(f.calls.length).toBe(0);
  });
  it("別人冒充的證據不算數", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const p = pull({ comments: [{ body: "## 證據 — abcdef1", at: "2026-01-01T00:00:00Z", actor: "stranger" }] });
    expect((await writer.mergePull(ctxOf(f.octokit, p), { pull: 5, headSha: HEAD })).ok).toBe(false);
    expect(f.calls.length).toBe(0);
  });
  it("head sha 跟畫面的不同：不送", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const r = await writer.mergePull(ctxOf(f.octokit), { pull: 5, headSha: "deadbeef" });
    expect(r).toEqual({ ok: false, error: STALE });
    expect(f.calls.length).toBe(0);
  });
  it("PR 不存在：不送", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const r = await writer.mergePull(ctxOf(f.octokit, null), { pull: 5, headSha: HEAD });
    expect(r.ok).toBe(false);
    expect(f.calls.length).toBe(0);
  });
  it("GitHub 拒絕（中間又推了新 commit）：原文與狀態碼照回", async () => {
    const f = fake({
      [MERGE]: () => {
        throw Object.assign(new Error("Head branch was modified 原文"), { status: 409 });
      },
    });
    expect(await writer.mergePull(ctxOf(f.octokit), { pull: 5, headSha: HEAD })).toEqual({
      ok: false,
      status: 409,
      error: "Head branch was modified 原文",
    });
  });
  describe("審查與 CI", () => {
    const REFUSED = (error: string) => ({ ok: false, error });
    it("任務還沒審查（fac-in-pr）：拒絕，GitHub 合併呼叫 0 次", async () => {
      const f = fake({ [MERGE]: () => ({}) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), [taskOf(["fac-in-pr"])]), { pull: 5, headSha: HEAD });
      expect(r).toEqual(REFUSED("這個 PR 的任務還沒有審查（狀態標籤要是 fac-review-clean 或 fac-review-flagged）"));
      expect(f.calls.length).toBe(0);
    });
    it("找不到對應的任務：拒絕", async () => {
      const f = fake({ [MERGE]: () => ({}) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), []), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(false);
      expect(f.calls.length).toBe(0);
    });
    it("CI 紅：拒絕，GitHub 合併呼叫 0 次", async () => {
      const f = fake({ [MERGE]: () => ({}) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull({ ci: "failure" })), { pull: 5, headSha: HEAD });
      expect(r).toEqual(REFUSED("這個 PR 的 CI 是紅的"));
      expect(f.calls.length).toBe(0);
    });
    it("沒有 CI：允許，回應標出「沒有 CI」", async () => {
      const f = fake({ [MERGE]: () => ({ merged: true }) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull({ ci: "none" })), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: true, note: "沒有 CI" });
      expect(f.calls.length).toBe(1);
    });
    it("fac-review-flagged 也允許", async () => {
      const f = fake({ [MERGE]: () => ({ merged: true }) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), [taskOf(["fac-review-flagged"])]), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(true);
    });
    it("fac-evidence（審查之後的狀態）也允許", async () => {
      const f = fake({ [MERGE]: () => ({ merged: true }) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), [taskOf(["fac-evidence"])]), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(true);
    });
    it("CI 在跑（pending）：不算紅，允許", async () => {
      const f = fake({ [MERGE]: () => ({ merged: true }) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull({ ci: "pending" })), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(true);
    });
  });
  it("認不出設定帳號時沒有證據算數", async () => {
    const f = fake({ [MERGE]: () => ({}) });
    const ctx = createEventContext({ octokit: f.octokit, owner: "o", repo: "r", reader: reader(pull()), account: null });
    expect((await writer.mergePull(ctx, { pull: 5, headSha: HEAD })).ok).toBe(false);
    expect(f.calls.length).toBe(0);
  });

  describe("走合併佇列", () => {
    const GQL = "POST /graphql";
    const PULL = "GET /repos/{owner}/{repo}/pulls/{pull_number}";
    const ON: QueueState = { status: "ok", entries: [] };
    const isMutation = (p: Record<string, unknown>) => String(p.query).includes("enqueuePullRequest");
    const queueFake = (mutation: Handler) =>
      fake({
        [MERGE]: () => ({ merged: true }),
        [PULL]: () => ({ node_id: "PR_node" }),
        [GQL]: (p) => mutation(p),
      });
    const mutations = (f: ReturnType<typeof fake>) => f.calls.filter((c) => c.route === GQL && isMutation(c.params));

    it("佇列開著：送進佇列、PUT /merge 沒被呼叫、回位置", async () => {
      const f = queueFake(() => ({ data: { enqueuePullRequest: { mergeQueueEntry: { position: 3 } } } }));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: true, queued: true, position: 3 });
      expect(f.calls.some((c) => c.route === MERGE)).toBe(false);
      expect(mutations(f)).toHaveLength(1);
      expect((mutations(f)[0]!.params.variables as Record<string, unknown>).pullRequestId).toBe("PR_node");
    });
    it("送進去了但讀不到位置：成功、不帶位置", async () => {
      const f = queueFake(() => ({ data: { enqueuePullRequest: { mergeQueueEntry: null } } }));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: true, queued: true });
    });
    it("佇列開著、沒有 CI：不寫「沒有 CI」以外的東西，照樣送進佇列", async () => {
      const f = queueFake(() => ({ data: { enqueuePullRequest: { mergeQueueEntry: { position: 1 } } } }));
      const r = await writer.mergePull(ctxOf(f.octokit, pull({ ci: "none" }), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: true, queued: true, position: 1, note: "沒有 CI" });
    });
    it("佇列沒開：維持 PUT /merge、回傳與原本一樣，不打 GraphQL", async () => {
      const f = queueFake(() => ({}));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, OFF), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: true });
      expect(f.calls.map((c) => c.route)).toEqual([MERGE]);
    });
    it("佇列讀不到：兩邊都不呼叫、回錯", async () => {
      const f = queueFake(() => ({}));
      const q: QueueState = { status: "unreadable", reason: "boom 原文" };
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, q), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(false);
      expect((r as { error: string }).error).toContain("boom 原文");
      expect(f.calls).toHaveLength(0);
    });
    it("GitHub 拒絕（GraphQL errors）：原文逐字回，不算成功", async () => {
      const f = queueFake(() => ({ errors: [{ message: "Pull request is not mergeable 原文" }] }));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: false, error: "Pull request is not mergeable 原文" });
      expect(f.calls.some((c) => c.route === MERGE)).toBe(false);
    });
    it("GitHub 拒絕（丟例外）：原文與狀態碼照回", async () => {
      const f = queueFake(() => {
        throw Object.assign(new Error("queue 拒絕 原文"), { status: 422 });
      });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r).toEqual({ ok: false, status: 422, error: "queue 拒絕 原文" });
    });
    const IN_QUEUE = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };
    const WITH_ME: QueueState = { status: "ok", entries: [{ pull: 5, position: 1, state: "QUEUED" }] };
    it("PR 已經在佇列裡：回 in_queue，什麼都不呼叫", async () => {
      const f = queueFake(() => ({}));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, WITH_ME), { pull: 5, headSha: HEAD });
      expect(r).toEqual(IN_QUEUE);
      expect(f.calls).toHaveLength(0);
    });
    it("PR 已經在佇列裡而且畫面的 head sha 是舊的：回的是在佇列裡", async () => {
      const f = queueFake(() => ({}));
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, WITH_ME), { pull: 5, headSha: "deadbeef" });
      expect(r).toEqual(IN_QUEUE);
      expect(f.calls).toHaveLength(0);
    });
    it("佇列裡只有別的 PR：照送，佇列只讀一次", async () => {
      const f = queueFake(() => ({ data: { enqueuePullRequest: { mergeQueueEntry: { position: 2 } } } }));
      let reads = 0;
      const other: QueueState = { status: "ok", entries: [{ pull: 6, position: 1, state: "QUEUED" }] };
      const ctx = createEventContext({
        octokit: f.octokit,
        owner: "o",
        repo: "r",
        reader: { ...reader(pull()), getMergeQueue: async () => (reads++, other) },
        account: ACCOUNT,
      });
      expect(await writer.mergePull(ctx, { pull: 5, headSha: HEAD })).toEqual({ ok: true, queued: true, position: 2 });
      expect(reads).toBe(1);
    });
    it("找不到 PR 的 node id：回錯，不送", async () => {
      const f = fake({ [PULL]: () => ({}) });
      const r = await writer.mergePull(ctxOf(f.octokit, pull(), undefined, ON), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(false);
      expect(mutations(f)).toHaveLength(0);
    });
    it.each([
      ["證據不算數", pull({ comments: [] }), undefined],
      ["未審查", pull(), [taskOf(["fac-in-pr"])]],
      ["CI 紅", pull({ ci: "failure" }), undefined],
    ])("佇列開著，%s 仍擋：什麼都不呼叫", async (_n, p, tasks) => {
      const f = queueFake(() => ({}));
      const r = await writer.mergePull(ctxOf(f.octokit, p, tasks as IssueRef[] | undefined, ON), { pull: 5, headSha: HEAD });
      expect(r.ok).toBe(false);
      expect(f.calls).toHaveLength(0);
    });
  });
});
