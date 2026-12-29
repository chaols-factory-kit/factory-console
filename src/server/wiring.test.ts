import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { buildReader } from "./main.ts";
import { createMonitorLogWriter } from "./monitor-log/writer.ts";
import type { OctokitLike } from "./source/github.ts";
import { cachePath } from "./source/disk-store.ts";
import { createQuotaTracker } from "./source/quota.ts";
import type { DiskStore } from "./source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");

function fakeOctokit(): { octokit: OctokitLike; sent: Record<string, unknown>[] } {
  const sent: Record<string, unknown>[] = [];
  return {
    sent,
    octokit: {
      async request(_route, params = {}) {
        sent.push(params);
        return { data: [], headers: { etag: "W/\"1\"" } } as { data: unknown };
      },
    },
  };
}

describe("讀取一次之後的本機日誌", () => {
  it("只含時間、路徑樣板、狀態碼、錯誤種類、花幾毫秒，不含任務內容或 ETag", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wiring-log-"));
    const file = join(dir, "console.jsonl");
    const built = buildReader({ source: "seed", seedDir: join(ROOT, "seed"), seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
    const app = createApp({
      port: 4870, repo: "a/b", source: "github", hasCredential: () => true, webRoot: "/x",
      reader: built.reader!,
      line: { table: loadDispatchTable(ROOT), account: null, dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      monitorLog: createMonitorLogWriter({ file, retentionDays: 30, now: () => Date.now() }),
    });
    const res = await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } });
    expect(res.status).toBe(200);
    const rows = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    expect(readFileSync(file, "utf8")).not.toMatch(/etag|W\/|title|body/i);
  });
});

describe("main 接線：buildReader", () => {
  it("github 模式組出來的是包過的：有快取控制，請求層帶 if-none-match", async () => {
    const { octokit, sent } = fakeOctokit();
    const built = buildReader({
      source: "github",
      seedDir: join(ROOT, "seed"),
      seedDelayMs: 0,
      octokit,
      owner: "a",
      repo: "b",
      now: () => 0,
    });
    await built.reader!.listTasks();
    await built.reader!.listTasks();
    const headers = sent[1]?.headers as Record<string, string> | undefined;
    expect(headers?.["if-none-match"]).toBe('W/"1"');
  });

  it("額度記錄在請求層裡面：304 的錯誤標頭也記到，讀取照常成功", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    let n = 0;
    const octokit: OctokitLike = {
      async request() {
        n++;
        if (n === 1) {
          return { data: [], headers: { etag: 'W/"1"', "x-ratelimit-remaining": "4000", "x-ratelimit-reset": reset } } as { data: unknown };
        }
        throw Object.assign(new Error("Not Modified"), {
          status: 304,
          response: { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } },
        });
      },
    };
    const quota = createQuotaTracker(() => Date.now());
    const built = buildReader({ source: "github", seedDir: join(ROOT, "seed"), seedDelayMs: 0, octokit, owner: "a", repo: "b", now: () => 0, quota });
    await built.reader!.listTasks();
    expect(quota.current()).toBeNull();
    await built.reader!.listTasks();
    expect(quota.current()?.state).toBe("out");
  });

  it("seed 模式不接磁碟存放：給了也不讀不寫；github 模式會讀回", async () => {
    let loads = 0;
    let saves = 0;
    const store: DiskStore = {
      repo: "a/b",
      async load() {
        loads++;
        return undefined;
      },
      async save() {
        saves++;
      },
    };
    const seed = buildReader({ source: "seed", seedDir: join(ROOT, "seed"), seedDelayMs: 0, owner: "a", repo: "b", now: () => 0, store });
    await seed.reader!.listTasks();
    expect(loads).toBe(0);
    expect(saves).toBe(0);
    const { octokit } = fakeOctokit();
    const gh = buildReader({ source: "github", seedDir: join(ROOT, "seed"), seedDelayMs: 0, octokit, owner: "a", repo: "b", now: () => 0, store });
    await gh.reader!.listTasks();
    expect(loads).toBe(1);
  });

  it("快取檔路徑在家目錄的 .local/share/factory-console/cache 底下，不在 release 目錄", () => {
    const home = "/home/someone";
    const p = cachePath(home, "o", "r");
    expect(p).toBe(`${home}/.local/share/factory-console/cache/o__r.json`);
    expect(p.startsWith(ROOT)).toBe(false);
  });

  it("seed 模式兩層都不包", () => {
    const built = buildReader({ source: "seed", seedDir: join(ROOT, "seed"), seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
    expect("cache" in built).toBe(false);
  });
});
