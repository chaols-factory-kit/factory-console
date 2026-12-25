import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { registerAvatarRoutes } from "./avatar.ts";

function setup(fetcher: typeof fetch, account: string | null = "owner-1", extra: { now?: () => number; timeoutMs?: number } = {}) {
  const app = new Hono();
  registerAvatarRoutes(app, { account, fetch: fetcher, ...extra });
  return app;
}

const png = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png" } });

describe("GET /api/avatar/:login", () => {
  it("格式不合 404，而且不對外抓", async () => {
    let calls = 0;
    const app = setup((async () => { calls++; return png(); }) as typeof fetch, "-bad");
    for (const l of ["-bad", "a_b", "a".repeat(40), "a%2Fb"]) {
      expect((await app.request(`/api/avatar/${l}`)).status).toBe(404);
    }
    expect(calls).toBe(0);
  });

  it("帳號晚一點問到：請求時才讀，問到之後認得它", async () => {
    let current: string | null = null;
    const app = new Hono();
    registerAvatarRoutes(app, { account: () => current, fetch: (async () => png()) as typeof fetch });
    expect((await app.request("/api/avatar/owner-1")).status).toBe(404);
    current = "owner-1";
    expect((await app.request("/api/avatar/owner-1")).status).toBe(200);
  });

  it("不是允許的 login 404", async () => {
    let calls = 0;
    const app = setup((async () => { calls++; return png(); }) as typeof fetch);
    expect((await app.request("/api/avatar/someone-else")).status).toBe(404);
    expect(calls).toBe(0);
  });

  it("認不出設定帳號時一律 404", async () => {
    const app = setup((async () => png()) as typeof fetch, null);
    expect((await app.request("/api/avatar/owner-1")).status).toBe(404);
  });

  it("允許的 login：回圖，帶 Content-Type 與 Cache-Control，請求沒有 Authorization", async () => {
    let seen: { url: string; headers: Headers } | undefined;
    const app = setup((async (url: string, init?: RequestInit) => {
      seen = { url, headers: new Headers(init?.headers) };
      return png();
    }) as typeof fetch);
    const res = await app.request("/api/avatar/owner-1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("max-age=3600");
    expect(seen?.url).toBe("https://github.com/owner-1.png?size=64");
    expect(seen?.headers.has("Authorization")).toBe(false);
    expect([...seen!.headers.keys()]).toEqual([]);
  });

  it("逾時 404", async () => {
    const app = setup(
      ((_u: string, init?: RequestInit) =>
        new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("abort"))))) as typeof fetch,
      "owner-1",
      { timeoutMs: 20 },
    );
    expect((await app.request("/api/avatar/owner-1")).status).toBe(404);
  });

  it("抓不到或不是圖 404", async () => {
    expect((await setup((async () => new Response("x", { status: 500 })) as typeof fetch).request("/api/avatar/owner-1")).status).toBe(404);
    const html = (async () => new Response("<html>", { headers: { "Content-Type": "text/html" } })) as typeof fetch;
    expect((await setup(html).request("/api/avatar/owner-1")).status).toBe(404);
  });

  it("同一 login 一小時內只抓一次，過了再抓", async () => {
    let calls = 0;
    let t = 0;
    const app = setup((async () => { calls++; return png(); }) as typeof fetch, "owner-1", { now: () => t });
    await app.request("/api/avatar/owner-1");
    t = 59 * 60 * 1000;
    await app.request("/api/avatar/owner-1");
    expect(calls).toBe(1);
    t = 61 * 60 * 1000;
    await app.request("/api/avatar/owner-1");
    expect(calls).toBe(2);
  });
});
