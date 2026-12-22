import { describe, expect, it } from "vitest";
import { createGithubSource, type OctokitLike } from "./github.ts";

type Handler = (params: Record<string, unknown>) => unknown;

const REPO = "GET /repos/{owner}/{repo}";
const COMMITS = "GET /repos/{owner}/{repo}/commits";
const COMMIT = "GET /repos/{owner}/{repo}/commits/{ref}";
const BLOB = "GET /repos/{owner}/{repo}/git/blobs/{file_sha}";
const PATH = "specs/f/design.md";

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

// 提交由新到舊（GitHub 的順序）。blobOf 是每個 commit 當下這個檔案的 blob sha。
function repoWith(blobOf: Record<string, string>, over: Record<string, Handler> = {}) {
  const shas = Object.keys(blobOf); // 由新到舊
  const f = fake({
    [REPO]: () => ({ default_branch: "main" }),
    [COMMITS]: () => shas.map((sha, i) => ({ sha, commit: { committer: { date: `2026-12-${String(20 - i).padStart(2, "0")}T00:00:00Z` } } })),
    [COMMIT]: (p) => ({ files: [{ filename: PATH, status: "modified", sha: blobOf[String(p.ref)] }] }),
    [BLOB]: (p) => ({ content: Buffer.from(`內容 ${String(p.file_sha)}`).toString("base64") }),
    ...over,
  });
  return { src: createGithubSource({ octokit: f.octokit, owner: "o", repo: "r" }), ...f };
}

describe("readSpecVersions", () => {
  it("由舊到新，每一版是那個 commit 當下的全文", async () => {
    const { src } = repoWith({ c3: "b3", c2: "b2", c1: "b1" });
    const v = (await src.readSpecVersions!(PATH)) ?? [];
    expect(v.map((x) => x.sha)).toEqual(["b1", "b2", "b3"]);
    expect(v.map((x) => x.content)).toEqual(["內容 b1", "內容 b2", "內容 b3"]);
    expect(v[0]?.at).toBe("2026-12-18T00:00:00Z");
  });

  it("只列動過這個路徑的 commit，最多 20 筆；沒給分支就用預設分支", async () => {
    const { src, calls } = repoWith({ c1: "b1" });
    await src.readSpecVersions!(PATH);
    const list = calls.find((c) => c.route === COMMITS);
    expect(list?.params).toMatchObject({ sha: "main", path: PATH, per_page: 20 });
  });

  it("給了 spec 分支就讀那條分支，不問預設分支", async () => {
    const { src, calls } = repoWith({ c1: "b1" });
    await src.readSpecVersions!(PATH, "spec/9");
    expect(calls.find((c) => c.route === COMMITS)?.params).toMatchObject({ sha: "spec/9" });
    expect(calls.some((c) => c.route === REPO)).toBe(false);
  });

  it("同一個 blob sha 只讀一次", async () => {
    const { src, calls } = repoWith({ c3: "same", c2: "other", c1: "same" });
    const v = await src.readSpecVersions!(PATH);
    expect(v).toHaveLength(3);
    const blobs = calls.filter((c) => c.route === BLOB).map((c) => c.params.file_sha);
    expect(blobs.sort()).toEqual(["other", "same"]);
  });

  it("那個 commit 刪掉了這個檔案就略過它", async () => {
    const { src } = repoWith(
      { c2: "b2", c1: "b1" },
      { [COMMIT]: (p) => ({ files: [{ filename: PATH, status: p.ref === "c2" ? "removed" : "added", sha: "b1" }] }) },
    );
    expect((await src.readSpecVersions!(PATH)).map((x) => x.sha)).toEqual(["b1"]);
  });

  it("只發 GET", async () => {
    const { src, calls } = repoWith({ c1: "b1" });
    await src.readSpecVersions!(PATH);
    expect(calls.every((c) => c.route.startsWith("GET "))).toBe(true);
  });

  it("任何一步讀不到就丟例外（由上一層變成空清單與原因）", async () => {
    const { src } = repoWith({ c1: "b1" }, { [BLOB]: () => { throw new Error("blob 壞了"); } });
    await expect(src.readSpecVersions!(PATH)).rejects.toThrow("blob 壞了");
  });
});
