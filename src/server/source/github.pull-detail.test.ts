import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createGithubSource, type OctokitLike } from "./github.ts";

type Handler = (params: Record<string, unknown>) => unknown;

function fake(handlers: Record<string, Handler>) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const h = handlers[route];
      if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      return { data: h(params) };
    },
  };
  return { octokit, calls };
}

const PULL = "GET /repos/{owner}/{repo}/pulls/{pull_number}";
const FILES = "GET /repos/{owner}/{repo}/pulls/{pull_number}/files";
const REVIEWS = "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews";

const COMMENTS = "GET /repos/{owner}/{repo}/issues/{issue_number}/comments";
const comment = (body: string | null, created_at: string, login = "worker-bot") => ({ body, created_at, user: { login } });

const file = (filename: string, additions = 1, deletions = 0) => ({ filename, additions, deletions, patch: "SECRET DIFF" });
const review = (state: string, body: string | null, submitted_at: string) => ({ state, body, submitted_at, user: { login: "x" } });

function source(h: Partial<Record<string, Handler>> = {}) {
  const f = fake({
    [PULL]: () => ({ body: "說明" }),
    [FILES]: () => [],
    [REVIEWS]: () => [],
    [COMMENTS]: () => [],
    ...(h as Record<string, Handler>),
  });
  return { src: createGithubSource({ octokit: f.octokit, owner: "o", repo: "r" }), ...f };
}

describe("getPullDetail", () => {
  it("說明 null 回空字串", async () => {
    const { src } = source({ [PULL]: () => ({ body: null }) });
    expect(await src.getPullDetail(5)).toEqual({ number: 5, status: "ok", body: "", files: [], change_request: null, round_notes: [] });
  });

  it("round_notes 只收第一行標題是「這一輪改了什麼」的留言，由舊到新，只回 body 與 at", async () => {
    const { src } = source({
      [COMMENTS]: () => [
        comment("## 這一輪改了什麼\n\n- 第二輪", "2026-12-05T10:00:00Z", "alice"),
        comment("隨便一則留言", "2026-12-04T10:00:00Z"),
        comment("## 風險說明\n\n這一輪改了什麼", "2026-12-04T11:00:00Z"),
        comment("# 這一輪改了什麼\n\n- 第一輪", "2026-12-03T10:00:00Z", "bob"),
        comment(null, "2026-12-02T10:00:00Z"),
      ],
    });
    const d = await src.getPullDetail(5);
    if (d.status !== "ok") throw new Error("應該是 ok");
    expect(d.round_notes).toEqual([
      { body: "# 這一輪改了什麼\n\n- 第一輪", at: "2026-12-03T10:00:00Z" },
      { body: "## 這一輪改了什麼\n\n- 第二輪", at: "2026-12-05T10:00:00Z" },
    ]);
    const text = JSON.stringify(d);
    for (const s of ["alice", "bob", "worker-bot", "隨便一則留言", "風險說明"]) expect(text).not.toContain(s);
  });

  it("留言開頭有站名註記那一行，第二行才是標題，也收", async () => {
    const { src } = source({ [COMMENTS]: () => [comment("<!-- fac-station: fac-implement -->\n## 這一輪改了什麼\n\n- 改了", "2026-12-03T10:00:00Z")] });
    const d = await src.getPullDetail(5);
    expect(d).toMatchObject({ status: "ok", round_notes: [{ at: "2026-12-03T10:00:00Z" }] });
  });

  it("檔案跨頁讀完，不帶 patch，anchor 是路徑的 SHA-256", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => file(`a/${i}.ts`));
    const { src, calls } = source({
      [FILES]: (p) => (p.page === 1 ? page1 : [file("b/last.ts", 7, 2)]),
    });
    const d = await src.getPullDetail(5);
    if (d.status !== "ok") throw new Error("應該是 ok");
    expect(d.files).toHaveLength(101);
    expect(d.files[100]).toEqual({
      path: "b/last.ts",
      additions: 7,
      deletions: 2,
      anchor: createHash("sha256").update("b/last.ts").digest("hex"),
    });
    expect(JSON.stringify(d)).not.toContain("SECRET DIFF");
    expect(calls.filter((c) => c.route === FILES)).toHaveLength(2);
  });

  it("多則 review 取最新一則要求修改（依送出時間，不依順序）", async () => {
    const { src } = source({
      [REVIEWS]: () => [
        review("CHANGES_REQUESTED", "新的", "2026-12-03T10:00:00Z"),
        review("CHANGES_REQUESTED", "舊的", "2026-12-01T10:00:00Z"),
        review("COMMENTED", "只是留言", "2026-12-04T10:00:00Z"),
        review("APPROVED", null, "2026-12-05T10:00:00Z"),
      ],
    });
    const d = await src.getPullDetail(5);
    expect(d).toMatchObject({ status: "ok", change_request: { body: "新的", at: "2026-12-03T10:00:00Z" } });
  });

  it("沒有要求修改回 null", async () => {
    const { src } = source({ [REVIEWS]: () => [review("COMMENTED", "x", "2026-12-01T10:00:00Z"), review("APPROVED", "", "2026-12-02T10:00:00Z")] });
    expect(await src.getPullDetail(5)).toMatchObject({ status: "ok", change_request: null });
  });

  it("要求修改而內文空（null）仍回一則", async () => {
    const { src } = source({ [REVIEWS]: () => [review("CHANGES_REQUESTED", null, "2026-12-01T10:00:00Z")] });
    expect(await src.getPullDetail(5)).toMatchObject({ status: "ok", change_request: { body: "", at: "2026-12-01T10:00:00Z" } });
  });

  const boom = (status?: number, headers?: Record<string, unknown>): Handler => () => {
    throw Object.assign(new Error("壞了"), { ...(status === undefined ? {} : { status }), ...(headers ? { response: { headers } } : {}) });
  };

  it.each([
    ["讀 PR", PULL],
    ["讀檔案", FILES],
    ["讀 review", REVIEWS],
    ["讀留言", COMMENTS],
  ])("四讀任一失敗（%s），整個 PR 回 unreadable，不回一半", async (_name, route) => {
    const { src } = source({ [route]: boom(404) });
    expect(await src.getPullDetail(5)).toEqual({ number: 5, status: "unreadable", kind: "not_found", reason: "壞了" });
  });

  it.each([
    [401, undefined, "auth"],
    [403, undefined, "auth"],
    [403, { "x-ratelimit-remaining": "0" }, "rate_limit"],
    [429, undefined, "rate_limit"],
    [404, undefined, "not_found"],
    [500, undefined, "other"],
    [undefined, undefined, "network"],
  ] as const)("kind 分類：狀態 %s %j → %s", async (status, headers, kind) => {
    const { src } = source({ [PULL]: boom(status, headers as Record<string, unknown> | undefined) });
    expect(await src.getPullDetail(5)).toMatchObject({ status: "unreadable", kind });
  });
});
