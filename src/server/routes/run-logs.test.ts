import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type AppOptions } from "../app.ts";
import { clearFsCache } from "../local/fs-cache.ts";
import { defaultReadTail } from "../runs/run-logs.ts";

const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const STEM = "20260101-100000-fac-implement-7";

const dirs: string[] = [];
afterEach(() => {
  clearFsCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "run-route-"));
  dirs.push(d);
  return d;
}

function factory(): { runs: string; traces: string } {
  const root = tmp();
  const runs = join(root, "runs");
  const traces = join(root, "traces");
  mkdirSync(runs);
  mkdirSync(traces);
  writeFileSync(join(runs, `${STEM}.jsonl`), "{}");
  writeFileSync(join(runs, `${STEM}.log`), "10:00:00  hello\n");
  return { runs, traces };
}

function make(extra: Partial<AppOptions> = {}) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    ...extra,
  });
}

const get = (app: ReturnType<typeof make>, path: string, method = "GET") =>
  app.request(path, { method, headers: { Host: HOST } });

describe("GET /api/tasks/:number/runs", () => {
  it("回輪的清單；no-store；CSP 不動；沒有 reader 也註冊", async () => {
    const { runs, traces } = factory();
    const res = await get(make({ runs: { runsDir: runs, traceDir: traces } }), "/api/tasks/7/runs");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.runs[0]).toMatchObject({ n: 1, station: "實作", log: "saved" });
  });

  it("沒有設定目錄：空清單", async () => {
    const res = await get(make(), "/api/tasks/7/runs");
    expect(await res.json()).toEqual({ status: "ok", runs: [], more: false });
  });

  it("query 字串不影響結果", async () => {
    const { runs, traces } = factory();
    const app = make({ runs: { runsDir: runs, traceDir: traces } });
    const a = await (await get(app, "/api/tasks/7/runs")).json();
    const b = await (await get(app, "/api/tasks/7/runs?task=8&dir=/etc")).json();
    expect(b).toEqual(a);
  });

  it("只有 GET：其他方法不是 200", async () => {
    const { runs, traces } = factory();
    const app = make({ runs: { runsDir: runs, traceDir: traces } });
    for (const m of ["POST", "PUT", "DELETE", "PATCH"]) {
      expect((await get(app, "/api/tasks/7/runs", m)).status).not.toBe(200);
      expect((await get(app, "/api/tasks/7/runs/1/log", m)).status).not.toBe(200);
    }
  });
});

describe("GET /api/tasks/:number/runs/:n/log", () => {
  it("回 log", async () => {
    const { runs, traces } = factory();
    const res = await get(make({ runs: { runsDir: runs, traceDir: traces } }), "/api/tasks/7/runs/1/log");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.lines[0].text).toBe("10:00:00  hello");
  });

  it("沒有這一輪回 404", async () => {
    const { runs, traces } = factory();
    const res = await get(make({ runs: { runsDir: runs, traceDir: traces } }), "/api/tasks/7/runs/2/log");
    expect(res.status).toBe(404);
  });

  it("怪值一律 400 或 404，沒有任何讀檔", async () => {
    const { runs, traces } = factory();
    const readRunTail = vi.fn(defaultReadTail);
    const app = make({ runs: { runsDir: runs, traceDir: traces }, readRunTail });
    const weird = [
      "../",
      "..",
      "%2e%2e",
      "%2e%2e%2f",
      "-1",
      "1.5",
      "99999999999999999999999",
      "1e3",
      "%00",
      "",
    ];
    for (const w of weird) {
      for (const path of [`/api/tasks/${w}/runs/1/log`, `/api/tasks/7/runs/${w}/log`, `/api/tasks/${w}/runs`]) {
        const res = await get(app, path);
        expect([400, 404], path).toContain(res.status);
      }
    }
    expect((await get(app, "/api/tasks/7/runs/0/log")).status).toBe(400);
    expect(readRunTail).not.toHaveBeenCalled();
  });

  it("沒有送出 GitHub 事件，也不呼叫 GitHub", async () => {
    const { runs, traces } = factory();
    const onOctokitCall = vi.fn();
    const app = make({ runs: { runsDir: runs, traceDir: traces }, onOctokitCall });
    await get(app, "/api/tasks/7/runs");
    await get(app, "/api/tasks/7/runs/1/log");
    expect(onOctokitCall).not.toHaveBeenCalled();
  });

  it("一次請求只讀一個檔", async () => {
    const { runs, traces } = factory();
    const readRunTail = vi.fn(defaultReadTail);
    await get(make({ runs: { runsDir: runs, traceDir: traces }, readRunTail }), "/api/tasks/7/runs/1/log");
    expect(readRunTail).toHaveBeenCalledTimes(1);
  });
});

describe("seed 模式", () => {
  it("讀 seed/run-logs/，不碰 runs 目錄", async () => {
    const seedDir = tmp();
    mkdirSync(join(seedDir, "run-logs"));
    writeFileSync(
      join(seedDir, "run-logs", "index.json"),
      JSON.stringify({
        "7": [{ file: STEM, station: "實作", started_at: "2026-01-01T10:00:00.000Z", result: "success", log: "saved" }],
      }),
    );
    writeFileSync(join(seedDir, "run-logs", `${STEM}.log`), "seed line\n");
    const readRunTail = vi.fn(defaultReadTail);
    const app = make({
      source: "seed",
      seedDir,
      runs: { runsDir: join(seedDir, "no-such-dir"), traceDir: join(seedDir, "no-such-traces") },
      readRunTail,
    });
    const list = await (await get(app, "/api/tasks/7/runs")).json();
    expect(list.runs).toHaveLength(1);
    const log = await (await get(app, "/api/tasks/7/runs/1/log")).json();
    expect(log.lines[0].text).toBe("seed line");
  });
});
