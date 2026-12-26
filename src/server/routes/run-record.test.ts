import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunRecordResult } from "../../shared/run-record.ts";
import { createApp, type AppOptions } from "../app.ts";
import type { DockerRun } from "../docker/docker.ts";
import { clearFsCache } from "../local/fs-cache.ts";
import { defaultReadTail, type ReadTail } from "../runs/run-logs.ts";

const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const STEM = "20260101-100000-fac-implement-7";
const ID = "a".repeat(64);
const SEED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "seed");

const dirs: string[] = [];
afterEach(() => {
  clearFsCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const j = (...evs: object[]) => evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
const EVENTS = j(
  { type: "init", model: "m-1" },
  { type: "tool_use", id: "a", name: "Bash", input: { command: "ls" } },
  { type: "tool_result", id: "a", is_error: false },
  { type: "turn", usage: { input_tokens: 10, output_tokens: 20 } },
  { type: "result", subtype: "success", is_error: false, total_cost_usd: 0.5, duration_ms: 1000, result: "完成" },
);

function factory(files: Record<string, string>): { runs: string; traces: string } {
  const root = mkdtempSync(join(tmpdir(), "run-record-route-"));
  dirs.push(root);
  const runs = join(root, "runs");
  const traces = join(root, "traces");
  mkdirSync(runs);
  mkdirSync(traces);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runs, name), body);
  return { runs, traces };
}

// 假的 Docker：記下每一組參數。容器是這一輪的，在跑。
function fakeDocker(opts: { running?: boolean; absent?: boolean } = {}): { run: DockerRun; calls: string[][] } {
  const calls: string[][] = [];
  const run: DockerRun = async (args) => {
    calls.push([...args]);
    if (args[0] === "ps") return { code: 0, stderr: "", stdout: opts.absent ? "" : `${ID}\n` };
    if (args[0] === "inspect") {
      return {
        code: 0,
        stderr: "",
        stdout: JSON.stringify([
          {
            Id: ID,
            Config: { Labels: { "fac.task": "7", "fac.skill": "fac-implement" } },
            State: { Status: opts.running === false ? "exited" : "running", StartedAt: "2026-01-02T12:00:00Z" },
          },
        ]),
      };
    }
    if (args[0] === "logs") return { code: 0, stderr: "", stdout: "2026-01-02T12:00:01.000000000Z 容器的一行\n" };
    return { code: 1, stderr: "不該下這個", stdout: "" };
  };
  return { run, calls };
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

// 每個檔案開幾次。
function countingTail(): { tail: ReadTail; opens: Map<string, number> } {
  const opens = new Map<string, number>();
  const tail: ReadTail = (path, max) => {
    opens.set(path, (opens.get(path) ?? 0) + 1);
    return defaultReadTail(path, max);
  };
  return { tail, opens };
}

describe("GET /api/tasks/:number/runs/:n/record", () => {
  it("回合成紀錄；no-store；alive 來自 Docker", async () => {
    const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS, [`${STEM}.log`]: "10:00:00  hi\n" });
    const d = fakeDocker();
    const res = await get(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run }), "/api/tasks/7/runs/1/record");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as RunRecordResult;
    expect(body.status).toBe("ok");
    if (body.status === "ok") {
      expect(body.record).toMatchObject({ station: "實作", source: "files", alive: "running" });
      expect(body.record.steps).toHaveLength(1);
    }
  });

  it("編號不合法回 400", async () => {
    const app = make();
    for (const p of ["/api/tasks/x/runs/1/record", "/api/tasks/7/runs/x/record", "/api/tasks/7/runs/0/record", "/api/tasks/7/runs/-1/record", "/api/tasks/99999999999999999999/runs/1/record"]) {
      expect((await get(app, p)).status).toBe(400);
    }
  });

  it("沒有這一輪回 404「沒有這一輪」，而且不問 Docker", async () => {
    const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS });
    const d = fakeDocker();
    const app = make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run });
    const res = await get(app, "/api/tasks/7/runs/2/record");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("沒有這一輪");
    expect((await get(app, "/api/tasks/8/runs/1/record")).status).toBe(404);
    expect(d.calls).toEqual([]);
  });

  it("沒有設定目錄：404；任務沒有任何輪時 /runs 仍回空清單", async () => {
    const app = make();
    expect((await get(app, "/api/tasks/7/runs/1/record")).status).toBe(404);
    expect(await (await get(app, "/api/tasks/7/runs")).json()).toEqual({ status: "ok", runs: [], more: false });
    const { runs, traces } = factory({});
    const app2 = make({ runs: { runsDir: runs, traceDir: traces }, docker: fakeDocker().run });
    expect(await (await get(app2, "/api/tasks/7/runs")).json()).toEqual({ status: "ok", runs: [], more: false });
  });

  it("只有 GET", async () => {
    const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS });
    const app = make({ runs: { runsDir: runs, traceDir: traces }, docker: fakeDocker().run });
    for (const m of ["POST", "PUT", "DELETE", "PATCH"]) {
      expect((await get(app, "/api/tasks/7/runs/1/record", m)).status).not.toBe(200);
    }
  });

  it("Docker 連不上：alive 是 unknown，紀錄照回", async () => {
    const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS, [`${STEM}.log`]: "x\n" });
    const docker: DockerRun = async () => {
      throw new Error("down");
    };
    const body = (await (await get(make({ runs: { runsDir: runs, traceDir: traces }, docker }), "/api/tasks/7/runs/1/record")).json()) as RunRecordResult;
    expect(body.status === "ok" && body.record.alive).toBe("unknown");
  });

  describe("同一站後面已經有新的一輪", () => {
    const NEXT = "20260102-120000-fac-implement-7";
    // 第 2 輪跑著：有一筆中途的 result，後面還在做。
    const NEXT_EVENTS = j(
      { type: "init", model: "m-1" },
      { type: "result", subtype: "success", is_error: false, result: "等一下" },
      { type: "tool_use", id: "b", name: "Bash", input: { command: "ls" } },
    );
    const record = async (app: ReturnType<typeof make>, n: number) =>
      (await (await get(app, `/api/tasks/7/runs/${n}/record`)).json()) as RunRecordResult;

    it("第 1 輪做完、第 2 輪正在跑：打開第 1 輪照舊有成功與最後說的話，不問 Docker", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS, [`${NEXT}.jsonl`]: NEXT_EVENTS });
      const d = fakeDocker();
      const app = make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run });
      const first = await record(app, 1);
      expect(first.status === "ok" && first.record).toMatchObject({ alive: "gone", outcome: "success", summary: "完成" });
      expect(d.calls).toEqual([]);
      const second = await record(app, 2);
      expect(second.status === "ok" && second.record).toMatchObject({ alive: "running", outcome: null, summary: null });
    });

    it("第 1 輪的兩個檔案都空：不拿第 2 輪容器的 log", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: "", [`${STEM}.log`]: "", [`${NEXT}.jsonl`]: NEXT_EVENTS });
      const d = fakeDocker();
      const first = await record(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run }), 1);
      expect(first.status).toBe("no-record");
      expect(d.calls).toEqual([]);
    });

    it("後面那一輪是別站的：這一輪照舊問 Docker", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS, ["20260102-120000-fac-review-7.jsonl"]: NEXT_EVENTS });
      const d = fakeDocker();
      const first = await record(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run }), 1);
      expect(first.status === "ok" && first.record.alive).toBe("running");
      expect(d.calls.map((a) => a[0])).toEqual(["ps", "inspect"]);
    });
  });

  describe("請求預算", () => {
    it("兩個檔案有內容：各開一次，ps+inspect 一組，沒有 logs", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: EVENTS, [`${STEM}.log`]: "10:00:00  hi\n" });
      const d = fakeDocker();
      const c = countingTail();
      const res = await get(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run, readRunTail: c.tail }), "/api/tasks/7/runs/1/record");
      expect(res.status).toBe(200);
      expect(c.opens.get(join(runs, `${STEM}.jsonl`))).toBe(1);
      expect(c.opens.get(join(runs, `${STEM}.log`))).toBe(1);
      expect(d.calls.map((a) => a[0])).toEqual(["ps", "inspect"]);
    });

    it("兩個檔案都空而且有容器：多一次 logs，檔案仍各開一次，回 Docker 退路", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: "", [`${STEM}.log`]: "" });
      const d = fakeDocker({ running: false });
      const c = countingTail();
      const body = (await (
        await get(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run, readRunTail: c.tail }), "/api/tasks/7/runs/1/record")
      ).json()) as RunRecordResult;
      expect(c.opens.get(join(runs, `${STEM}.jsonl`))).toBe(1);
      expect(c.opens.get(join(runs, `${STEM}.log`))).toBe(1);
      expect(d.calls.map((a) => a[0])).toEqual(["ps", "inspect", "logs"]);
      expect(body.status === "ok" && body.record.source).toBe("docker");
      expect(body.status === "ok" && body.record.alive).toBe("gone");
    });

    it("兩個檔案都空而且沒有容器：no-record，不下 logs", async () => {
      const { runs, traces } = factory({ [`${STEM}.jsonl`]: "", [`${STEM}.log`]: "" });
      const d = fakeDocker({ absent: true });
      const body = (await (await get(make({ runs: { runsDir: runs, traceDir: traces }, docker: d.run }), "/api/tasks/7/runs/1/record")).json()) as RunRecordResult;
      expect(body.status).toBe("no-record");
      expect(d.calls.map((a) => a[0])).toEqual(["ps"]);
    });
  });

  describe("seed 模式", () => {
    const seedApp = (docker: DockerRun) => make({ source: "seed", seedDir: SEED, docker });
    // 從 seed/run-records/ 列出來比，不寫死筆數。
    const stems = [...new Set(readdirSync(join(SEED, "run-records")).filter((f) => /\.(jsonl|log)$/.test(f)).map((f) => f.replace(/\.(jsonl|log)$/, "")))];

    it("seed/run-records/ 的每一輪都回 RunRecordResult 的形狀，Docker 一次都沒被叫", async () => {
      const docker = vi.fn<DockerRun>();
      const app = seedApp(docker);
      const index = JSON.parse(
        (await import("node:fs")).readFileSync(join(SEED, "run-logs", "index.json"), "utf8"),
      ) as Record<string, { file: string }[]>;
      const seen: Record<string, RunRecordResult> = {};
      for (const [task, list] of Object.entries(index)) {
        for (const [i, r] of list.entries()) {
          if (!stems.includes(r.file)) continue;
          const res = await get(app, `/api/tasks/${task}/runs/${i + 1}/record`);
          expect(res.status).toBe(200);
          const body = (await res.json()) as RunRecordResult;
          expect(["ok", "no-record", "unreadable"]).toContain(body.status);
          seen[r.file] = body;
        }
      }
      expect(Object.keys(seen).sort()).toEqual([...stems].sort());
      expect(docker).not.toHaveBeenCalled();
      // 正在跑的那一輪 alive 是 running。
      const alive = Object.values(seen).map((b) => (b.status === "ok" ? b.record.alive : null));
      expect(alive).toContain("running");
      // 兩個檔案都空的那一輪走 Docker 退路。
      expect(Object.values(seen).some((b) => b.status === "ok" && b.record.source === "docker" && (b.record.docker_lines?.length ?? 0) > 0)).toBe(true);
    });

    it("沒有這一輪回 404；編號不合法回 400", async () => {
      const docker = vi.fn<DockerRun>();
      const app = seedApp(docker);
      expect((await get(app, "/api/tasks/112/runs/99/record")).status).toBe(404);
      expect((await get(app, "/api/tasks/99999/runs/1/record")).status).toBe(404);
      expect((await get(app, "/api/tasks/112/runs/x/record")).status).toBe(400);
      expect(docker).not.toHaveBeenCalled();
    });
  });
});
