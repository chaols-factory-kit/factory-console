import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const SEED = join(ROOT, "seed");

function make(reader: ReadSource | undefined, annotatePort?: number) {
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    ...(reader ? { reader } : {}),
    ...(annotatePort !== undefined ? { annotatePort } : {}),
  });
  return (path: string) => app.request(path, { headers: { Host: HOST } });
}
const q = (p: string) => `/api/design-file?path=${encodeURIComponent(p)}`;

describe("GET /api/design-file", () => {
  const get = make(createSeedSource(SEED));
  it("圖片回正確的 Content-Type", async () => {
    const res = await get(q("docs/design/seed-demo/shot.svg"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
  it(".md 回純文字", async () => {
    const res = await get(q("docs/design/seed-demo/notes.md"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toContain("設計說明");
  });
  it("missing 回 404「尚未合併，看不到」", async () => {
    const res = await get(q("docs/design/seed-demo/not-merged-yet.md"));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("尚未合併，看不到");
  });
  it("例外回 502，內文不含本機路徑與原始錯誤", async () => {
    const boom = make({ readDesignFile: async () => { throw new Error(`ENOENT ${ROOT}/secret`); } } as unknown as ReadSource);
    const res = await boom(q("docs/design/a.md"));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toBe("讀取失敗");
    expect(text).not.toContain(ROOT);
    const seedFail = await get(q("docs/design/seed-fail/x.md"));
    expect(seedFail.status).toBe(502);
  });
  it("資料夾外或種類不對回 400", async () => {
    for (const p of ["docs/other/a.md", "docs/design/../a.md", "/docs/design/a.md", "docs/design/%2e%2e/a.md", ""]) {
      expect((await get(q(p))).status).toBe(400);
    }
    expect((await get(q("docs/design/seed-demo/home.html"))).status).toBe(400);
    expect((await get(q("docs/design/seed-demo/spec.pdf"))).status).toBe(400);
  });
  it("沒有 reader 回 404", async () => {
    expect((await make(undefined)(q("docs/design/a.md"))).status).toBe(404);
  });
  it("資料夾外的路徑不會呼叫 reader", async () => {
    let calls = 0;
    const g = make({ readDesignFile: async () => { calls++; return { kind: "missing" }; } } as unknown as ReadSource);
    await g(q("docs/other/a.md"));
    await g(q("docs/design/a.html"));
    expect(calls).toBe(0);
  });
});

describe("GET /api/design-origin", () => {
  it("有方案 port 時回 origin", async () => {
    const res = await make(createSeedSource(SEED), 4879)("/api/design-origin");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ origin: "http://127.0.0.1:4879" });
  });
  it("沒有時 404", async () => {
    expect((await make(createSeedSource(SEED))("/api/design-origin")).status).toBe(404);
  });
});

// GitHub 與 seed 兩種讀取來源。
const b64 = (s: string | Uint8Array) => Buffer.from(s).toString("base64");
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

describe("GitHub 來源的 readDesignFile", () => {
  it("有檔回 found", async () => {
    const r = gh(() => ({ type: "file", size: 3, content: b64("abc"), encoding: "base64" }));
    const res = await r.readDesignFile!("docs/design/a.md");
    expect(res.kind === "found" && Buffer.from(res.data).toString()).toBe("abc");
  });
  it("404 回 missing", async () => {
    expect(await gh(fail(404)).readDesignFile!("docs/design/a.md")).toEqual({ kind: "missing" });
  });
  it("資料夾回 missing", async () => {
    expect(await gh(() => [{ type: "file" }]).readDesignFile!("docs/design/a")).toEqual({ kind: "missing" });
  });
  it("403、500 丟例外", async () => {
    await expect(gh(fail(403)).readDesignFile!("docs/design/a.md")).rejects.toThrow();
    await expect(gh(fail(500)).readDesignFile!("docs/design/a.md")).rejects.toThrow();
  });
  it("網路錯誤丟例外", async () => {
    const octokit: OctokitLike = {
      async request(route) {
        if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
        throw new Error("ECONNRESET");
      },
    };
    await expect(createGithubSource({ octokit, owner: "o", repo: "r" }).readDesignFile!("docs/design/a.md")).rejects.toThrow("ECONNRESET");
  });
  it("超過 1 MB 丟例外", async () => {
    const big = gh(() => ({ type: "file", size: 1024 * 1024 + 1, content: "", encoding: "none" }));
    await expect(big.readDesignFile!("docs/design/a.png")).rejects.toThrow("檔案太大");
    const inline = gh(() => ({ type: "file", content: b64(new Uint8Array(1024 * 1024 + 1)), encoding: "base64" }));
    await expect(inline.readDesignFile!("docs/design/a.png")).rejects.toThrow("檔案太大");
  });
  it("不過 isDesignPath 的路徑丟例外，而且不發請求", async () => {
    let calls = 0;
    const r = gh(() => {
      calls++;
      return {};
    });
    await expect(r.readDesignFile!("docs/other/a.md")).rejects.toThrow();
    await expect(r.readDesignFile!("docs/design/../a.md")).rejects.toThrow();
    expect(calls).toBe(0);
  });
});

describe("seed 來源的 readDesignFile", () => {
  const seed = createSeedSource(SEED);
  it("有檔回 found，無檔回 missing，seed-fail/ 丟例外", async () => {
    expect((await seed.readDesignFile!("docs/design/seed-demo/home.html")).kind).toBe("found");
    expect(await seed.readDesignFile!("docs/design/seed-demo/not-merged-yet.html")).toEqual({ kind: "missing" });
    await expect(seed.readDesignFile!("docs/design/seed-fail/broken.html")).rejects.toThrow();
  });
  it("不過 isDesignPath 的路徑丟例外", async () => {
    await expect(seed.readDesignFile!("docs/design/../../package.json")).rejects.toThrow();
  });
});
