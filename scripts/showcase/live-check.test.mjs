import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LIVE_TIMEOUT_MS, checkLive, liveFailed, liveUrl, readLive, runLiveCheck } from "./live-check.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "live-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

const URL_OK = "https://o.github.io/factory-console-snapshot/";
const res = (status, body = "") => ({ status, arrayBuffer: async () => new TextEncoder().encode(body).buffer });

describe("liveUrl", () => {
  it("https、.git、ssh 都推得出", () => {
    expect(liveUrl("https://github.com/o/factory-console-snapshot")).toBe(URL_OK);
    expect(liveUrl("https://github.com/o/factory-console-snapshot.git")).toBe(URL_OK);
    expect(liveUrl("git@github.com:o/factory-console-snapshot.git")).toBe(URL_OK);
  });
  it("不合形狀回 null", () => {
    expect(liveUrl("https://example.com/o/factory-console-snapshot.git")).toBeNull();
    expect(liveUrl("https://github.com/o/other.git")).toBeNull();
    expect(liveUrl("https://x:tok@github.com/o/factory-console-snapshot.git")).toBeNull();
    expect(liveUrl("")).toBeNull();
    expect(liveUrl(undefined)).toBeNull();
  });
});

describe("checkLive", () => {
  it("逾時寫死 15 秒", () => {
    expect(LIVE_TIMEOUT_MS).toBe(15000);
  });
  it("0 位元組判 blank、有內容判 ok", async () => {
    expect(await checkLive({ url: URL_OK, fetchImpl: async () => res(200, "") })).toEqual({ state: "blank" });
    expect(await checkLive({ url: URL_OK, fetchImpl: async () => res(200, "<html>") })).toEqual({ state: "ok" });
  });
  it("只發一次 GET，不帶 header、不跟隨轉址", async () => {
    const calls = [];
    await checkLive({ url: URL_OK, fetchImpl: async (u, o) => (calls.push([u, o]), res(200, "x")) });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(URL_OK);
    expect(calls[0][1].method).toBe("GET");
    expect(calls[0][1].redirect).toBe("manual");
    expect(calls[0][1].headers).toBeUndefined();
  });
  it("連不上、逾時、404、500 判 check-failed 並帶種類", async () => {
    const boom = async () => {
      throw new TypeError("fetch failed");
    };
    const slow = async () => {
      throw Object.assign(new Error("t"), { name: "TimeoutError" });
    };
    expect(await checkLive({ url: URL_OK, fetchImpl: boom })).toEqual({ state: "check-failed", kind: "network" });
    expect(await checkLive({ url: URL_OK, fetchImpl: slow })).toEqual({ state: "check-failed", kind: "timeout" });
    expect(await checkLive({ url: URL_OK, fetchImpl: async () => res(404) })).toEqual({ state: "check-failed", kind: "http", status: 404 });
    expect(await checkLive({ url: URL_OK, fetchImpl: async () => res(500) })).toEqual({ state: "check-failed", kind: "http", status: 500 });
  });
  it("沒有網址：check-failed url，不發請求", async () => {
    let n = 0;
    const r = await checkLive({ url: null, fetchImpl: async () => (n++, res(200, "x")) });
    expect(r).toEqual({ state: "check-failed", kind: "url" });
    expect(n).toBe(0);
  });
});

describe("runLiveCheck", () => {
  const remote = "https://github.com/o/factory-console-snapshot.git";
  function setup() {
    const stateDir = tmp();
    const lines = [];
    return { stateDir, lines, log: (m) => lines.push(m) };
  }

  it("沒有上一次而線上是空的：只寫空的，不寫恢復", async () => {
    const s = setup();
    const r = await runLiveCheck({ remote, ...s, fetchImpl: async () => res(200, "") });
    expect(r.state).toBe("blank");
    expect(s.lines).toEqual(["線上 index.html 是空的（0 位元組）"]);
    expect(readLive(s.stateDir)).toBe("blank");
  });

  it("blank → ok 寫恢復", async () => {
    const s = setup();
    writeFileSync(join(s.stateDir, "live.json"), JSON.stringify({ state: "blank" }));
    await runLiveCheck({ remote, ...s, fetchImpl: async () => res(200, "<html>") });
    expect(s.lines).toEqual(["線上已恢復"]);
    expect(readLive(s.stateDir)).toBe("ok");
  });

  it("ok → ok 不寫字", async () => {
    const s = setup();
    writeFileSync(join(s.stateDir, "live.json"), JSON.stringify({ state: "ok" }));
    await runLiveCheck({ remote, ...s, fetchImpl: async () => res(200, "<html>") });
    expect(s.lines).toEqual([]);
  });

  it("check-failed 後 live.json 不變，日誌只有種類與狀態碼", async () => {
    const s = setup();
    writeFileSync(join(s.stateDir, "live.json"), JSON.stringify({ state: "blank" }));
    const before = readFileSync(join(s.stateDir, "live.json"), "utf8");
    const r = await runLiveCheck({ remote, ...s, fetchImpl: async () => res(500, "SECRET-BODY") });
    expect(r).toEqual({ state: "check-failed", kind: "http", status: 500 });
    expect(readFileSync(join(s.stateDir, "live.json"), "utf8")).toBe(before);
    expect(s.lines).toEqual(["線上檢查失敗 http 500"]);
    expect(s.lines.join("")).not.toContain("SECRET-BODY");
  });

  it("沒有上一次又檢查失敗：不建 live.json", async () => {
    const s = setup();
    await runLiveCheck({ remote, ...s, fetchImpl: async () => { throw new TypeError("x"); } });
    expect(existsSync(join(s.stateDir, "live.json"))).toBe(false);
    expect(s.lines).toEqual(["線上檢查失敗 network"]);
  });

  it("live.json 壞掉當成沒有上一次", async () => {
    const s = setup();
    writeFileSync(join(s.stateDir, "live.json"), "{oops");
    await runLiveCheck({ remote, ...s, fetchImpl: async () => res(200, "<html>") });
    expect(s.lines).toEqual([]);
    expect(readLive(s.stateDir)).toBe("ok");
  });

  it("remote 推不出網址：check-failed url", async () => {
    const s = setup();
    const r = await runLiveCheck({ remote: "https://example.com/a/b.git", ...s, fetchImpl: async () => res(200, "x") });
    expect(r).toEqual({ state: "check-failed", kind: "url" });
  });
});

describe("liveFailed", () => {
  it("只有 blank 算失敗", () => {
    expect(liveFailed({ state: "blank" })).toBe(true);
    expect(liveFailed({ state: "ok" })).toBe(false);
    expect(liveFailed({ state: "check-failed", kind: "http" })).toBe(false);
    expect(liveFailed(undefined)).toBe(false);
  });
});
