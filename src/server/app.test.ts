import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;

function make(hasCredential = true) {
  let octokitCalls = 0;
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => hasCredential,
    webRoot: "/nonexistent",
    onOctokitCall: () => {
      octokitCalls++;
    },
  });
  return { app, calls: () => octokitCalls };
}

const get = (app: ReturnType<typeof make>["app"], path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers: { Host: HOST, ...headers } });

const post = (
  app: ReturnType<typeof make>["app"],
  path: string,
  headers: Record<string, string> = {},
  body = "{}",
) => app.request(path, { method: "POST", body, headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json", ...headers } });

describe("Host 檢查", () => {
  it("Host 是 evil.example 回 403", async () => {
    const { app } = make();
    const res = await app.request("/api/health", { headers: { Host: "evil.example" } });
    expect(res.status).toBe(403);
  });

  it("127.0.0.1:埠 與 localhost:埠 都放行", async () => {
    const { app } = make();
    expect((await get(app, "/api/health")).status).toBe(200);
    expect((await get(app, "/api/health", { Host: `localhost:${PORT}` })).status).toBe(200);
  });

  it("埠號不對回 403", async () => {
    const { app } = make();
    expect((await get(app, "/api/health", { Host: "127.0.0.1:9999" })).status).toBe(403);
  });

  it("靜態檔與 404 也要過 Host 檢查", async () => {
    const { app } = make();
    expect((await app.request("/", { headers: { Host: "evil.example" } })).status).toBe(403);
    expect((await app.request("/nope", { headers: { Host: "evil.example" } })).status).toBe(403);
  });
});

describe("POST 檢查", () => {
  it("POST 沒有 Origin 回 403", async () => {
    const { app } = make();
    const res = await app.request("/api/tasks", {
      method: "POST",
      body: "{}",
      headers: { Host: HOST, "Content-Type": "application/json" },
    });
    expect(res.status).toBe(403);
  });

  it("POST 的 Origin 是別的網站回 403", async () => {
    const { app } = make();
    expect((await post(app, "/api/tasks", { Origin: "http://evil.example" })).status).toBe(403);
  });

  it("POST 的 Origin 是 localhost:埠 放行到下一關", async () => {
    const { app } = make();
    expect((await post(app, "/api/tasks", { Origin: `http://localhost:${PORT}` })).status).not.toBe(403);
  });

  it("POST 的 Content-Type 是 text/plain 回 415", async () => {
    const { app } = make();
    expect((await post(app, "/api/tasks", { "Content-Type": "text/plain" })).status).toBe(415);
  });

  it("application/json; charset=utf-8 放行", async () => {
    const { app } = make();
    expect((await post(app, "/api/tasks", { "Content-Type": "application/json; charset=utf-8" })).status).not.toBe(415);
  });
});

describe("非 POST 的 Origin 檢查", () => {
  it("GET 的 Origin 是別的網站回 403", async () => {
    const { app } = make();
    expect((await get(app, "/api/health", { Origin: "http://evil.example" })).status).toBe(403);
  });

  it("GET 的 Origin 是 127.0.0.1:埠 與 localhost:埠 都放行", async () => {
    const { app } = make();
    expect((await get(app, "/api/health", { Origin: ORIGIN })).status).toBe(200);
    expect((await get(app, "/api/health", { Origin: `http://localhost:${PORT}` })).status).toBe(200);
  });

  it("GET 沒有 Origin 放行", async () => {
    const { app } = make();
    expect((await get(app, "/api/health")).status).toBe(200);
  });

  it("GET 的 Origin 是空字串回 403", async () => {
    const { app } = make();
    expect((await get(app, "/api/health", { Origin: "" })).status).toBe(403);
  });

  it("GET 的 Origin 是 null 回 403", async () => {
    const { app } = make();
    expect((await get(app, "/api/health", { Origin: "null" })).status).toBe(403);
  });

  it("OPTIONS 的 Origin 是別的網站回 403", async () => {
    const { app } = make();
    const res = await app.request("/api/tasks", { method: "OPTIONS", headers: { Host: HOST, Origin: "http://evil.example" } });
    expect(res.status).toBe(403);
  });

  it("GET Origin 被拒的 403 帶安全標頭、沒有 Access-Control-Allow-*", async () => {
    const { app } = make();
    const res = await get(app, "/api/health", { Origin: "http://evil.example" });
    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    for (const [k] of res.headers) expect(k.toLowerCase().startsWith("access-control-allow-")).toBe(false);
  });
});

describe("回應標頭", () => {
  it("任何回應都沒有 Access-Control-Allow-*", async () => {
    const { app } = make();
    const responses = [
      await get(app, "/api/health", { Origin: ORIGIN }),
      await get(app, "/nope"),
      await post(app, "/api/tasks"),
      await app.request("/api/tasks", { method: "OPTIONS", headers: { Host: HOST, Origin: "http://evil.example", "Access-Control-Request-Method": "POST" } }),
      await app.request("/api/health", { headers: { Host: "evil.example" } }),
    ];
    for (const res of responses) {
      for (const [k] of res.headers) expect(k.toLowerCase().startsWith("access-control-allow-")).toBe(false);
    }
  });

  it("每一個回應都帶 CSP、nosniff、no-referrer（含 403、404）", async () => {
    const { app } = make();
    const responses = [
      await get(app, "/api/health"),
      await get(app, "/nope"),
      await app.request("/api/health", { headers: { Host: "evil.example" } }),
      await post(app, "/api/tasks", { "Content-Type": "text/plain" }),
    ];
    for (const res of responses) {
      expect(res.headers.get("Content-Security-Policy")).toBe(
        "default-src 'self'; img-src 'self' blob:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'",
      );
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    }
  });
});

describe("路由", () => {
  it("GET /api/health 回 ok", async () => {
    const { app } = make();
    const res = await get(app, "/api/health");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  it("GET /api/console 回 Console，含 has_credential，且不含憑證", async () => {
    const { app } = make(true);
    const res = await get(app, "/api/console");
    expect(await res.json()).toEqual({
      repo: "a/b",
      has_credential: true,
      source: "github",
      now: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      started_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    const { app: app2 } = make(false);
    expect((await (await get(app2, "/api/console")).json()).has_credential).toBe(false);
  });

  it("GET /api/console 的 started_at：連打兩次相同；給了 startedAt 就用它", async () => {
    const { app } = make();
    const a = (await (await get(app, "/api/console")).json()).started_at as string;
    const b = (await (await get(app, "/api/console")).json()).started_at as string;
    expect(a).toBe(b);
    expect(new Date(a).toISOString()).toBe(a);
    const fixed = createApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => "2026-02-01T00:00:00.000Z",
      startedAt: "2026-01-01T00:00:00.000Z",
    });
    expect((await (await get(fixed, "/api/console")).json()).started_at).toBe("2026-01-01T00:00:00.000Z");
  });

  it("表外的路徑回 404", async () => {
    const { app } = make();
    expect((await get(app, "/api/unknown")).status).toBe(404);
  });
});

describe("展示版靜態檔（只在 seed 模式）", () => {
  function withShowcase(source: "seed" | "github") {
    const dir = mkdtempSync(join(tmpdir(), "showcase-"));
    mkdirSync(join(dir, "api"));
    writeFileSync(join(dir, "index.html"), "<html>showcase</html>");
    writeFileSync(join(dir, "manifest.json"), "{}");
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source,
      hasCredential: () => false,
      webRoot: "/nonexistent",
      showcaseRoot: dir,
    });
    return app;
  }

  it("seed 模式：/showcase/ 與 /showcase/manifest.json 從 showcaseRoot 送出", async () => {
    const app = withShowcase("seed");
    const index = await get(app, "/showcase/");
    expect(index.status).toBe(200);
    expect(await index.text()).toContain("showcase");
    const m = await get(app, "/showcase/manifest.json");
    expect(m.status).toBe(200);
    expect(m.headers.get("Content-Type")).toContain("application/json");
  });

  it("seed 模式：/showcase 轉到 /showcase/，讓相對路徑的資產找得到", async () => {
    const app = withShowcase("seed");
    const res = await get(app, "/showcase");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/showcase/");
  });

  it("seed 模式：不能用 .. 跳出 showcaseRoot", async () => {
    const app = withShowcase("seed");
    expect((await get(app, "/showcase/..%2f..%2fetc%2fpasswd")).status).toBe(404);
  });

  it("不是 seed 模式：/showcase/ 是 404，就算給了 showcaseRoot", async () => {
    const app = withShowcase("github");
    expect((await get(app, "/showcase/")).status).toBe(404);
    expect((await get(app, "/showcase/manifest.json")).status).toBe(404);
  });
});

describe("沒有憑證時的 POST", () => {
  it("每一個 POST 路由回失敗「沒有憑證，按鈕不會送出」，假 Octokit 呼叫次數是 0", async () => {
    const { app, calls } = make(false);
    const paths = [
      "/api/tasks",
      "/api/tasks/1/answer",
      "/api/tasks/1/status",
      "/api/tasks/1/kind",
      "/api/tasks/1/step-back",
      "/api/specs/console/files/tasks.md",
      "/api/specs/console/approve",
      "/api/specs/console/return",
      "/api/pulls/1/review",
      "/api/pulls/1/merge",
      "/api/dispatch/run",
    ];
    for (const p of paths) {
      const res = await post(app, p);
      const body = await res.json();
      expect(body.ok, p).toBe(false);
      expect(JSON.stringify(body), p).toContain("沒有憑證，按鈕不會送出");
    }
    expect(calls()).toBe(0);
  });
});

describe("證據路徑", () => {
  // 字面的 /evidence/../x 與 /evidence/%2e%2e/x 會在 URL 解析時被正規化成 /api/pulls/1/x，
  // 到不了 handler，也到不了檔案系統。能到 handler 的是把斜線編碼的那些形式。
  it("/api/pulls/1/evidence/..%2fx 回 400", async () => {
    const { app } = make();
    expect((await get(app, "/api/pulls/1/evidence/..%2fx")).status).toBe(400);
  });

  it("跑出 pr 目錄的編碼路徑回 400", async () => {
    const { app } = make();
    expect((await get(app, "/api/pulls/1/evidence/a/..%2f..%2fx")).status).toBe(400);
    expect((await get(app, "/api/pulls/1/evidence/%2e%2e%2fx")).status).toBe(400);
    expect((await get(app, "/api/pulls/1/evidence/a%5c..%5cx")).status).toBe(400);
  });

  it("字面的 .. 被 URL 正規化後不是證據路由，不會送出任何檔案", async () => {
    const { app } = make();
    const res = await get(app, "/api/pulls/1/evidence/../x");
    expect(res.status).toBe(404);
  });

  it("正常的證據路徑不回 400", async () => {
    const { app } = make();
    expect((await get(app, "/api/pulls/1/evidence/shot.png")).status).not.toBe(400);
  });

  it("編號不是數字回 404", async () => {
    const { app } = make();
    expect((await get(app, "/api/pulls/abc/evidence/a.png")).status).not.toBe(200);
  });
});
