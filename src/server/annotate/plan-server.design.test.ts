import { describe, expect, it } from "vitest";
import type { ReadSource } from "../source/types.ts";
import { createPlanApp } from "./plan-server.ts";

const PORT = 4871;
const HOST = { Host: `127.0.0.1:${PORT}` };
const HTML = "<html><body><button>x</button><script>1</script></body></html>";

function reader(over: Partial<ReadSource> = {}): ReadSource {
  return {
    readDesignFile: async (p: string) =>
      p === "docs/design/a/page.html" ? { kind: "found", data: new TextEncoder().encode(HTML) } : { kind: "missing" },
    ...over,
  } as unknown as ReadSource;
}
const app = (r: ReadSource | undefined = reader()) => createPlanApp({ port: PORT, consolePort: 4870, reader: r });
const get = (path: string, headers: Record<string, string> = HOST, a = app()) => a.request(path, { headers });

describe("方案 port：/design/", () => {
  it("回 text/html，原樣回，不注入腳本", async () => {
    const res = await get("/design/a/page.html");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toBe(HTML);
  });
  it("回應標頭有 sandbox allow-scripts，沒有 allow-same-origin，不送 Set-Cookie", async () => {
    const res = await get("/design/a/page.html");
    const csp = res.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("sandbox allow-scripts");
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });
  it("Host 不對回 403", async () => {
    expect((await get("/design/a/page.html", { Host: "evil.test" })).status).toBe(403);
  });
  it("非 GET 回 405", async () => {
    const res = await app().request("/design/a/page.html", { method: "POST", headers: HOST });
    expect(res.status).toBe(405);
  });
  it("missing 回 404「尚未合併，看不到」", async () => {
    const res = await get("/design/a/none.html");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("尚未合併，看不到");
  });
  it("例外回 502，不帶原始錯誤", async () => {
    const a = app(reader({ readDesignFile: async () => { throw new Error("/home/secret/path"); } }));
    const res = await get("/design/a/page.html", HOST, a);
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("讀取失敗");
  });
  it("不是 .html 的種類、`..`、`%` 得不到內容，也不呼叫 reader", async () => {
    let calls = 0;
    const a = app(reader({ readDesignFile: async () => { calls++; return { kind: "found", data: new Uint8Array([1]) }; } }));
    for (const p of ["/design/a/x.png", "/design/a/x.md", "/design/a/x.svg", "/design/../x.html", "/design/a%2f..%2fx.html", "/design//x.html"]) {
      const res = await get(p, HOST, a);
      expect(res.status).toBe(404);
    }
    expect(calls).toBe(0);
  });
});
