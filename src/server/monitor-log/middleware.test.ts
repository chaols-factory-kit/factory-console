import { EventEmitter } from "node:events";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { monitorLog } from "./middleware.ts";
import { markReadFailure } from "./read-failure.ts";
import { checkLine, type MonitorLogLine, type RequestLogLine } from "./record.ts";
import type { MonitorLogWriter } from "./writer.ts";

function setup() {
  const lines: MonitorLogLine[] = [];
  const writer: MonitorLogWriter = { write: (l) => void lines.push(l) };
  const app = new Hono();
  app.use("*", monitorLog(writer));
  // 模仿 app.ts：另一個中介層、API 路由、最後一條靜態檔路由。
  app.use("*", async (c, next) => {
    if (c.req.path === "/blocked") return c.text("擋下", 403);
    await next();
  });
  app.get("/api/health", (c) => c.text("ok"));
  app.post("/api/tasks/:number/answer", (c) => c.json({ ok: true }));
  app.post("/api/tasks/:number/send", (c) => c.json({ ok: false, error: "送出失敗" }));
  app.get("/api/boom", () => {
    throw new TypeError("秘密訊息 12345");
  });
  app.get("/api/boom-string", () => {
    throw "秘密字串";
  });
  app.get("/api/five", (c) => c.json({ ok: false }, 500));
  app.get("*", (c) => c.text("靜態檔"));
  app.notFound((c) => c.text("找不到", 404));
  return { app, lines };
}

describe("monitorLog 中介層", () => {
  it("正常請求寫一行，五個欄位，kind 空字串", async () => {
    const { app, lines } = setup();
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]!).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    expect(checkLine(lines[0])).toEqual(lines[0]);
    expect(lines[0]).toMatchObject({ path: "/api/health", status: 200, kind: "" });
    expect(Number.isNaN(Date.parse(lines[0]!.t))).toBe(false);
  });

  it("真實任務編號與查詢參數不進日誌，記樣板（next() 之後要用 matchedRoutes）", async () => {
    const { app, lines } = setup();
    await app.request("/api/tasks/98765/answer?secret=abc", { method: "POST" });
    expect(lines[0]!.path).toBe("/api/tasks/:number/answer");
    const whole = JSON.stringify(lines[0]);
    expect(whole).not.toContain("98765");
    expect(whole).not.toContain("secret");
    expect(whole).not.toContain("abc");
  });

  it("靜態檔與 404 的 path 是 (其他)", async () => {
    const { app, lines } = setup();
    await app.request("/assets/index-abc123.js");
    await app.request("/api/not-here", { method: "DELETE" });
    expect(lines.map((l) => l.path)).toEqual(["(其他)", "(其他)"]);
    expect(lines[1]!.status).toBe(404);
  });

  it("路由丟例外：回 500，kind 是類別名稱，沒有訊息", async () => {
    const { app, lines } = setup();
    const res = await app.request("/api/boom");
    expect(res.status).toBe(500);
    expect(lines[0]).toMatchObject({ path: "/api/boom", status: 500, kind: "TypeError" });
    expect(JSON.stringify(lines[0])).not.toContain("秘密");
    expect(JSON.stringify(lines[0])).not.toContain("12345");
  });

  it("丟字串：kind 是 NonError", async () => {
    const { app, lines } = setup();
    await expect(app.request("/api/boom-string")).rejects.toBe("秘密字串");
    expect(lines[0]).toMatchObject({ path: "/api/boom-string", status: 500, kind: "NonError" });
    expect(JSON.stringify(lines[0])).not.toContain("秘密");
  });

  it("路由回 { ok:false }：kind 空字串", async () => {
    const { app, lines } = setup();
    const res = await app.request("/api/tasks/1/send", { method: "POST" });
    expect(res.status).toBe(200);
    expect(lines[0]).toMatchObject({ status: 200, kind: "" });
  });

  it("路由自己回 500：kind 空字串，status 500", async () => {
    const { app, lines } = setup();
    await app.request("/api/five");
    expect(lines[0]).toMatchObject({ status: 500, kind: "" });
  });

  it("被後面的中介層擋下的請求也記一行，status 403", async () => {
    const { app, lines } = setup();
    const res = await app.request("/blocked");
    expect(res.status).toBe(403);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.status).toBe(403);
  });

  it.each([
    ["回 502 而且路由留了種類：kind 寫種類", 502, "連不上或逾時"],
    ["回 200 時不寫路由留的種類", 200, ""],
    ["回 500 時不寫路由留的種類", 500, ""],
  ] as const)("%s", async (_name, status, kind) => {
    const lines: MonitorLogLine[] = [];
    const app = new Hono();
    app.use("*", monitorLog({ write: (l) => void lines.push(l) }));
    app.get("/x", (c) => {
      markReadFailure(c, new DOMException("逾時", "TimeoutError"));
      return c.text("x", status);
    });
    await app.request("/x");
    expect(lines[0]).toMatchObject({ status, kind });
  });

  it("有沒被接住的例外時，照舊寫類別名稱，不寫路由留的種類", async () => {
    const lines: MonitorLogLine[] = [];
    const app = new Hono();
    app.use("*", monitorLog({ write: (l) => void lines.push(l) }));
    app.onError((_e, c) => c.text("x", 502));
    app.get("/x", (c) => {
      markReadFailure(c, new Error("x"));
      throw new TypeError("y");
    });
    await app.request("/x");
    expect(lines[0]).toMatchObject({ status: 502, kind: "TypeError" });
  });

  it("writer 丟出時不改變回應", async () => {
    const app = new Hono();
    app.use("*", monitorLog({ write: () => { throw new Error("壞了"); } }));
    app.get("/x", (c) => c.text("ok"));
    const res = await app.request("/x");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });
});

describe("monitorLog 中介層：花幾毫秒", () => {
  let clock = 0;
  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // 假的 Node 回應物件：中介層只用得到它的 close 事件。
  const fakeOutgoing = () => new EventEmitter();
  const msOf = (l: MonitorLogLine) => (l as RequestLogLine).ms;

  it("close 之前日誌沒有那一行，之後剛好一行，ms 算到 close", async () => {
    const { app, lines } = setup();
    const outgoing = fakeOutgoing();
    const res = await app.request("/api/health", {}, { outgoing });
    expect(res.status).toBe(200);
    expect(lines).toHaveLength(0);
    clock = 1234.6;
    outgoing.emit("close");
    outgoing.emit("close");
    expect(lines).toHaveLength(1);
    expect(msOf(lines[0]!)).toBe(235);
    expect(lines[0]).toMatchObject({ path: "/api/health", status: 200, kind: "" });
  });

  it("下一層還沒回來就中斷：仍寫一行，ms 算到中斷為止", async () => {
    const lines: MonitorLogLine[] = [];
    const app = new Hono();
    app.use("*", monitorLog({ write: (l) => void lines.push(l) }));
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    app.get("/slow", async (c) => {
      await held;
      return c.text("ok");
    });
    const outgoing = fakeOutgoing();
    const pending = app.request("/slow", {}, { outgoing });
    await vi.waitFor(() => expect(outgoing.listenerCount("close")).toBe(1));
    clock = 1040;
    outgoing.emit("close");
    expect(lines).toHaveLength(0);
    clock = 9000;
    release();
    await pending;
    expect(lines).toHaveLength(1);
    expect(msOf(lines[0]!)).toBe(40);
  });

  it("拿不到 outgoing：下一層回來就寫，ms 算到那時", async () => {
    const lines: MonitorLogLine[] = [];
    const app = new Hono();
    app.use("*", monitorLog({ write: (l) => void lines.push(l) }));
    app.get("/x", (c) => {
      clock = 1007;
      return c.text("ok");
    });
    await app.request("/x");
    expect(lines).toHaveLength(1);
    expect(msOf(lines[0]!)).toBe(7);
  });

  it("掛監聽失敗：下一層回來就寫", async () => {
    const { app, lines } = setup();
    const outgoing = { once: () => { throw new Error("掛不上"); } };
    const res = await app.request("/api/health", {}, { outgoing });
    expect(res.status).toBe(200);
    expect(lines).toHaveLength(1);
    expect(msOf(lines[0]!)).toBe(0);
  });

  it("路由丟例外與丟字串：close 之後各剛好一行", async () => {
    const { app, lines } = setup();
    const first = fakeOutgoing();
    await app.request("/api/boom", {}, { outgoing: first });
    const second = fakeOutgoing();
    await expect(app.request("/api/boom-string", {}, { outgoing: second })).rejects.toBe("秘密字串");
    expect(lines).toHaveLength(0);
    first.emit("close");
    second.emit("close");
    expect(lines.map((l) => [l.path, l.status, l.kind])).toEqual([
      ["/api/boom", 500, "TypeError"],
      ["/api/boom-string", 500, "NonError"],
    ]);
  });

  it("帶編號與查詢參數的請求：只多 ms，日誌裡找不到編號與查詢參數", async () => {
    const { app, lines } = setup();
    const outgoing = fakeOutgoing();
    await app.request("/api/tasks/98765/answer?secret=abc", { method: "POST" }, { outgoing });
    outgoing.emit("close");
    expect(Object.keys(lines[0]!).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    const whole = JSON.stringify(lines[0]);
    expect(whole).not.toContain("98765");
    expect(whole).not.toContain("secret");
    expect(whole).not.toContain("abc");
  });

  it("writer 丟出時 close 的監聽函式不丟例外", async () => {
    const app = new Hono();
    let calls = 0;
    app.use("*", monitorLog({ write: () => { calls += 1; throw new Error("壞了"); } }));
    app.get("/x", (c) => c.text("ok"));
    const outgoing = fakeOutgoing();
    const res = await app.request("/x", {}, { outgoing });
    expect(await res.text()).toBe("ok");
    expect(() => outgoing.emit("close")).not.toThrow();
    expect(calls).toBe(1);
  });

  it.each([
    ["開始時", 1],
    ["結束時", 2],
  ])("%s量時間失敗：那一行不帶 ms，照寫", async (_name, failAt) => {
    let calls = 0;
    vi.spyOn(performance, "now").mockImplementation(() => {
      calls += 1;
      if (calls === failAt) throw new Error("量不到");
      return clock;
    });
    const { app, lines } = setup();
    const outgoing = fakeOutgoing();
    const res = await app.request("/api/health", {}, { outgoing });
    expect(res.status).toBe(200);
    expect(() => outgoing.emit("close")).not.toThrow();
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]!).sort()).toEqual(["kind", "path", "status", "t"]);
  });
});

// 真的起一台伺服器：確認 @hono/node-server 給得到 outgoing，而且 close 真的會到。
describe("monitorLog 中介層接上 Node 伺服器", () => {
  const GAP = 60;
  let close = () => {};
  afterEach(() => close());

  async function start() {
    const lines: MonitorLogLine[] = [];
    const app = new Hono();
    app.use("*", monitorLog({ write: (l) => void lines.push(l) }));
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    app.get("/api/stream", (c) =>
      c.body(
        new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(new TextEncoder().encode("一"));
            await held;
            try {
              controller.enqueue(new TextEncoder().encode("二"));
              controller.close();
            } catch {
              // 連線已經中斷。
            }
          },
        }),
      ),
    );
    const port = await new Promise<number>((resolve) => {
      const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 }, (a) => resolve(a.port));
      close = () => void server.close();
    });
    return { lines, release: () => release(), url: `http://127.0.0.1:${port}/api/stream` };
  }

  const waitGap = async () => {
    const from = performance.now();
    while (performance.now() - from < GAP) await new Promise((r) => setTimeout(r, 10));
  };

  it("分段送：送完之前沒有那一行，之後剛好一行，ms 大於等於分段的間隔", async () => {
    const { lines, release, url } = await start();
    const res = await fetch(url);
    const reader = res.body!.getReader();
    await reader.read();
    await waitGap();
    expect(lines).toHaveLength(0);
    release();
    while (!(await reader.read()).done);
    await vi.waitFor(() => expect(lines).toHaveLength(1));
    expect((lines[0] as RequestLogLine).ms).toBeGreaterThanOrEqual(GAP);
    expect(lines[0]).toMatchObject({ path: "/api/stream", status: 200, kind: "" });
  });

  it("分段送到一半中斷：照樣寫一行", async () => {
    const { lines, release, url } = await start();
    const abort = new AbortController();
    const res = await fetch(url, { signal: abort.signal });
    await res.body!.getReader().read();
    await waitGap();
    expect(lines).toHaveLength(0);
    abort.abort();
    await vi.waitFor(() => expect(lines).toHaveLength(1));
    expect((lines[0] as RequestLogLine).ms).toBeGreaterThanOrEqual(GAP);
    release();
  });
});
