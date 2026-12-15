import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPlaywrightScreenshotter,
  drawMarks,
  isAllowedRequest,
  NO_CHROMIUM,
  type PwBrowser,
  type PwPage,
  type PwRoute,
} from "./screenshot.ts";

const URL_ = "http://127.0.0.1:4871/plan/demo/one.html";
const input = {
  url: URL_,
  viewport: { w: 800, h: 600 },
  marks: [{ n: 1, rect: { x: 1, y: 2, w: 30, h: 40 }, selector: "#a" }],
};

interface Fake {
  browser: PwBrowser;
  closed: () => number;
  opened: () => string[];
  routes: () => ((r: PwRoute) => Promise<void> | void)[];
}

function fake(over: { goto?: () => Promise<unknown>; screenshot?: () => Promise<Buffer> } = {}): Fake {
  let closed = 0;
  const opened: string[] = [];
  const routes: ((r: PwRoute) => Promise<void> | void)[] = [];
  const page: PwPage = {
    route: async (_m, h) => void routes.push(h),
    goto: over.goto ?? (async () => undefined),
    evaluate: async () => undefined,
    screenshot: over.screenshot ?? (async () => Buffer.from("png")),
  };
  const gotoWrap = page.goto;
  page.goto = async (u, o) => {
    opened.push(u);
    return gotoWrap(u, o);
  };
  const browser: PwBrowser = {
    newContext: async () => ({ newPage: async () => page }),
    close: async () => void closed++,
  };
  return { browser, closed: () => closed, opened: () => opened, routes: () => routes };
}

describe("isAllowedRequest", () => {
  it("只放行方案 port 的 origin 與 data:", () => {
    const o = "http://127.0.0.1:4871";
    expect(isAllowedRequest("http://127.0.0.1:4871/plan/a/b.html", o)).toBe(true);
    expect(isAllowedRequest("data:image/png;base64,AA", o)).toBe(true);
    expect(isAllowedRequest("http://127.0.0.1:4870/api/x", o)).toBe(false);
    expect(isAllowedRequest("http://localhost:4871/x", o)).toBe(false);
    expect(isAllowedRequest("https://example.com/x.png", o)).toBe(false);
    expect(isAllowedRequest("not a url", o)).toBe(false);
  });
});

describe("Screenshotter：假的 browser", () => {
  it("開的網址是傳進來的方案 port 網址，成功時回 png，並關掉 browser", async () => {
    const f = fake();
    const s = createPlaywrightScreenshotter({ launch: async () => f.browser });
    const r = await s.shoot(input);
    expect(r).toEqual({ ok: true, png: Buffer.from("png") });
    expect(f.opened()).toEqual([URL_]);
    expect(f.closed()).toBe(1);
  });

  it("route 擋掉非方案 port 的請求、放行方案 port 的", async () => {
    const f = fake();
    await createPlaywrightScreenshotter({ launch: async () => f.browser }).shoot(input);
    const calls: string[] = [];
    const route = (url: string): PwRoute => ({
      request: () => ({ url: () => url }),
      continue: async () => void calls.push(`continue ${url}`),
      abort: async () => void calls.push(`abort ${url}`),
    });
    const handler = f.routes()[0]!;
    await handler(route("http://127.0.0.1:4871/plan/demo/one.html"));
    await handler(route("https://evil.example/pixel.png"));
    expect(calls).toEqual(["continue http://127.0.0.1:4871/plan/demo/one.html", "abort https://evil.example/pixel.png"]);
  });

  it("Chromium 沒裝時回 ok:false，內容含安裝指令", async () => {
    const s = createPlaywrightScreenshotter({
      launch: async () => {
        throw new Error("browserType.launch: Executable doesn't exist at /x/chrome");
      },
    });
    const r = await s.shoot(input);
    expect(r).toEqual({ ok: false, error: NO_CHROMIUM });
    expect(NO_CHROMIUM).toContain("npx playwright install chromium");
  });

  it("其他啟動失敗回原文", async () => {
    const s = createPlaywrightScreenshotter({
      launch: async () => {
        throw new Error("boom");
      },
    });
    const r = await s.shoot(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("boom");
  });

  it("逾時回 ok:false 並關掉 browser", async () => {
    const f = fake({ goto: () => new Promise(() => undefined) });
    const s = createPlaywrightScreenshotter({ launch: async () => f.browser, timeoutMs: 20 });
    const r = await s.shoot(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("逾時");
    expect(f.closed()).toBe(1);
  });

  it("截圖丟錯也回 ok:false，並關掉 browser", async () => {
    const f = fake({
      screenshot: async () => {
        throw new Error("shot failed");
      },
    });
    const r = await createPlaywrightScreenshotter({ launch: async () => f.browser }).shoot(input);
    expect(r).toEqual({ ok: false, error: "shot failed" });
    expect(f.closed()).toBe(1);
  });

  it("預設逾時是 30 秒", async () => {
    const { SHOOT_TIMEOUT_MS } = await import("./screenshot.ts");
    expect(SHOOT_TIMEOUT_MS).toBe(30_000);
  });
});

describe("drawMarks（jsdom 之外的純邏輯用真瀏覽器測，見下）", () => {
  it("是一個可序列化的獨立函式", () => {
    expect(typeof drawMarks).toBe("function");
    expect(drawMarks.toString()).not.toContain("import");
  });
});

// 真的 Playwright。找不到 Chromium 就跳過並印原因。
let chromiumReason = "";
try {
  const b = await chromium.launch();
  await b.close();
} catch (e) {
  chromiumReason = e instanceof Error ? e.message.split("\n")[0]! : String(e);
  console.warn(`跳過 Playwright 整合測試：${chromiumReason}`);
}

describe.skipIf(chromiumReason !== "")("Screenshotter：真的 Chromium", () => {
  let plan: Server;
  let outside: Server;
  let outsideHits = 0;
  let planPort = 0;
  let outsidePort = 0;

  beforeAll(async () => {
    outside = createServer((_req, res) => {
      outsideHits++;
      res.writeHead(200, { "Content-Type": "image/gif" });
      res.end(Buffer.from("R0lGODlhAQABAAAAACw=", "base64"));
    });
    await new Promise<void>((r) => outside.listen(0, "127.0.0.1", r));
    outsidePort = (outside.address() as AddressInfo).port;
    plan = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        `<html><body style="margin:0"><div id="a" style="position:absolute;left:20px;top:30px;width:100px;height:50px">x</div>` +
          `<img src="http://127.0.0.1:${outsidePort}/pixel.gif"></body></html>`,
      );
    });
    await new Promise<void>((r) => plan.listen(0, "127.0.0.1", r));
    planPort = (plan.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise((r) => plan.close(r));
    await new Promise((r) => outside.close(r));
  });

  it("頁面含外部 <img>，該請求被擋；回的是 PNG", async () => {
    const r = await createPlaywrightScreenshotter().shoot({
      url: `http://127.0.0.1:${planPort}/plan/demo/one.html`,
      viewport: { w: 400, h: 300 },
      marks: [
        { n: 1, rect: { x: 0, y: 0, w: 10, h: 10 }, selector: "#a" },
        { n: 2, rect: { x: 200, y: 100, w: 50, h: 50 }, selector: "#not-there" },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.png.subarray(1, 4).toString()).toBe("PNG");
    expect(outsideHits).toBe(0);
  });
});
