// 方案 port 的 Hono app（specs/plan-annotate design B1）。
// 只讀 ReadSource.listSpecFiles()，不寫、不碰 GitHub 憑證、沒有任何 /api，不送 Set-Cookie、不讀 Cookie。
import { Hono } from "hono";
import type { ReadSource } from "../source/types.ts";
import { designKind, isDesignPath } from "../../shared/design-paths.ts";
import { isValidFeature } from "../specs/specs.ts";
import { injectScript } from "./inject-script.ts";
import { listPlans, PLAN_NAME } from "./plans.ts";

export interface PlanServerOptions {
  // 方案 port（Host 檢查用）。
  port: number;
  // 控制台 port（CSP frame-ancestors 與 postMessage 目標用）。
  consolePort: number;
  reader?: ReadSource | undefined;
}

export function consoleOrigins(consolePort: number): [string, string] {
  return [`http://127.0.0.1:${consolePort}`, `http://localhost:${consolePort}`];
}

export function planCsp(consolePort: number): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data:",
    "font-src data:",
    "connect-src 'none'",
    "form-action 'none'",
    `frame-ancestors ${consoleOrigins(consolePort).join(" ")}`,
    "sandbox allow-scripts",
  ].join("; ");
}

const TEXT = "text/plain; charset=utf-8";

export function createPlanApp(opts: PlanServerOptions): Hono {
  const app = new Hono();
  const hosts = new Map<string, string>([
    [`127.0.0.1:${opts.port}`, `http://127.0.0.1:${opts.consolePort}`],
    [`localhost:${opts.port}`, `http://localhost:${opts.consolePort}`],
  ]);
  const csp = planCsp(opts.consolePort);

  const reply = (body: string, status: 200 | 403 | 404 | 405 | 502, type: string): Response =>
    new Response(body, {
      status,
      headers: {
        "Content-Type": type,
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
      },
    });

  app.all("*", async (c) => {
    // Host 只收本機加方案埠。擋 DNS rebinding。注入的 origin 也從這裡來：
    // 用 127.0.0.1 開的頁，就只對 127.0.0.1 的控制台說話。
    const consoleOrigin = hosts.get(c.req.header("Host") ?? "");
    if (!consoleOrigin) return reply("Host 不對", 403, TEXT);
    if (c.req.method !== "GET") return reply("只收 GET", 405, TEXT);

    if (c.req.path.startsWith("/design/")) {
      // 路徑一律從原始請求路徑取，不解碼：isDesignPath 擋 %、..、連續斜線。
      const path = c.req.path.slice("/design/".length);
      const full = `docs/design/${path}`;
      if (!isDesignPath(full) || designKind(full) !== "html") return reply("找不到", 404, TEXT);
      if (!opts.reader?.readDesignFile) return reply("讀取失敗", 502, TEXT);
      try {
        const r = await opts.reader.readDesignFile(full);
        if (r.kind === "missing") return reply("尚未合併，看不到", 404, TEXT);
        // 原樣回，不注入腳本。
        return reply(Buffer.from(r.data).toString("utf8"), 200, "text/html; charset=utf-8");
      } catch {
        return reply("讀取失敗", 502, TEXT);
      }
    }

    const m = /^\/plan\/([^/]+)\/([^/]+)$/.exec(c.req.path);
    if (!m) return reply("找不到", 404, TEXT);
    const [feature, name] = [m[1] as string, m[2] as string];
    if (!isValidFeature(feature) || !PLAN_NAME.test(name)) return reply("找不到", 404, TEXT);

    if (!opts.reader) return reply("讀不到規格：沒有讀取來源", 502, TEXT);
    let plans;
    try {
      plans = await listPlans(opts.reader, feature);
    } catch (e) {
      return reply(`讀不到規格：${e instanceof Error ? e.message : String(e)}`, 502, TEXT);
    }
    // 只從清單取，不碰檔案系統。
    const plan = plans.find((p) => p.name === name);
    if (!plan) return reply(`找不到方案 ${feature}/${name}：這個規格的 ui/ 底下沒有這個 .html`, 404, TEXT);
    return reply(injectScript(plan.content, consoleOrigin), 200, "text/html; charset=utf-8");
  });

  return app;
}
