import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

const FILES: Record<string, { sha: string; content: string }> = {
  "specs/a/requirements.md": { sha: "sha-a1", content: "A1" },
  "specs/a/design.md": { sha: "sha-a2", content: "A2" },
  "specs/b/tasks.md": { sha: "sha-b1", content: "B1" },
};

function fake(opts: { truncated?: boolean } = {}) {
  const calls: string[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push(route);
      switch (route) {
        case "GET /repos/{owner}/{repo}":
          return { data: { default_branch: "main" } };
        case "POST /graphql":
          return {
            data: {
              data: {
                repository: {
                  defaultBranchRef: { target: { oid: "M1" } },
                  refs: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                },
              },
            },
          };
        case "GET /repos/{owner}/{repo}/git/trees/{tree_sha}":
          return {
            data: {
              truncated: opts.truncated ?? false,
              tree: [
                { path: "README.md", type: "blob", sha: "x" },
                { path: "specs", type: "tree", sha: "t" },
                ...Object.entries(FILES).map(([path, f]) => ({ path, type: "blob", sha: f.sha })),
              ],
            },
          };
        case "GET /repos/{owner}/{repo}/git/blobs/{file_sha}": {
          const f = Object.values(FILES).find((x) => x.sha === params.file_sha);
          return { data: { content: b64(f?.content ?? "") } };
        }
        case "GET /repos/{owner}/{repo}/contents/{path}": {
          const path = String(params.path);
          const f = FILES[path];
          if (f) return { data: { content: b64(f.content) } };
          // 目錄
          const dirs = new Map<string, { type: string; path: string; sha: string }>();
          for (const [p, v] of Object.entries(FILES)) {
            if (!p.startsWith(`${path}/`)) continue;
            const rest = p.slice(path.length + 1);
            const seg = rest.split("/")[0] as string;
            dirs.set(seg, rest.includes("/")
              ? { type: "dir", path: `${path}/${seg}`, sha: "d" }
              : { type: "file", path: p, sha: v.sha });
          }
          return { data: [...dirs.values()] };
        }
      }
      throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
    },
  };
  return { octokit, calls };
}

const known = (...shas: string[]) =>
  new Map(shas.map((s) => [s, Object.values(FILES).find((f) => f.sha === s)?.content ?? ""]));

const sortByPath = <T extends { path: string }>(xs: T[]) => [...xs].sort((a, b) => a.path.localeCompare(b.path));

describe("listSpecFilesLight（A 輪詢讀取 1.3）", () => {
  it("known 全有時只有三次呼叫（預設分支、tree、spec 分支查詢）", async () => {
    const { octokit, calls } = fake();
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const out = await src.listSpecFilesLight!(known("sha-a1", "sha-a2", "sha-b1"));
    expect(calls).toHaveLength(3);
    expect(out.map((f) => f.content).sort()).toEqual(["A1", "A2", "B1"]);
  });

  it("缺一個 sha 時多一次呼叫，而且只多那一個", async () => {
    const { octokit, calls } = fake();
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const out = await src.listSpecFilesLight!(known("sha-a1", "sha-b1"));
    expect(calls).toHaveLength(4);
    const blob = calls.filter((c) => c.includes("blobs") || c.includes("contents"));
    expect(blob).toHaveLength(1);
    expect(out.find((f) => f.path === "specs/a/design.md")?.content).toBe("A2");
  });

  it("只收 specs/ 底下的檔案", async () => {
    const { octokit } = fake();
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const out = await src.listSpecFilesLight!(known());
    expect(out.every((f) => f.path.startsWith("specs/"))).toBe(true);
    expect(out).toHaveLength(3);
  });

  it("truncated: true 時退回 listSpecFiles，內容相同", async () => {
    const { octokit, calls } = fake({ truncated: true });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const light = await src.listSpecFilesLight!(known("sha-a1", "sha-a2", "sha-b1"));
    expect(calls.some((c) => c.includes("contents"))).toBe(true);
    const full = await createGithubSource({ octokit: fake().octokit, owner: "o", repo: "r" }).listSpecFiles();
    expect(sortByPath(light)).toEqual(sortByPath(full));
  });

  it("path 與 sha 與 listSpecFiles 一致", async () => {
    const src = createGithubSource({ octokit: fake().octokit, owner: "o", repo: "r" });
    const light = await src.listSpecFilesLight!(known());
    const full = await src.listSpecFiles();
    expect(sortByPath(light)).toEqual(sortByPath(full));
  });

  it("seed 來源：同名函式，讀檔，與 listSpecFiles 一致，不管 known", async () => {
    const src = createSeedSource(join(ROOT, "seed"));
    const full = await src.listSpecFiles();
    expect(full.length).toBeGreaterThan(0);
    expect(await src.listSpecFilesLight!(new Map())).toEqual(full);
    expect(await src.listSpecFilesLight!(new Map(full.map((f) => [f.sha, "不是內容"])))).toEqual(full);
  });
});
