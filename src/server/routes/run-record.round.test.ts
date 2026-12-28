import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoundAtResult } from "../../shared/run-position.ts";
import type { RunRecordResult } from "../../shared/run-record.ts";
import { createApp, type AppOptions } from "../app.ts";
import type { DockerRun } from "../docker/docker.ts";
import { clearFsCache } from "../local/fs-cache.ts";
import { readTraceLite } from "../local/traces.ts";
import { createTypicalCache, type ReadLite } from "../local/typical-cache.ts";
import { defaultReadTail, type ReadTail } from "../runs/run-logs.ts";

const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const KEY = "20260101-100000-fac-implement";
const STEM = `${KEY}-7`;
const PATH = `/api/tasks/7/rounds/${KEY}`;
const ID = "a".repeat(64);
const SEED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "seed");
const TOKEN = `ghp_${"A1".repeat(18)}`;

const dirs: string[] = [];
afterEach(() => {
  clearFsCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const j = (...evs: object[]) => evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
const events = (o: { command?: string; result?: string } = {}) =>
  j(
    { type: "init", model: "m-1" },
    { type: "tool_use", id: "a", name: "Bash", input: { command: o.command ?? "ls" } },
    { type: "tool_result", id: "a", is_error: false },
    { type: "turn", usage: { input_tokens: 10, output_tokens: 20 } },
    { type: "result", subtype: "success", is_error: false, total_cost_usd: 0.5, duration_ms: 1000, result: o.result ?? "完成" },
  );

// 一個動作紀錄檔：一個根 span。ms 給 null 就沒有結束時間。
function traceDoc(o: { id: string; task?: number; skill?: string; ms: number | null; tokens?: number }) {
  const start = 1_767_225_600_000n * 1_000_000n;
  const attrs: { key: string; value: object }[] = [
    { key: "fac.task", value: { intValue: String(o.task ?? 1) } },
    { key: "fac.skill", value: { stringValue: o.skill ?? "fac-implement" } },
  ];
  if (o.tokens !== undefined) attrs.push({ key: "llm.token_count.total", value: { intValue: String(o.tokens) } });
  const span = {
    spanId: o.id,
    startTimeUnixNano: start.toString(),
    ...(o.ms === null ? {} : { endTimeUnixNano: (start + BigInt(o.ms) * 1_000_000n).toString() }),
    attributes: attrs,
  };
  return JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [span] }] }] });
}

function factory(files: Record<string, string>, traceFiles: Record<string, string> = {}): { runsDir: string; traceDir: string } {
  const root = mkdtempSync(join(tmpdir(), "round-route-"));
  dirs.push(root);
  const runsDir = join(root, "runs");
  const traceDir = join(root, "traces");
  mkdirSync(runsDir);
  mkdirSync(traceDir);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runsDir, name), body);
  for (const [name, body] of Object.entries(traceFiles)) writeFileSync(join(traceDir, name), body);
  return { runsDir, traceDir };
}

function fakeDocker(state: "running" | "absent"): { run: DockerRun; calls: string[][] } {
  const calls: string[][] = [];
  const run: DockerRun = async (args) => {
    calls.push([...args]);
    if (args[0] === "ps") return { code: 0, stderr: "", stdout: state === "absent" ? "" : `${ID}\n` };
    if (args[0] === "inspect") {
      return {
        code: 0,
        stderr: "",
        stdout: JSON.stringify([
          {
            Id: ID,
            Config: { Labels: { "fac.task": "7", "fac.skill": "fac-implement" } },
            State: { Status: "running", StartedAt: "2026-01-02T12:00:00Z" },
          },
        ]),
      };
    }
    return { code: 0, stderr: "", stdout: "2026-01-02T12:00:01.000000000Z 容器的一行\n" };
  };
  return { run, calls };
}

function make(extra: Partial<AppOptions> = {}) {
  return createApp({ port: PORT, repo: "a/b", source: "github", hasCredential: () => false, webRoot: "/nonexistent", ...extra });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

async function round(app: ReturnType<typeof make>, path = PATH): Promise<RoundAtResult> {
  const res = await get(app, path);
  expect(res.status).toBe(200);
  return (await res.json()) as RoundAtResult;
}

async function okRound(app: ReturnType<typeof make>, path = PATH) {
  const body = await round(app, path);
  if (body.status !== "ok") throw new Error(`要 ok，拿到 ${JSON.stringify(body)}`);
  return body;
}

const appOf = (runs: { runsDir: string; traceDir: string }, extra: Partial<AppOptions> = {}) =>
  make({ runs, docker: fakeDocker("absent").run, ...extra });

describe("GET /api/tasks/:number/rounds/:key 的邊界條件", () => {
  it("任務編號或 key 不合寫法回 400", async () => {
    const app = make();
    for (const p of [
      `/api/tasks/x/rounds/${KEY}`,
      `/api/tasks/99999999999999999999/rounds/${KEY}`,
      "/api/tasks/7/rounds/1",
      "/api/tasks/7/rounds/20260101-100000-implement",
      "/api/tasks/7/rounds/20260101-100000-fac-Implement",
      "/api/tasks/7/rounds/..%2F..%2Fetc",
    ]) {
      expect((await get(app, p)).status, p).toBe(400);
    }
  });

  it("key 的 skill 對不到站回 400", async () => {
    expect((await get(make(), "/api/tasks/7/rounds/20260101-100000-fac-nothing")).status).toBe(400);
  });

  it("清單裡沒有這個檔名是 gone", async () => {
    const dirs = factory({ [`${KEY}-8.jsonl`]: events(), [`20260101-110000-fac-implement-7.jsonl`]: events() });
    expect(await round(appOf(dirs))).toEqual({ status: "gone", station: "實作", started_at: new Date(2026, 0, 1, 10).toISOString() });
  });

  it("整個目錄不在是 gone", async () => {
    const dirs = factory({});
    rmSync(dirs.runsDir, { recursive: true });
    expect((await round(appOf(dirs))).status).toBe("gone");
  });

  it("兩個檔都沒有內容、沒有讀檔錯誤、沒在跑是 gone", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: "", [`${STEM}.log`]: " \n" });
    const d = fakeDocker("absent");
    expect((await round(appOf(dirs, { docker: d.run }))).status).toBe("gone");
  });

  it("不走 Docker 退路：兩個檔都沒有內容就不向 Docker 拿 log", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: "" });
    const d = fakeDocker("running");
    await round(appOf(dirs, { docker: d.run }));
    expect(d.calls.map((c) => c[0])).not.toContain("logs");
  });

  it("兩個檔都沒有內容而還在跑是 ok，steps 是空的", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: "" });
    const body = await okRound(appOf(dirs, { docker: fakeDocker("running").run }));
    expect(body.record).toMatchObject({ station: "實作", alive: "running", steps: [], said: [], summary: null, docker_lines: null });
    expect(body).toMatchObject({ cut: false, duration_ms: null });
  });

  it("目錄讀失敗是 unreadable，帶原因", async () => {
    const dirs = factory({});
    rmSync(dirs.runsDir, { recursive: true });
    writeFileSync(dirs.runsDir, "不是目錄");
    expect(await round(appOf(dirs))).toMatchObject({ status: "unreadable", reason: "讀不到 .factory/runs/", station: "實作" });
  });

  it.each([".jsonl", ".log"])("%s 讀失敗是 unreadable，帶原因", async (ext) => {
    const dirs = factory({ [`${STEM}.jsonl`]: events(), [`${STEM}.log`]: "hi\n" });
    const tail: ReadTail = (path, max) => {
      if (path.endsWith(ext)) throw Object.assign(new Error("no"), { code: "EACCES" });
      return defaultReadTail(path, max);
    };
    expect(await round(appOf(dirs, { readRunTail: tail }))).toMatchObject({ status: "unreadable", reason: "沒有讀取權限" });
  });
});

describe("GET /api/tasks/:number/rounds/:key 的內容", () => {
  it("回這一輪的紀錄，no-store", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events() });
    const app = appOf(dirs);
    expect((await get(app, PATH)).headers.get("Cache-Control")).toBe("no-store");
    const body = await okRound(app);
    expect(body).toMatchObject({ station: "實作", cut: false });
    expect(body.record.summary).toBe("完成");
    expect(body.record.steps[0]!.calls[0]!.name).toBe("Bash");
  });

  it("超過 4000 字的輸出與超過 300 字的指令完整回來；現有的路由照舊截斷", async () => {
    const result = "字".repeat(9000);
    const command = "c".repeat(5000);
    const dirs = factory({ [`${STEM}.jsonl`]: events({ result, command }) });
    const app = appOf(dirs);
    const body = await okRound(app);
    expect(body.record.summary).toBe(result);
    expect(body.record.steps[0]!.calls[0]!.input).toBe(JSON.stringify({ command }));
    const old = (await (await get(app, "/api/tasks/7/runs/1/record")).json()) as RunRecordResult;
    if (old.status !== "ok") throw new Error("要 ok");
    expect(old.record.summary).toBe(`${"字".repeat(4000)}…`);
    expect(old.record.steps[0]!.calls[0]!.input).toHaveLength(301);
  });

  it("指令最多 20000 字，最後的輸出最多 200000 字", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events({ result: "r".repeat(200_005), command: "c".repeat(20_005) }) });
    const body = await okRound(appOf(dirs));
    expect(body.record.summary).toBe(`${"r".repeat(200_000)}…`);
    expect(body.record.steps[0]!.calls[0]!.input).toHaveLength(20_001);
  });

  it("檔案超過 16 MiB 時 cut 是 true", async () => {
    const pad = `${JSON.stringify({ type: "pad", text: "x".repeat(16 * 1024 * 1024) })}\n`;
    const dirs = factory({ [`${STEM}.jsonl`]: pad + events() });
    const body = await okRound(appOf(dirs));
    expect(body.cut).toBe(true);
    expect(body.record.summary).toBe("完成");
  });

  it("超過現有路由的上限、不到 16 MiB 的檔整個讀進來", async () => {
    const pad = `${JSON.stringify({ type: "pad", text: "x".repeat(3 * 1024 * 1024) })}\n`;
    const dirs = factory({ [`${STEM}.jsonl`]: events() + pad });
    const body = await okRound(appOf(dirs));
    expect(body.cut).toBe(false);
    expect(body.record.steps[0]!.calls).toHaveLength(1);
  });

  it("憑證先遮再截，路徑拿掉", async () => {
    const command = `${"c".repeat(19_970)} ${TOKEN}`;
    const result = `看 /home/u/x/.worktrees/task-1/src/a.ts ${TOKEN}`;
    const dirs = factory({ [`${STEM}.jsonl`]: events({ command, result }) });
    const body = await okRound(appOf(dirs));
    const text = JSON.stringify(body);
    expect(text).not.toContain("ghp_");
    expect(body.record.summary).toBe("看 src/a.ts [已遮]");
  });

  it("刪掉較舊的檔再加新的檔，同一個 key 仍讀到同一輪", async () => {
    const dirs = factory({
      "20251231-090000-fac-implement-7.jsonl": events({ result: "舊的" }),
      [`${STEM}.jsonl`]: events({ result: "這一輪" }),
    });
    const app = appOf(dirs);
    expect((await okRound(app)).record.summary).toBe("這一輪");
    rmSync(join(dirs.runsDir, "20251231-090000-fac-implement-7.jsonl"));
    writeFileSync(join(dirs.runsDir, "20260102-090000-fac-implement-7.jsonl"), events({ result: "新的" }));
    expect((await okRound(app)).record.summary).toBe("這一輪");
  });

  it("一次請求 .jsonl 與 .log 各開一次", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events(), [`${STEM}.log`]: "hi\n" });
    const opens: string[] = [];
    const tail: ReadTail = (path, max) => {
      opens.push(path);
      return defaultReadTail(path, max);
    };
    await okRound(appOf(dirs, { readRunTail: tail, docker: fakeDocker("running").run }));
    expect(opens.sort()).toEqual([join(dirs.runsDir, `${STEM}.jsonl`), join(dirs.runsDir, `${STEM}.log`)]);
  });

  it("同一站後面有新的一輪就算沒在跑，不問 Docker", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events(), "20260102-090000-fac-implement-7.jsonl": events() });
    const d = fakeDocker("running");
    const body = await okRound(appOf(dirs, { docker: d.run }));
    expect(body.record.alive).toBe("gone");
    expect(d.calls).toEqual([]);
  });
});

describe("平常與這一輪的耗時", () => {
  const traces = (...list: Parameters<typeof traceDoc>[0][]) => Object.fromEntries(list.map((t) => [`${t.id}.json`, traceDoc(t)]));

  it("typical 是同一站所有任務、所有輪的中位數", async () => {
    const dirs = factory(
      { [`${STEM}.jsonl`]: events() },
      traces(
        { id: "a", task: 1, ms: 10_000, tokens: 100 },
        { id: "b", task: 1, ms: 20_000, tokens: 200 },
        { id: "c", task: 2, ms: 60_000, tokens: 900 },
        { id: "d", task: 3, ms: 999_000, tokens: 9999, skill: "fac-review" },
      ),
    );
    expect((await okRound(appOf(dirs))).typical).toEqual({ duration_ms: 20_000, tokens: 200 });
  });

  it("少於 3 輪回 null", async () => {
    const dirs = factory(
      { [`${STEM}.jsonl`]: events() },
      traces({ id: "a", ms: 10_000, tokens: 100 }, { id: "b", ms: 20_000, tokens: 200 }),
    );
    expect((await okRound(appOf(dirs))).typical).toEqual({ duration_ms: null, tokens: null });
  });

  it("這一輪的耗時取同名動作紀錄的根 span", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events() }, { [`${STEM}.json`]: traceDoc({ id: "r", task: 7, ms: 42_000 }) });
    expect((await okRound(appOf(dirs))).duration_ms).toBe(42_000);
  });

  it("沒有動作紀錄檔時取執行紀錄的總計", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events() });
    expect((await okRound(appOf(dirs))).duration_ms).toBe(1000);
  });

  it("有動作紀錄檔而量不出耗時是 null，不改用總計", async () => {
    const dirs = factory({ [`${STEM}.jsonl`]: events() }, { [`${STEM}.json`]: traceDoc({ id: "r", task: 7, ms: null }) });
    expect((await okRound(appOf(dirs))).duration_ms).toBeNull();
  });

  it("用傳進來的平常快取，快取沒變時讀 0 個動作紀錄檔", async () => {
    const dirs = factory(
      { [`${STEM}.jsonl`]: events() },
      traces({ id: "a", ms: 10_000 }, { id: "b", ms: 20_000 }, { id: "c", ms: 30_000 }),
    );
    let reads = 0;
    const read: ReadLite = (d, name) => {
      reads += 1;
      return readTraceLite(d, name);
    };
    const app = appOf(dirs, { standingCache: createTypicalCache(dirs.traceDir, read) });
    expect((await okRound(app)).typical.duration_ms).toBe(20_000);
    expect(reads).toBe(3);
    await okRound(app);
    expect(reads).toBe(3);
  });
});

describe("seed 模式", () => {
  const spy = () => vi.fn<DockerRun>(async () => ({ code: 0, stdout: "", stderr: "" }));
  const seedApp = (docker: DockerRun) => make({ source: "seed", seedDir: SEED, docker });

  it("照 index.json 找得到那一輪，不叫 Docker", async () => {
    const docker = spy();
    const body = await okRound(seedApp(docker), "/api/tasks/112/rounds/20261203-093000-fac-implement");
    expect(body).toMatchObject({ station: "實作", cut: false });
    expect(body.record.steps.length).toBeGreaterThan(0);
    expect(docker).not.toHaveBeenCalled();
  });

  it("還在跑與讀不到照 docker.json", async () => {
    const app = seedApp(spy());
    expect((await okRound(app, "/api/tasks/9704/rounds/20261204-115700-fac-implement")).record.alive).toBe("running");
    expect(await round(app, "/api/tasks/9703/rounds/20261204-110000-fac-implement")).toMatchObject({
      status: "unreadable",
      reason: "沒有讀取權限",
    });
  });

  it("清單裡沒有、或清單有而沒有紀錄檔，是 gone", async () => {
    const app = seedApp(spy());
    expect((await round(app, "/api/tasks/112/rounds/20200101-000000-fac-implement")).status).toBe("gone");
    expect((await round(app, "/api/tasks/9190/rounds/20261221-130000-fac-implement")).status).toBe("gone");
  });

  it("初始資料壞掉是 unreadable", async () => {
    const app = make({ source: "seed", seedDir: "/nonexistent", docker: spy() });
    expect(await round(app)).toMatchObject({ status: "unreadable", reason: "初始資料讀不到" });
  });
});
