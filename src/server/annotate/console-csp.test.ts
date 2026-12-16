import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { loadConfig } from "../config.ts";

const PORT = 4870;
const mk = (annotatePort?: number) =>
  createApp({
    port: PORT,
    ...(annotatePort !== undefined ? { annotatePort } : {}),
    repo: "a/b",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
  });
const get = (app: ReturnType<typeof mk>, path: string, host = `127.0.0.1:${PORT}`) =>
  app.request(path, { headers: { Host: host } });

describe("控制台 CSP 的 frame-src", () => {
  it("有方案 port 時含 frame-src，而且只含方案 port 的兩個 origin", async () => {
    const app = mk(4871);
    for (const res of [await get(app, "/api/health"), await get(app, "/nope"), await get(app, "/api/health", "evil.example")]) {
      const csp = res.headers.get("Content-Security-Policy") ?? "";
      const m = /(?:^|; )frame-src ([^;]*)(?:;|$)/.exec(csp);
      expect(m, csp).not.toBeNull();
      expect((m?.[1] ?? "").split(" ").sort()).toEqual(["http://127.0.0.1:4871", "http://localhost:4871"]);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("default-src 'self'");
    }
  });
  it("沒給方案 port 時 CSP 跟以前一樣", async () => {
    const res = await get(mk(), "/api/health");
    expect(res.headers.get("Content-Security-Policy")).toBe(
      "default-src 'self'; img-src 'self' blob:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    );
  });
});

describe("annotate_port 設定", () => {
  const load = (raw: Record<string, unknown>) =>
    loadConfig({ root: "/x", env: {}, raw: { repo: "a/b", local_path: "/x", ...raw } as never }).annotate_port;
  it("預設 4879，不跟展示版（4871）撞", () => {
    expect(load({})).toBe(4879);
    expect(load({})).not.toBe(4871);
  });
  it("可以改", () => expect(load({ annotate_port: 5001 })).toBe(5001));
  it("不是 1 到 65535 的整數，或跟控制台 port 一樣，啟動失敗", () => {
    for (const v of [0, -1, 70000, 1.5, "4871"]) expect(() => load({ annotate_port: v }), String(v)).toThrow(/annotate_port/);
    expect(() => load({ port: 4879 })).toThrow(/annotate_port/);
  });
});
