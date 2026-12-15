import { describe, expect, it } from "vitest";
import type { ReadSource } from "../source/types.ts";
import { createPlanApp, planCsp } from "./plan-server.ts";

const PORT = 4871;
const CONSOLE = 4870;
const HOST = { Host: `127.0.0.1:${PORT}` };

const files = [
  { path: "specs/demo/ui/one.html", content: "<html><head><title>a</title></head><body><p>one</p></body></html>", sha: "1" },
  { path: "specs/demo/ui/ref/hidden.html", content: "<p>ref</p>", sha: "2" },
  { path: "specs/demo/ui/notes.md", content: "# notes", sha: "3" },
  { path: "specs/other/ui/two.html", content: "<p>two</p>", sha: "4" },
];

function reader(over: Partial<ReadSource> = {}): ReadSource {
  return { listSpecFiles: async () => files, ...over } as unknown as ReadSource;
}
const app = (r: ReadSource | undefined = reader()) => createPlanApp({ port: PORT, consolePort: CONSOLE, reader: r });
const get = (path: string, headers: Record<string, string> = HOST, a = app()) => a.request(path, { headers });

describe("方案 port：路由", () => {
  it("GET /plan/<feature>/<name>.html 回該方案的 HTML，並注入 script", async () => {
    const res = await get("/plan/demo/one.html");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const body = await res.text();
    expect(body).toContain("<p>one</p>");
    expect(body).toContain("<script>");
    expect(body.indexOf("<script>")).toBeLessThan(body.indexOf("</head>"));
  });
  it("../、ui/ref/ 底下的檔、非 .html、不在清單的名稱都回 404", async () => {
    for (const p of [
      "/plan/demo/../other/ui/two.html",
      "/plan/demo/..%2Fother%2Ftwo.html",
      "/plan/..%2Fdemo/one.html",
      "/plan/demo/ref/hidden.html",
      "/plan/demo/ui/ref/hidden.html",
      "/plan/demo/ref%2Fhidden.html",
      "/plan/demo/notes.md",
      "/plan/demo/one.htm",
      "/plan/demo/missing.html",
      "/plan/nofeature/one.html",
      "/plan/other/one.html",
      "/plan/demo",
      "/plan/demo/",
      "/other",
      "/",
      "/api/health",
    ]) {
      const res = await get(p);
      expect(res.status, p).toBe(404);
    }
  });
  it("不在清單時的 404 寫出原因", async () => {
    const res = await get("/plan/demo/missing.html");
    expect(await res.text()).toContain("demo/missing.html");
  });
});

describe("方案 port：Host 與方法", () => {
  it("Host 不是本機加方案埠的回 403", async () => {
    for (const host of ["evil.example", `127.0.0.1:${CONSOLE}`, `localhost:${PORT + 1}`, "127.0.0.1", ""]) {
      const res = await get("/plan/demo/one.html", host ? { Host: host } : {});
      expect(res.status, host).toBe(403);
    }
  });
  it("localhost:<方案埠> 可以", async () => {
    expect((await get("/plan/demo/one.html", { Host: `localhost:${PORT}` })).status).toBe(200);
  });
  it("非 GET 回 405", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"]) {
      const res = await app().request("/plan/demo/one.html", { method, headers: HOST });
      expect(res.status, method).toBe(405);
    }
  });
  it("Host 先於方法：錯的 Host 加 POST 回 403", async () => {
    const res = await app().request("/plan/demo/one.html", { method: "POST", headers: { Host: "evil.example" } });
    expect(res.status).toBe(403);
  });
});

describe("方案 port：標頭", () => {
  it("CSP 是設計第 6 節 B1 寫的那一串", async () => {
    const res = await get("/plan/demo/one.html");
    expect(res.headers.get("Content-Security-Policy")).toBe(
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; " +
        "connect-src 'none'; form-action 'none'; frame-ancestors http://127.0.0.1:4870 http://localhost:4870; sandbox allow-scripts",
    );
    expect(planCsp(CONSOLE)).toBe(res.headers.get("Content-Security-Policy"));
  });
  it("每個回應都沒有 Set-Cookie，也不回 CORS", async () => {
    for (const [path, h] of [
      ["/plan/demo/one.html", HOST],
      ["/plan/demo/missing.html", HOST],
      ["/plan/demo/one.html", { Host: "evil" }],
    ] as const) {
      const res = await get(path, { ...h, Cookie: "session=abc" });
      expect(res.headers.get("Set-Cookie")).toBeNull();
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });
});

describe("方案 port：讀不到", () => {
  it("listSpecFiles 丟錯回 502 並含原文", async () => {
    const a = app(reader({ listSpecFiles: async () => { throw new Error("GitHub 回 403：rate limit"); } }));
    const res = await get("/plan/demo/one.html", HOST, a);
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("GitHub 回 403：rate limit");
  });
  it("沒有讀取來源回 502", async () => {
    const res = await get("/plan/demo/one.html", HOST, createPlanApp({ port: PORT, consolePort: CONSOLE }));
    expect(res.status).toBe(502);
  });
});

describe("方案 port：注入的控制台 origin 跟著 Host", () => {
  it("用 127.0.0.1 開就只對 127.0.0.1 的控制台說話", async () => {
    const body = await (await get("/plan/demo/one.html")).text();
    expect(body).toContain('"http://127.0.0.1:4870"');
    expect(body).not.toContain("http://localhost:4870");
  });
  it("用 localhost 開就只對 localhost 的控制台說話", async () => {
    const body = await (await get("/plan/demo/one.html", { Host: `localhost:${PORT}` })).text();
    expect(body).toContain('"http://localhost:4870"');
    expect(body).not.toContain('"http://127.0.0.1:4870"');
  });
});

describe("請求預算", () => {
  it("一次 GET 只讀一次 listSpecFiles", async () => {
    let n = 0;
    const a = app(reader({ listSpecFiles: async () => (n++, files) }));
    await get("/plan/demo/one.html", HOST, a);
    expect(n).toBe(1);
  });
});
