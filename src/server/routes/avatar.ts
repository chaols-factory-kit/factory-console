import type { Hono } from "hono";

const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const TIMEOUT_MS = 3000;
const CACHE_MS = 60 * 60 * 1000;

export interface AvatarOptions {
  // 唯一放行的 login（resolveAccount 的結果，也就是廠主）。認不出來就全部 404。
  // 給函式就在請求時讀，帳號晚一點問到也認得。
  account: string | null | (() => string | null);
  // 測試注入。預設是全域 fetch。
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

interface Cached {
  at: number;
  body: ArrayBuffer;
  type: string;
}

// GET /api/avatar/:login：代抓 GitHub 的公開頭像，讓畫面的 img-src 維持 'self'。
// 不帶任何憑證，不是開放的代理：只放行一個帳號。
export function registerAvatarRoutes(app: Hono, opts: AvatarOptions): void {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const timeout = opts.timeoutMs ?? TIMEOUT_MS;
  const cache = new Map<string, Cached>();

  app.get("/api/avatar/:login", async (c) => {
    const login = c.req.param("login");
    const account = typeof opts.account === "function" ? opts.account() : opts.account;
    if (!LOGIN_RE.test(login) || account === null || login !== account) return c.text("找不到", 404);

    const hit = cache.get(login);
    const respond = (v: Cached) =>
      new Response(v.body.slice(0), { headers: { "Content-Type": v.type, "Cache-Control": "max-age=3600" } });
    if (hit && now() - hit.at < CACHE_MS) return respond(hit);

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      // 只給網址與 signal，沒有 headers，所以沒有 Authorization。
      const res = await doFetch(`https://github.com/${login}.png?size=64`, { signal: ctl.signal });
      if (!res.ok) return c.text("找不到", 404);
      const type = res.headers.get("Content-Type") ?? "";
      if (!type.startsWith("image/")) return c.text("找不到", 404);
      const entry: Cached = { at: now(), body: await res.arrayBuffer(), type };
      cache.set(login, entry);
      return respond(entry);
    } catch {
      return c.text("找不到", 404);
    } finally {
      clearTimeout(timer);
    }
  });
}
