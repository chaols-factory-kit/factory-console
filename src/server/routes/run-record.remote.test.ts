import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { RunRecordResult } from "../../shared/run-record.ts";
import type { RoundAtResult } from "../../shared/run-position.ts";
import { createApp } from "../app.ts";
import type { DockerRun } from "../docker/docker.ts";
import { clearFsCache } from "../local/fs-cache.ts";

// 在輔機跑的那一輪照樣是正在跑（specs/multi-machine design 第 6 節 Boundary 5）。

const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const KEY = "20260101-100000-fac-verify";
const STEM = `${KEY}-7`;
const LATER = "20260101-110000-fac-verify-7";
const EVENTS = `${JSON.stringify({ type: "init", model: "m-1" })}\n`;
const REMOTE = { skill: "fac-verify", started: "2026-01-01T10:00:00Z", machine: "zz-host", remote_id: "zz-run-1" };

const dirs: string[] = [];
afterEach(() => {
  clearFsCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

// running：字串照寫（壞檔）；undefined 是沒有那個檔案。
function make(running: unknown, files: Record<string, string> = { [`${STEM}.jsonl`]: EVENTS }) {
  const root = mkdtempSync(join(tmpdir(), "run-record-remote-"));
  dirs.push(root);
  const runsDir = join(root, "runs");
  const traceDir = join(root, "traces");
  mkdirSync(runsDir);
  mkdirSync(traceDir);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runsDir, name), body);
  const runningFile = join(root, "dispatch-running.json");
  if (running !== undefined) writeFileSync(runningFile, typeof running === "string" ? running : JSON.stringify(running));
  const calls: string[][] = [];
  const docker: DockerRun = async (args) => {
    calls.push([...args]);
    return { code: 0, stderr: "", stdout: "" };
  };
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    runs: { runsDir, traceDir },
    standing: { runningFile, traceDir },
    docker,
  });
  const get = async <T,>(path: string): Promise<T> => {
    const res = await app.request(path, { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    return (await res.json()) as T;
  };
  const alive = async (n = 1): Promise<string> => {
    const body = await get<RunRecordResult>(`/api/tasks/7/runs/${n}/record`);
    return body.status === "ok" ? body.record.alive : body.status;
  };
  return { get, alive, calls };
}

describe("在輔機跑的那一輪", () => {
  it("alive 是 running，不問 Docker", async () => {
    const m = make({ "7": REMOTE });
    expect(await m.alive()).toBe("running");
    expect(m.calls).toEqual([]);
  });

  it("指定一輪的那一條路由一樣", async () => {
    const m = make({ "7": REMOTE });
    const body = await m.get<RoundAtResult>(`/api/tasks/7/rounds/${KEY}`);
    expect(body.status === "ok" ? body.record.alive : body.status).toBe("running");
    expect(m.calls).toEqual([]);
  });

  it("還沒有任何紀錄也不問 Docker", async () => {
    const m = make({ "7": REMOTE }, { [`${STEM}.jsonl`]: "" });
    expect(await m.alive()).toBe("no-record");
    expect(m.calls).toEqual([]);
  });

  it.each([
    ["缺 remote_id", { "7": { ...REMOTE, remote_id: undefined } }],
    ["缺 machine（在主機）", { "7": { skill: "fac-verify", started: REMOTE.started } }],
    ["skill 不一樣", { "7": { ...REMOTE, skill: "fac-review" } }],
    ["別的任務在輔機", { "8": REMOTE }],
    ["檔案不存在", undefined],
    ["檔案不是 JSON", "{zz"],
    ["檔案不是物件", "[1]"],
    ["那一筆不是物件", { "7": null }],
  ])("%s：照舊問 Docker", async (_name, running) => {
    const m = make(running);
    expect(await m.alive()).toBe("gone");
    expect(m.calls.length).toBeGreaterThan(0);
  });

  it("不是那一站最新的一輪：照舊是做完，最新那一輪才是正在跑", async () => {
    const m = make({ "7": REMOTE }, { [`${STEM}.jsonl`]: EVENTS, [`${LATER}.jsonl`]: EVENTS });
    expect(await m.alive(1)).toBe("gone");
    expect(await m.alive(2)).toBe("running");
    expect(m.calls).toEqual([]);
  });
});
