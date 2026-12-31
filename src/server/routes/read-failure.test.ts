// 唯讀路由讀取失敗回 502 時，日誌那一行記得下是哪一種。整個 app 接日誌中介層，一條一條打。
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { READ_FAILURE_KINDS } from "../monitor-log/read-failure.ts";
import type { MonitorLogLine } from "../monitor-log/record.ts";
import { createCachedSource } from "../source/cached.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4874;
const table = loadDispatchTable(ROOT);

// 錯誤原文放網址、本機路徑與任務編號：日誌那一行不可以找到。
const SECRET = "https://api.github.com/repos/o/r/issues/98765 在 /home/owner/secret 讀 #98765 失敗";
const failure = () => Object.assign(new Error(SECRET), { name: "HttpError", status: 503, response: { headers: {} } });

const issue: IssueRef = { number: 1, title: "任務", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z" };

// 每一個讀取方法都記一筆；fail 那一個丟錯。
function setup(fail?: keyof ReadSource) {
  const calls: string[] = [];
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    listTasks: async () => [issue],
    listOpenTasks: async () => [issue],
    listPulls: async () => [],
    listSpecFiles: async () => [],
    getTimeline: async () => [],
    getTask: async () => ({ kind: "found", issue }),
    getRelations: async () => ({ parent: null, sub_issues: [], blocked_by: [], blocking: [] }),
    getPull: async () => undefined,
    getDiff: async () => "diff",
    listEvidence: async () => [],
    readEvidence: async () => undefined,
    readDesignFile: async () => ({ kind: "missing" }),
    listDesignDir: async () => ({ kind: "missing" }),
    getJobLog: async () => "",
    getMergeQueue: async () => ({ status: "ok", entries: [] }),
    listUpgradeRequests: async () => [],
    readDefaultBranchFile: async () => undefined,
  };
  const reader = Object.fromEntries(
    Object.entries(methods).map(([name, run]) => [
      name,
      async (...args: unknown[]) => {
        calls.push(name);
        if (name === fail) throw failure();
        return run(...args);
      },
    ]),
  ) as unknown as ReadSource;
  return { calls, ...appWith(reader) };
}

function appWith(reader: ReadSource) {
  const lines: MonitorLogLine[] = [];
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    annotatePort: 4875,
    reader,
    line: { table, account: "owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
    monitorLog: { write: (l) => void lines.push(l) },
  });
  const get = (path: string) => app.request(path, { headers: { Host: `127.0.0.1:${PORT}` } });
  return { get, lines };
}

const WITH_REASON = `讀取失敗：${SECRET}`;
// notifications.ts 的 scrub 會把原文裡像路徑的字換掉。
const SCRUBBED = "讀取失敗：http… 在 … 讀 #98765 失敗";

interface Case {
  url: string;
  // 日誌記的路徑樣板。
  path: string;
  fail: keyof ReadSource;
  body: string;
}

const CASES: Case[] = [
  { url: "/api/tasks", path: "/api/tasks", fail: "getTimeline", body: WITH_REASON },
  { url: "/api/relations", path: "/api/relations", fail: "listOpenTasks", body: WITH_REASON },
  { url: "/api/tasks/1", path: "/api/tasks/:number", fail: "getTimeline", body: WITH_REASON },
  { url: "/api/tasks/1/pull-detail", path: "/api/tasks/:number/pull-detail", fail: "listPulls", body: WITH_REASON },
  { url: "/api/specs", path: "/api/specs", fail: "listSpecFiles", body: WITH_REASON },
  { url: "/api/update-log", path: "/api/update-log", fail: "listSpecFiles", body: WITH_REASON },
  { url: "/api/specs/demo", path: "/api/specs/:feature", fail: "listSpecFiles", body: WITH_REASON },
  { url: "/api/specs/demo/plans", path: "/api/specs/:feature/plans", fail: "listSpecFiles", body: WITH_REASON },
  { url: "/api/design-file?path=docs/design/x/a.png", path: "/api/design-file", fail: "readDesignFile", body: "讀取失敗" },
  { url: "/api/design-dir?path=docs/design/x/", path: "/api/design-dir", fail: "listDesignDir", body: "讀取失敗" },
  { url: "/api/pulls/7/diff", path: "/api/pulls/:number/diff", fail: "getDiff", body: WITH_REASON },
  { url: "/api/pulls/7/evidence-index", path: "/api/pulls/:number/evidence-index", fail: "listEvidence", body: "讀取失敗：證據檔列表讀不到" },
  // 樣板帶 *，中介層照舊記成 (其他)。
  { url: "/api/pulls/7/evidence/shots/a.png", path: "(其他)", fail: "readEvidence", body: WITH_REASON },
  { url: "/api/poll", path: "/api/poll", fail: "listOpenTasks", body: WITH_REASON },
  { url: "/api/notifications?tab=count", path: "/api/notifications", fail: "listTasks", body: SCRUBBED },
  { url: "/api/notify-watch", path: "/api/notify-watch", fail: "listOpenTasks", body: SCRUBBED },
  { url: "/api/ci/jobs/9/failure", path: "/api/ci/jobs/:id/failure", fail: "getJobLog", body: "讀不到這個 job 的 log" },
];

const count = (list: string[], name: string) => list.filter((x) => x === name).length;

describe("唯讀路由讀取失敗的 502", () => {
  it("一共 17 條", () => {
    expect(CASES).toHaveLength(17);
    expect(new Set(CASES.map((c) => c.url)).size).toBe(17);
  });

  it.each(CASES)("$url：回應照舊，日誌一行記下種類", async ({ url, path, fail, body }) => {
    const ok = setup();
    await ok.get(url);
    expect(ok.lines.at(-1)!.kind).toBe("");

    const { get, lines, calls } = setup(fail);
    const res = await get(url);
    expect(res.status).toBe(502);
    expect(await res.text()).toBe(body);
    expect(lines).toHaveLength(1);
    const line = lines[0]!;
    expect(line).toMatchObject({ path, status: 502, kind: "GitHub 伺服器出錯" });
    expect(READ_FAILURE_KINDS).toContain(line.kind);
    expect(Object.keys(line).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    const whole = JSON.stringify(line);
    for (const piece of ["api.github.com", "/home/owner/secret", "98765"]) expect(whole).not.toContain(piece);
    // 讀取來源不因分類多被叫：失敗的那一個只叫一次，其他的不比沒失敗時多。
    expect(count(calls, fail)).toBe(1);
    for (const name of new Set(calls)) expect(count(calls, name), name).toBeLessThanOrEqual(count(ok.calls, name));
  });
});

describe("/api/specs 讀取失敗一次之後", () => {
  it("第一次回 502，下一次回 200", async () => {
    let reads = 0;
    const inner = {
      listSpecFiles: async () => {
        if (++reads === 1) throw failure();
        return [];
      },
    } as unknown as ReadSource;
    const { get, lines } = appWith(createCachedSource(inner, () => 0));
    const first = await get("/api/specs");
    expect(first.status).toBe(502);
    const second = await get("/api/specs");
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ specs: [] });
    expect(lines.map((l) => [l.status, l.kind])).toEqual([
      [502, "GitHub 伺服器出錯"],
      [200, ""],
    ]);
  });
});
