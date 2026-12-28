import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { createCachedSource } from "../source/cached.ts";
import type { ReadSource, SpecFile } from "../source/types.ts";
import { approveGate, editSpecFile, listSpecs, readSpec, returnGate } from "./specs.ts";

const sha = (s: string) => createHash("sha1").update(s).digest("hex");

function specJson(over: Record<string, unknown> = {}, approvals?: Record<string, { generated: boolean; approved: boolean }>) {
  return JSON.stringify(
    {
      feature_name: "console",
      issue: 2,
      language: "zh-TW",
      created_at: "2026-12-02T14:43:42Z",
      updated_at: "2026-12-02T16:11:46Z",
      phase: "design-generated",
      approvals: approvals ?? {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
      ...over,
    },
    null,
    2,
  ) + "\n";
}

const NOW = new Date("2026-12-03T01:02:03.456Z");

// 假的世界：一個 repo 的預設分支上有這些檔案。GET contents 回現在的 sha，PUT 改掉它。
function world(
  files: Record<string, string>,
  opts: { putFails?: boolean; commentFails?: boolean; branch?: "absent" | "merged" | "unmerged" } = {},
) {
  const store = new Map(Object.entries(files));
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      if (route === "GET /repos/{owner}/{repo}/branches/main") return { data: { commit: { sha: "d1" } } };
      if (route.startsWith("GET /repos/{owner}/{repo}/branches/spec/")) {
        if (opts.branch === "absent") throw Object.assign(new Error("Not Found"), { status: 404 });
        return { data: { commit: { sha: "b1" } } };
      }
      if (route === "GET /repos/{owner}/{repo}/compare/{basehead}") {
        return { data: { ahead_by: opts.branch === "merged" ? 0 : 1 } };
      }
      if (route === "POST /repos/{owner}/{repo}/git/refs") return { data: {} };
      if (route === "GET /repos/{owner}/{repo}/contents/{path}") {
        const c = store.get(String(params.path));
        if (c === undefined) throw Object.assign(new Error("Not Found"), { status: 404 });
        return { data: { sha: sha(c) } };
      }
      if (route === "PUT /repos/{owner}/{repo}/contents/{path}") {
        if (opts.putFails) throw Object.assign(new Error("boom"), { status: 500 });
        store.set(String(params.path), Buffer.from(String(params.content), "base64").toString("utf8"));
        return { data: { commit: { html_url: "https://example.test/c/1" } } };
      }
      if (route === "POST /repos/{owner}/{repo}/issues/{issue_number}/comments") {
        if (opts.commentFails) throw Object.assign(new Error("comment boom"), { status: 502 });
        return { data: { html_url: "https://example.test/i/1#c" } };
      }
      throw new Error(`沒有假的 ${route}`);
    },
  };
  const reader = {
    listSpecFiles: async (): Promise<SpecFile[]> =>
      [...store.entries()].map(([path, content]) => ({ path, content, sha: sha(content) })),
  } as unknown as ReadSource;
  const ctx = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "a" });
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  // 全部送出去的請求裡，沒有任何一次寫入的 branch 是預設分支。
  const onlySpecBranch = () => {
    const puts = calls.filter((c) => c.route.startsWith("PUT "));
    for (const c of puts) expect(c.params.branch).toBe("spec/2");
    for (const c of calls) expect(c.params.branch).not.toBe("main");
  };
  return { ctx, calls, writes, store, onlySpecBranch };
}

const SJ = specJson();
const base = () => ({
  "specs/console/spec.json": SJ,
  "specs/console/requirements.md": "# req\n",
  "specs/console/design.md": "# design\n舊\n",
  "specs/console/tasks.md": "# tasks\n",
});

describe("讀", () => {
  it("列出 specs/ 底下每一個功能，附 issue、phase、三道狀態", async () => {
    const w = world({ ...base(), "specs/other/design.md": "x" });
    const list = await listSpecs(w.ctx.reader);
    expect(list.map((s) => s.name)).toEqual(["console", "other"]);
    expect(list[0]).toMatchObject({ name: "console", issue: 2, phase: "design-generated" });
    expect(list[0]?.approvals?.design).toEqual({ generated: true, approved: false });
    expect(list[1]).toMatchObject({ name: "other", issue: null, phase: null, approvals: null });
  });

  it("讀一個功能：spec.json 與三份文件的全文與 sha", async () => {
    const w = world(base());
    const f = await readSpec(w.ctx.reader, "console");
    expect(f?.issue).toBe(2);
    expect(f?.spec_json).toEqual({ content: SJ, sha: sha(SJ) });
    expect(f?.files["design.md"]).toEqual({ content: "# design\n舊\n", sha: sha("# design\n舊\n") });
    expect(Object.keys(f?.files ?? {}).sort()).toEqual(["design.md", "requirements.md", "tasks.md"]);
  });

  it("有畫面方案：ui/<名稱>.html 也在 files 裡，ui/ref/ 底下的不算", async () => {
    const w = world({
      ...base(),
      "specs/console/ui/draft.html": "<p>方案</p>",
      "specs/console/ui/ref/a.html": "<p>參考</p>",
      "specs/console/ui/note.txt": "x",
    });
    const f = await readSpec(w.ctx.reader, "console");
    expect(f?.files["ui/draft.html"]).toEqual({ content: "<p>方案</p>", sha: sha("<p>方案</p>") });
    expect(Object.keys(f?.files ?? {}).sort()).toEqual(["design.md", "requirements.md", "tasks.md", "ui/draft.html"]);
  });

  it("沒有這個功能、或沒有 spec.json，回 undefined", async () => {
    const w = world({ "specs/x/design.md": "d" });
    expect(await readSpec(w.ctx.reader, "nope")).toBeUndefined();
    expect(await readSpec(w.ctx.reader, "x")).toBeUndefined();
  });

  it("spec.json 沒有 issue 時 issue 是 null", async () => {
    const w = world({ ...base(), "specs/console/spec.json": specJson({ issue: undefined }) });
    expect((await readSpec(w.ctx.reader, "console"))?.issue).toBeNull();
  });
});

describe("改檔案", () => {
  const ok = { content: "# design\n新\n" };

  it("spec.json 改不了，寫入次數是 0", async () => {
    const w = world(base());
    const r = await editSpecFile(w.ctx, "console", "spec.json", { content: "{}", sha: sha(SJ) });
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
    expect(w.calls).toHaveLength(0);
  });

  it("不在清單上的檔名（含路徑跑出去）一律不送", async () => {
    const w = world(base());
    for (const f of ["../x.md", "a/design.md", "notes.md", "design.md ", ""]) {
      expect((await editSpecFile(w.ctx, "console", f, { content: "x", sha: "s" })).ok, f).toBe(false);
    }
    expect(w.calls).toHaveLength(0);
  });

  it("功能名稱不合法不送", async () => {
    const w = world(base());
    for (const n of ["../console", "a/b", "", ".hidden"]) {
      expect((await editSpecFile(w.ctx, n, "design.md", { content: "x", sha: "s" })).ok, n).toBe(false);
    }
    expect(w.calls).toHaveLength(0);
  });

  it("sha 舊了：寫入次數是 0，回應含最新內容", async () => {
    const w = world(base());
    const r = await editSpecFile(w.ctx, "console", "design.md", { ...ok, sha: sha("更舊的版本") });
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
    expect((r as { latest?: unknown }).latest).toEqual({ content: "# design\n舊\n", sha: sha("# design\n舊\n") });
  });

  it("sha 對得上：只 commit 一個檔案，commit 訊息是「#2 控制台改 specs/console/design.md」", async () => {
    const w = world(base());
    const r = await editSpecFile(w.ctx, "console", "design.md", { ...ok, sha: sha("# design\n舊\n") });
    expect(r).toEqual({ ok: true, url: "https://example.test/c/1" });
    expect(w.writes()).toHaveLength(1);
    const put = w.writes()[0] as { params: Record<string, unknown> };
    expect(put.params.path).toBe("specs/console/design.md");
    expect(put.params.message).toBe("#2 控制台改 specs/console/design.md");
    expect(put.params.sha).toBe(sha("# design\n舊\n"));
    expect(w.store.get("specs/console/design.md")).toBe("# design\n新\n");
  });

  it("寫到 spec/<issue>，沒有任何寫入落在預設分支", async () => {
    const w = world(base());
    await editSpecFile(w.ctx, "console", "design.md", { ...ok, sha: sha("# design\n舊\n") });
    expect(w.writes()).toHaveLength(1);
    w.onlySpecBranch();
  });

  it("沒有來源任務：不送，零個請求", async () => {
    const w = world({ ...base(), "specs/console/spec.json": specJson({ issue: undefined }) });
    const r = await editSpecFile(w.ctx, "console", "tasks.md", { content: "x", sha: sha("# tasks\n") });
    expect(r.ok).toBe(false);
    expect(w.calls).toHaveLength(0);
  });

  it("分支已合併：不送", async () => {
    const w = world(base(), { branch: "merged" });
    const r = await editSpecFile(w.ctx, "console", "design.md", { ...ok, sha: sha("# design\n舊\n") });
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("那個檔案不存在回失敗、不寫", async () => {
    const w = world({ "specs/console/spec.json": SJ });
    const r = await editSpecFile(w.ctx, "console", "design.md", { content: "x", sha: "s" });
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("GitHub 的 commit 失敗，原文原樣回", async () => {
    const w = world(base(), { putFails: true });
    const r = await editSpecFile(w.ctx, "console", "design.md", { ...ok, sha: sha("# design\n舊\n") });
    expect(r).toMatchObject({ ok: false, status: 500, error: "boom" });
  });
});

describe("核准", () => {
  const args = (over: Record<string, unknown> = {}) => ({
    gate: "design",
    sha: sha(SJ),
    doc_sha: sha("# design\n舊\n"),
    now: NOW,
    ...over,
  });

  it("兩個 sha 都對：成功，一個 commit", async () => {
    const w = world(base());
    expect((await approveGate(w.ctx, "console", args())).ok).toBe(true);
    expect(w.writes()).toHaveLength(1);
  });

  it("只有 spec.json 的 sha 對、文件被改過：拒絕，commit 次數是 0，寫明文件已經改過", async () => {
    const w = world({ ...base(), "specs/console/design.md": "# design\n被改過\n" });
    const r = await approveGate(w.ctx, "console", args());
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("文件已經改過，請重新看");
    expect(w.writes()).toHaveLength(0);
  });

  it("只有文件的 sha 對、spec.json 被改過：拒絕，commit 次數是 0", async () => {
    const w = world(base());
    const r = await approveGate(w.ctx, "console", args({ sha: "old-spec-json" }));
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("沒帶文件的 sha：拒絕，commit 次數是 0", async () => {
    const w = world(base());
    expect((await approveGate(w.ctx, "console", args({ doc_sha: "" }))).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("一個 commit，只改那一道的 approved 與 updated_at", async () => {
    const w = world(base());
    const r = await approveGate(w.ctx, "console", args());
    expect(r.ok).toBe(true);
    expect(w.writes()).toHaveLength(1);
    const put = w.writes()[0] as { params: Record<string, unknown> };
    expect(put.params.path).toBe("specs/console/spec.json");
    expect(put.params.message).toBe("#2 控制台核准 console 的 design");
    const after = JSON.parse(w.store.get("specs/console/spec.json") as string);
    const before = JSON.parse(SJ);
    expect(after.approvals.design).toEqual({ generated: true, approved: true });
    expect(after.updated_at).toBe("2026-12-03T01:02:03Z");
    expect({ ...after, updated_at: 0, approvals: { ...after.approvals, design: 0 } }).toEqual({
      ...before,
      updated_at: 0,
      approvals: { ...before.approvals, design: 0 },
    });
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(w.store.get("specs/console/spec.json")?.endsWith("}\n")).toBe(true);
  });

  it("沒有留言", async () => {
    const w = world(base());
    await approveGate(w.ctx, "console", args());
    expect(w.calls.some((c) => c.route.includes("comments"))).toBe(false);
  });

  it("前一道沒核准，寫入次數是 0", async () => {
    const s = specJson({}, {
      requirements: { generated: true, approved: false },
      design: { generated: true, approved: false },
      tasks: { generated: false, approved: false },
    });
    const w = world({ ...base(), "specs/console/spec.json": s });
    const r = await approveGate(w.ctx, "console", args({ sha: sha(s) }));
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("那一道 generated 是 false 或已經 approved，寫入次數是 0", async () => {
    const w = world(base());
    expect((await approveGate(w.ctx, "console", args({ gate: "tasks", doc_sha: sha("# tasks\n") }))).ok).toBe(false);
    expect((await approveGate(w.ctx, "console", args({ gate: "requirements", doc_sha: sha("# req\n") }))).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("requirements 沒有前一道，可以核准", async () => {
    const s = specJson({ phase: "requirements-generated" }, {
      requirements: { generated: true, approved: false },
      design: { generated: false, approved: false },
      tasks: { generated: false, approved: false },
    });
    const w = world({ ...base(), "specs/console/spec.json": s });
    expect((await approveGate(w.ctx, "console", args({ gate: "requirements", sha: sha(s), doc_sha: sha("# req\n") }))).ok).toBe(true);
  });

  it("sha 對不上，寫入次數是 0，回最新的 spec.json", async () => {
    const w = world(base());
    const r = await approveGate(w.ctx, "console", args({ sha: "old" }));
    expect(r.ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
    expect((r as { latest?: { sha: string } }).latest?.sha).toBe(sha(SJ));
  });

  it("不認得的道不送", async () => {
    const w = world(base());
    expect((await approveGate(w.ctx, "console", args({ gate: "spec" }))).ok).toBe(false);
    expect(w.calls).toHaveLength(0);
  });

  it("沒有來源任務：不送，零個請求", async () => {
    const s = specJson({ issue: undefined });
    const w = world({ ...base(), "specs/console/spec.json": s });
    expect((await approveGate(w.ctx, "console", args({ sha: sha(s) }))).ok).toBe(false);
    expect(w.calls).toHaveLength(0);
  });

  it("寫到 spec/<issue>，沒有任何寫入落在預設分支", async () => {
    const w = world(base());
    await approveGate(w.ctx, "console", args());
    w.onlySpecBranch();
  });

  it("分支不存在：先開分支再 commit，commit 訊息仍是「控制台核准 …」", async () => {
    const w = world(base(), { branch: "absent" });
    expect((await approveGate(w.ctx, "console", args())).ok).toBe(true);
    expect(w.writes().map((c) => c.route.split(" ")[0] + (c.route.includes("git/refs") ? ":ref" : ""))).toEqual(["POST:ref", "PUT"]);
    w.onlySpecBranch();
  });

  it("分支已合併：不送", async () => {
    const w = world(base(), { branch: "merged" });
    expect((await approveGate(w.ctx, "console", args())).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("送出失敗：回傳不是成功", async () => {
    const w = world(base(), { putFails: true });
    expect((await approveGate(w.ctx, "console", args())).ok).toBe(false);
  });
});

describe("退回", () => {
  const args = (over: Record<string, unknown> = {}) => ({
    gate: "design",
    reason: "第 5 節沒寫到檔案",
    sha: sha(SJ),
    doc_sha: sha("# design\n舊\n"),
    now: NOW,
    ...over,
  });

  it("只有 spec.json 的 sha 對、文件被改過：拒絕，commit 與留言次數都是 0", async () => {
    const w = world({ ...base(), "specs/console/design.md": "# design\n被改過\n" });
    const r = await returnGate(w.ctx, "console", args());
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("文件已經改過，請重新看");
    expect(w.writes()).toHaveLength(0);
  });

  it("只有文件的 sha 對、spec.json 被改過：拒絕，寫入次數是 0", async () => {
    const w = world(base());
    expect((await returnGate(w.ctx, "console", args({ sha: "old-spec-json" }))).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("退回 design：phase 是 requirements-generated，只動 generated、phase、updated_at", async () => {
    const w = world(base());
    const r = await returnGate(w.ctx, "console", args());
    expect(r.ok).toBe(true);
    const puts = w.writes().filter((c) => c.route.startsWith("PUT"));
    expect(puts).toHaveLength(1);
    const after = JSON.parse(w.store.get("specs/console/spec.json") as string);
    const before = JSON.parse(SJ);
    expect(after.phase).toBe("requirements-generated");
    expect(after.approvals.design).toEqual({ generated: false, approved: false });
    expect(after.updated_at).toBe("2026-12-03T01:02:03Z");
    expect({ ...after, phase: 0, updated_at: 0, approvals: { ...after.approvals, design: 0 } }).toEqual({
      ...before,
      phase: 0,
      updated_at: 0,
      approvals: { ...before.approvals, design: 0 },
    });
    expect((puts[0] as { params: Record<string, unknown> }).params.message).toBe("#2 控制台退回 console 的 design");
  });

  it("退回 tasks 後 phase 是 design-generated", async () => {
    const s = specJson({ phase: "tasks-generated" }, {
      requirements: { generated: true, approved: true },
      design: { generated: true, approved: true },
      tasks: { generated: true, approved: false },
    });
    const w = world({ ...base(), "specs/console/spec.json": s });
    await returnGate(w.ctx, "console", args({ gate: "tasks", sha: sha(s), doc_sha: sha("# tasks\n") }));
    expect(JSON.parse(w.store.get("specs/console/spec.json") as string).phase).toBe("design-generated");
  });

  it("退回 requirements 後 phase 是 initialized", async () => {
    const s = specJson({ phase: "requirements-generated" }, {
      requirements: { generated: true, approved: false },
      design: { generated: false, approved: false },
      tasks: { generated: false, approved: false },
    });
    const w = world({ ...base(), "specs/console/spec.json": s });
    await returnGate(w.ctx, "console", args({ gate: "requirements", sha: sha(s), doc_sha: sha("# req\n") }));
    expect(JSON.parse(w.store.get("specs/console/spec.json") as string).phase).toBe("initialized");
  });

  it("commit 之後在來源任務下留言，開頭是「## 廠主：退回 design」", async () => {
    const w = world(base());
    await returnGate(w.ctx, "console", args());
    const order = w.writes().map((c) => c.route.split(" ")[0] + (c.route.includes("comments") ? ":comment" : ""));
    expect(order).toEqual(["PUT", "POST:comment"]);
    const c = w.writes()[1] as { params: Record<string, unknown> };
    expect(c.params.issue_number).toBe(2);
    expect(String(c.params.body).startsWith("## 廠主：退回 design\n")).toBe(true);
    expect(String(c.params.body)).toContain("第 5 節沒寫到檔案");
  });

  it("前一道沒核准時寫入次數是 0", async () => {
    const s = specJson({}, {
      requirements: { generated: true, approved: false },
      design: { generated: true, approved: false },
      tasks: { generated: false, approved: false },
    });
    const w = world({ ...base(), "specs/console/spec.json": s });
    expect((await returnGate(w.ctx, "console", args({ sha: sha(s) }))).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("退回原因空白時寫入次數是 0", async () => {
    const w = world(base());
    for (const reason of ["", "   ", "\n\t "]) {
      expect((await returnGate(w.ctx, "console", args({ reason }))).ok, JSON.stringify(reason)).toBe(false);
    }
    expect(w.writes()).toHaveLength(0);
  });

  it("沒有來源任務不能退回，零個請求", async () => {
    const s = specJson({ issue: undefined });
    const w = world({ ...base(), "specs/console/spec.json": s });
    const r = await returnGate(w.ctx, "console", args({ sha: sha(s) }));
    expect(r.ok).toBe(false);
    expect(w.calls).toHaveLength(0);
  });

  it("退回寫到 spec/<issue>，沒有任何寫入落在預設分支", async () => {
    const w = world(base());
    await returnGate(w.ctx, "console", args());
    w.onlySpecBranch();
  });

  it("分支已合併：不 commit、不留言", async () => {
    const w = world(base(), { branch: "merged" });
    expect((await returnGate(w.ctx, "console", args())).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("sha 對不上時寫入次數是 0", async () => {
    const w = world(base());
    expect((await returnGate(w.ctx, "console", args({ sha: "old" }))).ok).toBe(false);
    expect(w.writes()).toHaveLength(0);
  });

  it("commit 失敗時建留言的次數是 0，GitHub 的原文原樣回", async () => {
    const w = world(base(), { putFails: true });
    const r = await returnGate(w.ctx, "console", args());
    expect(r).toMatchObject({ ok: false, status: 500, error: "boom" });
    expect(w.calls.filter((c) => c.route.includes("comments"))).toHaveLength(0);
  });

  it("留言失敗回「spec.json 已經退回，原因沒留成」，並帶 GitHub 的原文", async () => {
    const w = world(base(), { commentFails: true });
    const r = await returnGate(w.ctx, "console", args());
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("`spec.json` 已經退回，原因沒留成");
    expect((r as { error: string }).error).toContain("comment boom");
    expect(JSON.parse(w.store.get("specs/console/spec.json") as string).approvals.design.generated).toBe(false);
  });
});

describe("寫完規格就丟掉快取", () => {
  // 核准、退回與之後的讀，走同一個快取來源。時鐘不動，快取不會自己過期。
  function cachedWorld(opts: Parameters<typeof world>[1] = {}) {
    const w = world(base(), opts);
    let reads = 0;
    const reader = createCachedSource(
      {
        listSpecFiles: async (): Promise<SpecFile[]> => {
          reads++;
          return [...w.store.entries()].map(([path, content]) => ({ path, content, sha: sha(content) }));
        },
      } as unknown as ReadSource,
      () => 0,
    );
    const designGate = async () => {
      const spec = await readSpec(reader, "console");
      return JSON.parse(spec!.spec_json.content).approvals.design;
    };
    return { ...w, ctx: { ...w.ctx, reader }, designGate, reads: () => reads };
  }
  const args = { gate: "design", reason: "重寫", sha: sha(SJ), doc_sha: sha("# design\n舊\n"), now: NOW };

  it("核准成功後讀到新的 spec.json", async () => {
    const w = cachedWorld();
    expect((await approveGate(w.ctx, "console", args)).ok).toBe(true);
    expect(await w.designGate()).toEqual({ generated: true, approved: true });
  });

  it("退回成功後讀到新的 spec.json", async () => {
    const w = cachedWorld();
    expect((await returnGate(w.ctx, "console", args)).ok).toBe(true);
    expect(await w.designGate()).toEqual({ generated: false, approved: false });
  });

  it("commit 成功而留言失敗：快取不丟", async () => {
    const w = cachedWorld({ commentFails: true });
    expect((await returnGate(w.ctx, "console", args)).ok).toBe(false);
    expect(await w.designGate()).toEqual({ generated: true, approved: false });
    expect(w.reads()).toBe(1);
  });

  it("commit 失敗：核准與退回都不丟快取", async () => {
    for (const gate of [approveGate, returnGate]) {
      const w = cachedWorld({ putFails: true });
      expect((await gate(w.ctx, "console", args)).ok).toBe(false);
      await w.designGate();
      expect(w.reads()).toBe(1);
    }
  });
});

describe("原始碼", () => {
  it("specs.ts 不匯入憑證，也不自己建 Octokit", () => {
    const src = readFileSync(new URL("./specs.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/credential/);
    expect(src).not.toMatch(/from "octokit"/);
  });
});
