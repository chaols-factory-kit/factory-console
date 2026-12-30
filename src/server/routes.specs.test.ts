import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { SpecFeature } from "../shared/model.ts";
import { createApp } from "./app.ts";
import { createEventContext, type EventRequester } from "./events/context.ts";
import { createSeedSource } from "./source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;
const seedDir = join(ROOT, "seed");
const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const read = (p: string) => readFileSync(join(seedDir, "specs", p), "utf8");

function make(opts: { credential?: boolean; withEvents?: boolean } = {}) {
  const reader = createSeedSource(seedDir);
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      if (route.startsWith("GET /repos/{owner}/{repo}/branches/")) return { data: { commit: { sha: "h1" } } };
      if (route === "GET /repos/{owner}/{repo}/compare/{basehead}") return { data: { ahead_by: 1 } };
      if (route === "GET /repos/{owner}/{repo}/contents/{path}") {
        const rel = String(params.path).replace(/^specs\//, "");
        return { data: { sha: sha(read(rel)) } };
      }
      if (route === "PUT /repos/{owner}/{repo}/contents/{path}") return { data: { commit: { html_url: "https://x.test/c" } } };
      if (route.endsWith("/comments")) return { data: { html_url: "https://x.test/i" } };
      throw new Error(`沒有假的 ${route}`);
    },
  };
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => opts.credential !== false,
    webRoot: "/nonexistent",
    reader,
    ...(opts.withEvents === false
      ? {}
      : { events: createEventContext({ octokit, owner: "o", repo: "r", reader, account: "x" }) }),
  });
  return { app, calls, writes: () => calls.filter((c) => !c.route.startsWith("GET ")) };
}

const get = (app: ReturnType<typeof make>["app"], path: string) => app.request(path, { headers: { Host: HOST } });
const post = (app: ReturnType<typeof make>["app"], path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
  });

describe("GET /api/specs", () => {
  it("列出每一個功能與三道狀態", async () => {
    const { app } = make();
    const res = await get(app, "/api/specs");
    expect(res.status).toBe(200);
    const { specs } = (await res.json()) as { specs: { name: string; phase: string }[] };
    // 後面那幾個 ulog-* 是更新日誌的預覽初始資料（全部 phase 是 done）。
    const ulog = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "b1", "b2", "b3", "b4", "c1", "d1", "g1", "g2", "g3", "g4", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"].map((s) => `ulog-${s}`);
    // stage-* 是 spec-stage-label 的預覽初始資料（規格框的需求、設計、拆任務）。
    // split-* 是 task-split-order 的預覽初始資料（拆單與分批圖）。
    // decide-* 與 demo-decide 是 task-decide-mode 的預覽初始資料。
    // decide-proxy 是 right-column-2 的預覽初始資料（#9980 規格中欄的「代你核准了」）。
    // done-demo 是 done-page 的預覽初始資料（#9400 在更新日誌的那一則）。
    expect(specs.map((s) => s.name)).toEqual(["alpha", "beta", "decide-closed", "decide-preapproved", "decide-proxy", "decide-queued", "decide-running", "decide-waiting", "demo-decide", "done-demo", "drawer-children","drawer-merging", "drawer-spawning", "gamma","image-demo", "in-pr-demo","parent-demo", "parent-failed", "plan-demo", "queued-step-demo", "refresh-demo", "split-open", "split-plain", "split-single", "split-unreadable", "split-wait", "stage-design", "stage-long", "stage-req", "stage-tasks", "stepper-auto", "stepper-demo", "stepper-returned", "title-demo", "toc-demo", ...ulog]);
  });

  it("沒有讀取來源回 404", async () => {
    const app = createApp({ port: PORT, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/x" });
    expect((await get(app, "/api/specs")).status).toBe(404);
  });
});

describe("GET /api/specs/:feature", () => {
  it("回全文與 sha", async () => {
    const { app } = make();
    const f = (await (await get(app, "/api/specs/beta")).json()) as SpecFeature;
    expect(f.issue).toBe(114);
    expect(f.spec_json.sha).toBe(sha(read("beta/spec.json")));
    expect(f.files["design.md"]?.content).toBe(read("beta/design.md"));
  });

  it("找不到回 404，名稱不合法回 400", async () => {
    const { app } = make();
    expect((await get(app, "/api/specs/nope")).status).toBe(404);
    expect((await get(app, "/api/specs/.hidden")).status).toBe(400);
  });
});

describe("POST /api/specs/:feature/files/:file", () => {
  const body = (over: Record<string, unknown> = {}) => ({ content: "新", sha: sha(read("beta/design.md")), ...over });

  it("spec.json 回失敗，假 Octokit 寫入次數是 0", async () => {
    const { app, writes } = make();
    const res = await post(app, "/api/specs/beta/files/spec.json", body({ sha: sha(read("beta/spec.json")) }));
    expect((await res.json()).ok).toBe(false);
    expect(writes()).toHaveLength(0);
  });

  it("sha 舊了：寫入次數是 0，回應含最新內容", async () => {
    const { app, writes } = make();
    const res = await post(app, "/api/specs/beta/files/design.md", body({ sha: "old" }));
    const j = await res.json();
    expect(j.ok).toBe(false);
    expect(j.latest.content).toBe(read("beta/design.md"));
    expect(writes()).toHaveLength(0);
  });

  it("成功：commit 訊息是「#114 控制台改 specs/beta/design.md」", async () => {
    const { app, writes } = make();
    const j = await (await post(app, "/api/specs/beta/files/design.md", body())).json();
    expect(j.ok).toBe(true);
    expect(writes()).toHaveLength(1);
    expect((writes()[0] as { params: Record<string, unknown> }).params.message).toBe("#114 控制台改 specs/beta/design.md");
  });

  it("請求內容壞掉不送：不是 JSON、content 不是字串、sha 不是字串", async () => {
    const { app, calls } = make();
    for (const b of ["{not json", [], { sha: "x" }, { content: 1, sha: "x" }, { content: "x", sha: 1 }, "null"]) {
      const res = await post(app, "/api/specs/beta/files/design.md", b);
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect((await res.json()).ok).toBe(false);
    }
    expect(calls).toHaveLength(0);
  });
});

describe("POST approve 與 return", () => {
  const sj = () => sha(read("beta/spec.json"));
  const dj = () => sha(read("beta/design.md"));

  it("核准沒帶 doc_sha：400，寫入次數是 0", async () => {
    const { app, calls } = make();
    expect((await post(app, "/api/specs/beta/approve", { gate: "design", sha: sj() })).status).toBe(400);
    expect((await post(app, "/api/specs/beta/return", { gate: "design", sha: sj(), reason: "r" })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("文件的 sha 對不上：寫入次數是 0", async () => {
    const { app, writes } = make();
    const j = await (await post(app, "/api/specs/beta/approve", { gate: "design", sha: sj(), doc_sha: "old" })).json();
    expect(j.ok).toBe(false);
    expect(j.error).toContain("文件已經改過，請重新看");
    expect(writes()).toHaveLength(0);
  });

  it("核准 beta 的 design：一個 commit 只動 spec.json", async () => {
    const { app, writes } = make();
    const j = await (await post(app, "/api/specs/beta/approve", { gate: "design", sha: sj(), doc_sha: dj() })).json();
    expect(j.ok).toBe(true);
    expect(writes()).toHaveLength(1);
    expect((writes()[0] as { params: Record<string, unknown> }).params.path).toBe("specs/beta/spec.json");
  });

  it("退回 beta 的 design：commit 再留言", async () => {
    const { app, writes } = make();
    const j = await (await post(app, "/api/specs/beta/return", { gate: "design", sha: sj(), doc_sha: dj(), reason: "不夠" })).json();
    expect(j.ok).toBe(true);
    expect(writes().map((w) => w.route.split(" ")[0])).toEqual(["PUT", "POST"]);
  });

  it("退回原因空白：寫入次數是 0", async () => {
    const { app, writes } = make();
    const j = await (await post(app, "/api/specs/beta/return", { gate: "design", sha: sj(), doc_sha: dj(), reason: "  " })).json();
    expect(j.ok).toBe(false);
    expect(writes()).toHaveLength(0);
  });

  it("前一道沒核准：寫入次數是 0", async () => {
    const { app, writes } = make();
    // beta 的 tasks 沒 generated
    const j = await (await post(app, "/api/specs/beta/approve", { gate: "tasks", sha: sj(), doc_sha: "x" })).json();
    expect(j.ok).toBe(false);
    expect(writes()).toHaveLength(0);
  });

  it("請求內容壞掉不送", async () => {
    const { app, calls } = make();
    for (const b of [{}, { gate: "design" }, { gate: 1, sha: "x", doc_sha: "y" }, { gate: "design", sha: "x", doc_sha: 1 }]) {
      for (const path of ["approve", "return"]) {
        const res = await post(app, `/api/specs/beta/${path}`, b);
        expect(res.status, `${path} ${JSON.stringify(b)}`).toBe(400);
      }
    }
    // 退回的原因不是字串
    expect((await post(app, "/api/specs/beta/return", { gate: "design", sha: "x", doc_sha: "y", reason: 5 })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("沒有憑證", () => {
  it("三個 POST 都回「沒有憑證，按鈕不會送出」，假 Octokit 呼叫次數是 0", async () => {
    const { app, calls } = make({ credential: false });
    for (const [p, b] of [
      ["/api/specs/beta/files/design.md", { content: "x", sha: "s" }],
      ["/api/specs/beta/approve", { gate: "design", sha: "s" }],
      ["/api/specs/beta/return", { gate: "design", sha: "s", reason: "r" }],
    ] as const) {
      const j = await (await post(app, p, b)).json();
      expect(j.ok).toBe(false);
      expect(j.error).toContain("沒有憑證，按鈕不會送出");
    }
    expect(calls).toHaveLength(0);
  });

  it("有憑證但沒有送出環境時，維持 501", async () => {
    const { app } = make({ withEvents: false });
    expect((await post(app, "/api/specs/beta/approve", { gate: "design", sha: "s" })).status).toBe(501);
  });
});
