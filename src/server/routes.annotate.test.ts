import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, type PlansResponse } from "../shared/annotate.ts";
import type { Screenshotter, ShootInput } from "./annotate/screenshot.ts";
import { createApp } from "./app.ts";
import { createEventContext, type EventRequester } from "./events/context.ts";
import { createSeedSource } from "./source/seed.ts";
import type { ReadSource, SpecFile } from "./source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4870;
const ANNOTATE_PORT = 4879;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;
const seedDir = join(ROOT, "seed");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("x")]);

async function shasOf(reader: ReadSource) {
  const files: SpecFile[] = await reader.listSpecFiles();
  const find = (p: string) => (files.find((f) => f.path === p) as SpecFile).sha;
  return { sj: find("specs/plan-demo/spec.json"), doc: find("specs/plan-demo/requirements.md") };
}

function make(opts: { credential?: boolean; withEvents?: boolean; withAnnotate?: boolean; listFails?: boolean } = {}) {
  const inner = createSeedSource(seedDir);
  let listed = 0;
  const reader = {
    ...inner,
    listSpecFiles: async (...a: Parameters<ReadSource["listSpecFiles"]>) => {
      listed += 1;
      if (opts.listFails) throw new Error("讀不到 boom");
      return inner.listSpecFiles(...a);
    },
  } as ReadSource;
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const comments: string[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      if (route.startsWith("GET /repos/{owner}/{repo}/branches/")) return { data: { commit: { sha: "h1" } } };
      if (route === "GET /repos/{owner}/{repo}/compare/{basehead}") return { data: { ahead_by: 1 } };
      if (route === "GET /repos/{owner}/{repo}/git/commits/{commit_sha}") return { data: { tree: { sha: "t0" } } };
      if (route === "POST /repos/{owner}/{repo}/git/blobs") return { data: { sha: "bl" } };
      if (route === "POST /repos/{owner}/{repo}/git/trees") return { data: { sha: "t1" } };
      if (route === "POST /repos/{owner}/{repo}/git/commits") return { data: { sha: "c1", html_url: "https://x.test/c1" } };
      if (route === "PATCH /repos/{owner}/{repo}/git/refs/{ref}") return { data: {} };
      if (route === "GET /repos/{owner}/{repo}/contents/{path}") {
        const f = (await inner.listSpecFiles()).find((x) => x.path === params.path);
        return { data: { sha: f?.sha } };
      }
      if (route === "PUT /repos/{owner}/{repo}/contents/{path}") return { data: { commit: { html_url: "https://x.test/c" } } };
      if (route.endsWith("/comments")) {
        comments.push(String(params.body));
        return { data: { html_url: "https://x.test/i" } };
      }
      throw new Error(`沒有假的 ${route}`);
    },
  };
  const shots: ShootInput[] = [];
  const screenshotter: Screenshotter = {
    async shoot(a) {
      shots.push(a);
      return { ok: true, png: PNG };
    },
  };
  const app = createApp({
    port: PORT,
    ...(opts.withAnnotate === false ? {} : { annotatePort: ANNOTATE_PORT, screenshotter }),
    repo: "a/b",
    source: "seed",
    hasCredential: () => opts.credential !== false,
    webRoot: "/nonexistent",
    reader,
    ...(opts.withEvents === false ? {} : { events: createEventContext({ octokit, owner: "o", repo: "r", reader, account: "x" }) }),
  });
  return { app, reader: inner, calls, comments, shots, listed: () => listed };
}

type App = ReturnType<typeof make>["app"];
const get = (app: App, path: string) => app.request(path, { headers: { Host: HOST } });
const post = (app: App, path: string, body: string, extra: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    body,
    headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json", ...extra },
  });

const ann = {
  n: 1,
  plan: "blank.html",
  kind: "element",
  selector: "body",
  text: "",
  rect: { x: 0, y: 0, w: 10, h: 10 },
  viewport: { w: 800, h: 600 },
  note: "改",
  images: [],
};

describe("GET /api/specs/:feature/plans", () => {
  it("回每個方案的 ok 與方案 port 的 origin，只讀一次 listSpecFiles", async () => {
    const m = make();
    const res = await get(m.app, "/api/specs/plan-demo/plans");
    expect(res.status).toBe(200);
    const j = (await res.json()) as PlansResponse;
    expect(j.plans).toEqual([
      { name: "blank.html", ok: true },
      { name: "long-text.html", ok: true },
    ]);
    expect(j.origin).toBe(`http://127.0.0.1:${ANNOTATE_PORT}`);
    expect(m.listed()).toBe(1);
  });

  it("沒有 .html 的功能：空清單", async () => {
    const m = make();
    const j = (await (await get(m.app, "/api/specs/beta/plans")).json()) as PlansResponse;
    expect(j.plans).toEqual([]);
  });

  it("功能名稱不合法回 400；讀取失敗回 502 並含原文；沒有方案 port 回 404", async () => {
    expect((await get(make().app, "/api/specs/.hidden/plans")).status).toBe(400);
    const failing = await get(make({ listFails: true }).app, "/api/specs/plan-demo/plans");
    expect(failing.status).toBe(502);
    expect(await failing.text()).toContain("boom");
    expect((await get(make({ withAnnotate: false }).app, "/api/specs/plan-demo/plans")).status).toBe(404);
  });
});

describe("POST /api/specs/:feature/annotate", () => {
  const path = "/api/specs/plan-demo/annotate";

  it("沒有憑證：失敗，零個請求", async () => {
    const m = make({ credential: false });
    const j = await (await post(m.app, path, "{}")).json();
    expect(j.ok).toBe(false);
    expect(JSON.stringify(j)).toContain("沒有憑證，按鈕不會送出");
    expect(m.calls).toHaveLength(0);
  });

  it("沒有事件送出層：501", async () => {
    expect((await post(make({ withEvents: false }).app, path, "{}")).status).toBe(501);
  });

  it("Content-Length 超過 60 MB：413，沒讀 body、沒請求", async () => {
    const m = make();
    const res = await post(m.app, path, "{}", { "Content-Length": String(MAX_BODY_BYTES + 1) });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toContain("60 MB");
    expect(m.calls).toHaveLength(0);
  });

  it("body 實際超過 60 MB：413", async () => {
    const m = make();
    const res = await post(m.app, path, JSON.stringify({ pad: "a".repeat(MAX_BODY_BYTES + 1) }));
    expect(res.status).toBe(413);
    expect(m.calls).toHaveLength(0);
  });

  it("不是 JSON：400", async () => {
    const m = make();
    expect((await post(m.app, path, "不是 json")).status).toBe(400);
    expect(m.calls).toHaveLength(0);
  });

  it("驗證不過：400，零個請求、零次截圖", async () => {
    const m = make();
    const { sj, doc } = await shasOf(m.reader);
    const res = await post(m.app, path, JSON.stringify({ picked: null, annotations: [{ ...ann, plan: "nope.html" }], sha: sj, doc_sha: doc }));
    expect(res.status).toBe(400);
    expect(m.calls).toHaveLength(0);
    expect(m.shots).toHaveLength(0);
  });

  it("成功：截圖、一個 commit 放圖、退回 requirements、留言；listSpecFiles 不超過兩次", async () => {
    const m = make();
    const { sj, doc } = await shasOf(m.reader);
    const before = m.listed();
    const res = await post(m.app, path, JSON.stringify({ picked: "long-text.html", annotations: [ann], sha: sj, doc_sha: doc }));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(m.shots.map((s) => s.url)).toEqual([`http://127.0.0.1:${ANNOTATE_PORT}/plan/plan-demo/blank.html`]);
    expect(m.calls.filter((c) => c.route === "POST /repos/{owner}/{repo}/git/commits")).toHaveLength(1);
    expect(m.comments).toHaveLength(1);
    expect(m.comments[0]).toContain("選：long-text.html");
    expect(m.listed() - before).toBeLessThanOrEqual(2);
  });

  it("sha 舊了：200 加 ok:false，不截圖", async () => {
    const m = make();
    const { doc } = await shasOf(m.reader);
    const j = await (await post(m.app, path, JSON.stringify({ picked: null, annotations: [ann], sha: "old", doc_sha: doc }))).json();
    expect(j.ok).toBe(false);
    expect(j.error).toBe("畫面上的狀態已經舊了，請重新整理");
    expect(m.shots).toHaveLength(0);
  });
});
