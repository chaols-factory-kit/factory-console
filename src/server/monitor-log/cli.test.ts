import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readTextCached } from "../local/fs-cache.ts";
import { runCli } from "./cli.ts";

// 照舊讀真的檔案，只是數得到讀了幾次。
vi.mock("../local/fs-cache.ts", async (original) => {
  const actual = await original<typeof import("../local/fs-cache.ts")>();
  return { ...actual, readTextCached: vi.fn(actual.readTextCached) };
});

const NOW = Date.parse("2026-12-08T00:00:00.000Z");

function tmpLog(lines: unknown[]): string {
  const dir = mkdtempSync(join(tmpdir(), "mcli-"));
  const file = join(dir, "console.jsonl");
  writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
  return file;
}

function run(argv: string[], file: string) {
  return runCli(argv, { file, now: () => NOW });
}

describe("runCli", () => {
  it("errors：輸出一份能 JSON.parse 的 JSON，退出碼 0", () => {
    const file = tmpLog([{ t: "2026-12-07T12:00:00.000Z", path: "/a", status: 500, kind: "TypeError" }]);
    const r = run(["errors"], file);
    expect(r.code).toBe(0);
    const out = JSON.parse(r.out) as Record<string, unknown>;
    expect(out).toMatchObject({ source: "errors", server_errors: 1, exceptions: 1, by_kind: { TypeError: 1 } });
  });

  it("errors：5xx 依路徑與狀態碼分組，各自加總等於 server_errors", () => {
    const file = tmpLog([
      { t: "2026-12-07T12:00:00.000Z", path: "/api/tasks/:id", status: 500, kind: "TypeError" },
      { t: "2026-12-07T12:01:00.000Z", path: "/api/tasks/:id", status: 502, kind: "" },
      { t: "2026-12-07T12:02:00.000Z", path: "/api/prs", status: 500, kind: "" },
      { t: "2026-12-07T12:03:00.000Z", path: "/api/prs", status: 200, kind: "" },
    ]);
    const r = run(["errors"], file);
    expect(r.code).toBe(0);
    const out = JSON.parse(r.out) as {
      server_errors: number;
      exceptions: number;
      by_kind: Record<string, number>;
      by_route: Record<string, number>;
      by_status: Record<string, number>;
    };
    expect(out.by_route).toBeDefined();
    expect(out.by_status).toBeDefined();
    expect(out.by_route).toEqual({ "/api/tasks/:id": 2, "/api/prs": 1 });
    expect(out.by_status).toEqual({ "500": 2, "502": 1 });
    const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
    expect(sum(out.by_route)).toBe(out.server_errors);
    expect(sum(out.by_status)).toBe(out.server_errors);
    for (const key of Object.keys(out.by_route)) {
      expect(key).not.toMatch(/\d{2,}|\?/);
    }
    expect(out.server_errors).toBe(3);
    expect(out.exceptions).toBe(1);
    expect(out.by_kind).toEqual({ TypeError: 1 });
  });

  it("traffic：輸出各樣板次數", () => {
    const file = tmpLog([{ t: "2026-12-07T12:00:00.000Z", path: "/a", status: 200, kind: "" }]);
    const r = run(["traffic"], file);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ source: "traffic", by_route: { "/a": 1 } });
  });

  it("traffic：次數與兩個用時欄位一次算完，日誌只讀一次", () => {
    const file = tmpLog([
      { t: "2026-12-07T12:00:00.000Z", path: "/a", status: 200, kind: "", ms: 8 },
      { t: "2026-12-07T12:00:00.000Z", path: "/api/load#用時", status: 200, kind: "", queue_ms: 1, assemble_ms: 2 },
    ]);
    vi.mocked(readTextCached).mockClear();
    const out = JSON.parse(run(["traffic"], file).out) as Record<string, unknown>;
    expect(out).toMatchObject({ latency_by_route: { "/a": { median_ms: 8 } }, load_timing: { median_ms: 3 } });
    expect(readTextCached).toHaveBeenCalledTimes(1);
  });

  it("日誌不存在時退出碼 0，log 是 missing", () => {
    const file = join(mkdtempSync(join(tmpdir(), "mcli-")), "none.jsonl");
    const r = run(["errors"], file);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ log: "missing", server_errors: 0 });
  });

  it("--since 沒給時窗是 24 小時，until 是現在", () => {
    const file = tmpLog([
      { t: "2026-12-07T00:00:01.000Z", path: "/in", status: 200, kind: "" },
      { t: "2026-12-06T23:59:59.000Z", path: "/out", status: 200, kind: "" },
    ]);
    const out = JSON.parse(run(["traffic"], file).out) as { since: string; until: string; by_route: unknown };
    expect(out.since).toBe("2026-12-07T00:00:00.000Z");
    expect(out.until).toBe("2026-12-08T00:00:00.000Z");
    expect(out.by_route).toEqual({ "/in": 1 });
  });

  it("--since 給了就用它", () => {
    const file = tmpLog([{ t: "2026-12-06T23:59:59.000Z", path: "/old", status: 200, kind: "" }]);
    const out = JSON.parse(run(["traffic", "--since", "2026-12-01T00:00:00Z"], file).out) as { by_route: unknown };
    expect(out.by_route).toEqual({ "/old": 1 });
  });

  it("錯的參數退出碼 2，輸出 { error }", () => {
    const file = tmpLog([]);
    for (const argv of [
      [],
      ["nope"],
      ["errors", "--since"],
      ["errors", "--since", "not-a-date"],
      ["errors", "--since", "2026-12-09T00:00:00Z"],
      ["errors", "--bogus"],
    ]) {
      const r = run(argv, file);
      expect(r.code, argv.join(" ")).toBe(2);
      const out = JSON.parse(r.out) as Record<string, unknown>;
      expect(Object.keys(out)).toEqual(["error"]);
      expect(typeof out.error).toBe("string");
    }
  });

  it("讀檔遇到其他錯誤：退出碼 1，帶 source，不含系統錯誤的內文", () => {
    const dir = mkdtempSync(join(tmpdir(), "mcli-"));
    mkdirSync(join(dir, "d"));
    const r = run(["traffic"], join(dir, "d"));
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out) as { source: string; error: string };
    expect(out.source).toBe("traffic");
    expect(out.error).not.toMatch(/EISDIR|ENOENT|EACCES|\//);
  });
});

describe("不連網、不用憑證（靜態檢查）", () => {
  const FORBIDDEN = /from\s+"(?:octokit|node:http|node:https|node:net|[^"]*credential[^"]*)"/;

  function importsOf(file: string): string[] {
    return [...readFileSync(file, "utf8").matchAll(/from\s+"(\.[^"]+)"/g)].map((m) => resolve(dirname(file), m[1]!));
  }

  it("cli.ts 與它匯入的檔案（遞迴）都不匯入被禁的模組", () => {
    const seen = new Set<string>();
    const todo = [join(__dirname, "cli.ts")];
    while (todo.length > 0) {
      const f = todo.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      expect(readFileSync(f, "utf8"), f).not.toMatch(FORBIDDEN);
      todo.push(...importsOf(f));
    }
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe("建置後的命令", () => {
  const cli = join(__dirname, "..", "..", "..", "dist", "server", "monitor-log", "cli.js");
  // 沒建置就跳過；npm run build 之後這兩條會實際跑 node。
  it.skipIf(!existsSync(cli))("node 實際跑 errors 與 traffic 各得到一份合法 JSON", () => {
    for (const cmd of ["errors", "traffic"]) {
      const out = execFileSync("node", [cli, cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      expect(JSON.parse(out)).toMatchObject({ source: cmd });
    }
  });
});
