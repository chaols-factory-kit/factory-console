import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDesignPaths } from "../../shared/design-paths.ts";
import { readSeedIssues } from "../source/seed-data.ts";
import { createApp } from "../app.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const SEED = join(ROOT, "seed");

function make(reader: ReadSource | undefined) {
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    ...(reader ? { reader } : {}),
  });
  return (path: string) => app.request(path, { headers: { Host: HOST } });
}
const q = (p: string) => `/api/design-dir?path=${encodeURIComponent(p)}`;

function gh(handler: (path: string) => unknown): ReadSource {
  const octokit: OctokitLike = {
    async request(route, params = {}) {
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      return { data: handler(String(params.path)) };
    },
  };
  return createGithubSource({ octokit, owner: "o", repo: "r" });
}
const fail = (status: number) => () => {
  throw Object.assign(new Error("x"), { status });
};

describe("GET /api/design-dir", () => {
  const get = make(createSeedSource(SEED));
  it("found：資料夾在前，全部列出", async () => {
    const res = await get(q("docs/design/seed-demo/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const { entries } = (await res.json()) as { entries: { name: string; type: string }[] };
    expect(entries[0]).toEqual({ name: "inner", type: "dir" });
    expect(entries.map((e) => e.name)).toEqual(["inner", "archive.zip", "home.html", "notes.md", "shot.svg"]);
  });
  it("很多檔不截斷", async () => {
    const { entries } = (await (await get(q("docs/design/many-files/"))).json()) as { entries: unknown[] };
    expect(entries.length).toBe(10);
  });
  it("missing 回 404「尚未合併，看不到」", async () => {
    const res = await get(q("docs/design/not-merged-folder/"));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("尚未合併，看不到");
  });
  it("例外回 502「讀取失敗」，不含本機路徑", async () => {
    const boom = make({ listDesignDir: async () => { throw new Error(`ENOENT ${ROOT}/secret`); } } as unknown as ReadSource);
    const res = await boom(q("docs/design/a/"));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toBe("讀取失敗");
    expect(text).not.toContain(ROOT);
    expect((await get(q("docs/design/seed-fail/folder/"))).status).toBe(502);
  });
  it("資料夾外與非資料夾回 400", async () => {
    for (const p of ["docs/other/a/", "docs/design/../a/", "docs/design/", "docs/design/a.md", ""]) {
      expect((await get(q(p))).status).toBe(400);
    }
  });
  it("沒有 reader 或來源沒有 listDesignDir 回 404", async () => {
    expect((await make(undefined)(q("docs/design/a/"))).status).toBe(404);
    expect((await make({} as ReadSource)(q("docs/design/a/"))).status).toBe(404);
  });
  it("含 / 的項目被濾掉", async () => {
    const g = make({
      listDesignDir: async () => ({
        kind: "found",
        entries: [{ name: "ok.md", type: "file" }, { name: "a/b.md", type: "file" }, { name: "..", type: "dir" }, { name: "x%2e", type: "file" }],
      }),
    } as unknown as ReadSource);
    const { entries } = (await (await g(q("docs/design/a/"))).json()) as { entries: { name: string }[] };
    expect(entries.map((e) => e.name)).toEqual(["ok.md"]);
  });
  it("資料夾外的路徑不會呼叫 reader", async () => {
    let calls = 0;
    const g = make({ listDesignDir: async () => { calls++; return { kind: "missing" }; } } as unknown as ReadSource);
    await g(q("docs/other/a/"));
    await g(q("docs/design/a.md"));
    expect(calls).toBe(0);
  });
});

describe("GitHub 來源的 listDesignDir", () => {
  it("資料夾在前，同類照檔名排，略過 symlink 與 submodule", async () => {
    const r = gh(() => [
      { name: "b.md", type: "file" },
      { name: "z", type: "dir" },
      { name: "a.md", type: "file" },
      { name: "link", type: "symlink" },
      { name: "sub", type: "submodule" },
      { name: "m", type: "dir" },
    ]);
    expect(await r.listDesignDir!("docs/design/x/")).toEqual({
      kind: "found",
      entries: [
        { name: "m", type: "dir" },
        { name: "z", type: "dir" },
        { name: "a.md", type: "file" },
        { name: "b.md", type: "file" },
      ],
    });
  });
  it("不截斷", async () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ name: `f${i}.md`, type: "file" }));
    const res = await gh(() => many).listDesignDir!("docs/design/x/");
    expect(res.kind === "found" && res.entries.length).toBe(1000);
  });
  it("請求的路徑不帶結尾斜線", async () => {
    let seen = "";
    await gh((p) => { seen = p; return [{ name: "a.md", type: "file" }]; }).listDesignDir!("docs/design/x/");
    expect(seen).toBe("docs/design/x");
  });
  it("404 與回檔案與沒有項目是 missing", async () => {
    expect(await gh(fail(404)).listDesignDir!("docs/design/x/")).toEqual({ kind: "missing" });
    expect(await gh(() => ({ type: "file" })).listDesignDir!("docs/design/x/")).toEqual({ kind: "missing" });
    expect(await gh(() => []).listDesignDir!("docs/design/x/")).toEqual({ kind: "missing" });
  });
  it("403、500 丟例外", async () => {
    await expect(gh(fail(403)).listDesignDir!("docs/design/x/")).rejects.toThrow();
    await expect(gh(fail(500)).listDesignDir!("docs/design/x/")).rejects.toThrow();
  });
  it("網路錯誤丟例外", async () => {
    const octokit: OctokitLike = {
      async request(route) {
        if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
        throw new Error("ECONNRESET");
      },
    };
    await expect(createGithubSource({ octokit, owner: "o", repo: "r" }).listDesignDir!("docs/design/x/")).rejects.toThrow("ECONNRESET");
  });
  it("路徑不合丟例外，而且不發請求", async () => {
    let calls = 0;
    const r = gh(() => { calls++; return []; });
    await expect(r.listDesignDir!("docs/other/x/")).rejects.toThrow();
    await expect(r.listDesignDir!("docs/design/x")).rejects.toThrow();
    await expect(r.listDesignDir!("docs/design/")).rejects.toThrow();
    expect(calls).toBe(0);
  });
});

describe("seed 來源的 listDesignDir", () => {
  const seed = createSeedSource(SEED);
  it("資料夾含檔案、內層資料夾與不能預覽的檔", async () => {
    const r = await seed.listDesignDir!("docs/design/seed-demo/");
    expect(r.kind).toBe("found");
    const names = r.kind === "found" ? r.entries.map((e) => `${e.type}:${e.name}`) : [];
    expect(names).toContain("dir:inner");
    expect(names).toContain("file:archive.zip");
    expect(names).toContain("file:home.html");
  });
  it("內層資料夾讀得到", async () => {
    expect(await seed.listDesignDir!("docs/design/seed-demo/inner/")).toEqual({ kind: "found", entries: [{ name: "detail.md", type: "file" }] });
  });
  it("不存在是 missing，seed-fail/ 丟例外，路徑不合丟例外", async () => {
    expect(await seed.listDesignDir!("docs/design/not-merged-folder/")).toEqual({ kind: "missing" });
    await expect(seed.listDesignDir!("docs/design/seed-fail/folder/")).rejects.toThrow();
    await expect(seed.listDesignDir!("docs/design/../")).rejects.toThrow();
  });
});

describe("#9113 的設計稿那一節", () => {
  const issue = readSeedIssues(SEED).find((i) => i.number === 9113);
  const paths = parseDesignPaths(issue?.body ?? "");
  it("有資料夾列", () => {
    expect(paths).toContain("docs/design/seed-demo/");
    expect(paths).toContain("docs/design/many-files/");
    expect(paths).toContain("docs/design/not-merged-folder/");
    expect(paths).toContain("docs/design/seed-fail/folder/");
  });
  it("舊寫法路徑後帶說明，只認路徑", () => {
    expect(paths).toContain("docs/design/seed-demo/inner/");
    expect(paths).not.toContain("README.md");
  });
});

// design-preview-open 子任務 1（design 6.1）：#9116、#9117 與 open-demo/。
describe("設計稿預設打開的初始資料", () => {
  const seed = createSeedSource(SEED);
  const issues = readSeedIssues(SEED);
  const find = (n: number) => issues.find((i) => i.number === n);
  const readText = async (path: string): Promise<string> => {
    const r = await seed.readDesignFile!(path);
    return r.kind === "found" ? Buffer.from(r.data).toString("utf8") : "";
  };
  const headings = (md: string) => md.split("\n").filter((l) => /^#{1,6} /.test(l));

  it("#9116 已關，三個路徑照順序，內文至少三個標題", () => {
    const issue = find(9116);
    expect(issue?.state).toBe("closed");
    expect(parseDesignPaths(issue?.body ?? "")).toEqual([
      "docs/design/open-demo/",
      "docs/design/seed-demo/",
      "docs/design/open-demo/inner/long.md",
    ]);
    expect(headings(issue?.body ?? "").length).toBeGreaterThanOrEqual(3);
  });
  it("#9117 已關，第一個資料夾讀取失敗，內文寫一次 #9116", async () => {
    const issue = find(9117);
    expect(issue?.state).toBe("closed");
    const paths = parseDesignPaths(issue?.body ?? "");
    expect(paths[0]).toBe("docs/design/seed-fail/folder/");
    expect(issue?.body.match(/#9116\b/g)).toHaveLength(1);
    await expect(seed.listDesignDir!(paths[0]!)).rejects.toThrow();
  });
  it("open-demo/ 有 README.md、網頁、圖片與內層的長文件", async () => {
    expect(await seed.listDesignDir!("docs/design/open-demo/")).toEqual({
      kind: "found",
      entries: [
        { name: "inner", type: "dir" },
        { name: "README.md", type: "file" },
        { name: "mock.html", type: "file" },
        { name: "shot.svg", type: "file" },
      ],
    });
    expect(await seed.listDesignDir!("docs/design/open-demo/inner/")).toEqual({ kind: "found", entries: [{ name: "long.md", type: "file" }] });
  });
  it("README.md 有標題、行內程式碼、程式碼區塊、6 欄表格、引用", async () => {
    const md = await readText("docs/design/open-demo/README.md");
    expect(headings(md).length).toBeGreaterThanOrEqual(3);
    expect(md).toMatch(/^```[\s\S]+?^```$/m);
    expect(md.replace(/^```[\s\S]+?^```$/gm, "")).toMatch(/`[^`\n]+`/);
    expect(md).toMatch(/^\|( *:?-+:? *\|){6}$/m);
    expect(md).toMatch(/^> /m);
  });
  it("情境登記在 contract.json 的 preview.scenarios", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const found = contract.preview.scenarios.find((s) => s.name === "設計稿預設打開");
    expect(found?.from).toBe("specs/design-preview-open/");
    for (const url of ["#/task/9116/body", "#/m/task/9116", "#/task/9117/body", "#/task/9113/body"]) {
      expect(found?.how).toContain(url);
    }
  });
});
