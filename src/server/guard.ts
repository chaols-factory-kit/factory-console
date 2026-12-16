import type { MiddlewareHandler } from "hono";
import { isLoopbackPeer, peerAllowed, readCookie, SESSION_COOKIE, type Pairing } from "./pairing.ts";

export const CSP =
  "default-src 'self'; img-src 'self' blob:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'";

// 有方案 port 時多一條 frame-src，只含方案 port 的兩個 origin（specs/plan-annotate design B1）。
export function consoleCsp(annotatePort?: number): string {
  if (annotatePort === undefined) return CSP;
  return `${CSP}; frame-src http://127.0.0.1:${annotatePort} http://localhost:${annotatePort}`;
}

// 最外層：每一個回應都帶，包括 403、404。不回任何 Access-Control-Allow-*。
export function securityHeaders(annotatePort?: number): MiddlewareHandler {
  const csp = consoleCsp(annotatePort);
  return async (c, next) => {
    await next();
    c.res.headers.set("Content-Security-Policy", csp);
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("Referrer-Policy", "no-referrer");
  };
}

// Host 必須是 127.0.0.1:<埠> 或 localhost:<埠>。擋 DNS rebinding。
// Origin 有帶就必須是同一組，所有方法都套。POST 沒帶也拒絕。擋跨站請求。
// Content-Type 必須是 application/json，只套在 POST。逼瀏覽器先送 preflight，而 server 不回 CORS，preflight 一定失敗。
//
// 區網模式（lan 有給）才多三道：對端位址要在私有網段或本機、Host 與 Origin 多收區網位址、
// 對端不是本機時要有效的 session cookie（/pair 除外）。沒給就跟以前完全一樣。
export interface LanGuard {
  address: string;
  // 沒有就是不要配對：不查 session cookie，其餘三道照舊。
  pairing?: Pairing;
}

export function guard(port: number, lan?: LanGuard): MiddlewareHandler {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  if (lan) {
    hosts.add(`${lan.address}:${port}`);
    origins.add(`http://${lan.address}:${port}`);
  }
  return async (c, next) => {
    const peer = lan ? peerOf(c.env) : undefined;
    if (lan && !peerAllowed(peer)) return c.text("來源位址不對", 403);

    const host = c.req.header("Host");
    if (!host || !hosts.has(host)) return c.text("Host 不對", 403);

    const origin = c.req.header("Origin");
    if (origin !== undefined && !origins.has(origin)) return c.text("Origin 不對", 403);

    if (c.req.method === "POST") {
      if (origin === undefined) return c.text("Origin 不對", 403);
      const type = (c.req.header("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
      if (type !== "application/json") return c.text("內容型別必須是 application/json", 415);
    }

    if (lan?.pairing && !isLoopbackPeer(peer) && c.req.path !== "/pair") {
      const session = readCookie(c.req.header("Cookie"), SESSION_COOKIE);
      if (!lan.pairing.hasSession(session)) return c.text("要先配對", 403);
    }
    await next();
  };
}

function peerOf(env: unknown): string | undefined {
  const incoming = (env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
  return incoming?.socket?.remoteAddress;
}
