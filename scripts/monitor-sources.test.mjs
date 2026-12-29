// 監控站的兩條來源指令（任務 #3205）：直接跑原始碼，監控工人的權限不變寬。
// 指令一律用子程序跑，不在這裡 import：測試工具會自己轉譯，node 跑不起來的寫法也會過。
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");
const readJson = (file) => JSON.parse(readFileSync(join(ROOT, file), "utf8"));
const sources = readJson(".factory/factory.json").monitor.sources;
const command = (name) => sources.find((s) => s.name === name).command;

let dir;

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "monitor-sources-")));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("宣告的是那兩條原始碼指令", () => {
  expect(sources.map((s) => [s.name, s.command])).toEqual([
    ["errors", "node src/server/monitor-log/cli.ts errors"],
    ["traffic", "node src/server/monitor-log/cli.ts traffic"],
  ]);
});

describe("沒有 dist/ 也沒有 node_modules 的目錄", () => {
  const failedAt = new Date(Date.now() - 3_600_000).toISOString();
  const timedAt = new Date(Date.now() - 1_800_000).toISOString();
  let app;

  beforeAll(() => {
    app = join(dir, "app");
    mkdirSync(join(app, ".factory", "monitor"), { recursive: true });
    cpSync(join(ROOT, "src"), join(app, "src"), { recursive: true });
    copyFileSync(join(ROOT, "package.json"), join(app, "package.json"));
    writeFileSync(join(app, "console.config.json"), JSON.stringify({ local_path: app }));
    const lines = [
      { t: failedAt, path: "/api/load", status: 502, kind: "" },
      { t: timedAt, path: "/api/load#用時", status: 200, kind: "", queue_ms: 1, assemble_ms: 2 },
      { t: timedAt, path: "/api/poll", status: 200, kind: "", ms: 15 },
    ];
    writeFileSync(join(app, ".factory", "monitor", "console.jsonl"), lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
  });

  function run(name) {
    const [program, ...args] = command(name).split(" ");
    const out = execFileSync(program, args, {
      cwd: app,
      env: { PATH: process.env.PATH, CONSOLE_CONFIG: join(app, "console.config.json") },
      encoding: "utf8",
      stdio: "pipe",
    });
    return JSON.parse(out);
  }

  it("errors 跑得起來，帶三個時間欄位，用時行不算略過", () => {
    const out = run("errors");
    expect(out).toMatchObject({ source: "errors", log: "present", server_errors: 1, skipped_lines: 0 });
    expect(out.by_time).toEqual([expect.objectContaining({ count: 1, by_route: { "/api/load": 1 } })]);
    expect(out.first_5xx_at).toBe(failedAt);
    expect(out.last_5xx_at).toBe(failedAt);
  });

  it("traffic 跑得起來，用時行不算略過", () => {
    expect(run("traffic")).toMatchObject({ source: "traffic", log: "present", skipped_lines: 0, by_route: { "/api/load": 1 } });
  });

  it("traffic 帶每條路徑的用時，另外列 /api/load 的舊用時", () => {
    const out = run("traffic");
    // 沒有帶毫秒數的行的路徑（/api/load 那一行是舊的）不出現。
    expect(out.latency_by_route).toEqual({ "/api/poll": { median_ms: 15, max_ms: 15, count: 1 } });
    expect(out.load_timing).toEqual({ median_ms: 3, max_ms: 3, count: 1 });
  });
});

it("監控站的允許清單只比 tools.json 多那兩條完整指令", () => {
  // 照 run-worker-model.test.mjs 的做法：claude 換成假的，只把參數記下來。
  const main = join(dir, "main");
  mkdirSync(join(main, ".factory", "worker"), { recursive: true });
  execFileSync("git", ["-C", main, "init", "-q"], { stdio: "pipe" });
  for (const f of ["run-worker.sh", "tools.json"]) copyFileSync(join(ROOT, ".factory", f), join(main, ".factory", f));
  writeFileSync(join(main, ".factory", "factory.json"), "{}");
  writeFileSync(join(main, ".factory", "trace.py"), "");
  writeFileSync(join(main, ".factory", "worker", "stream-view.py"), "import sys\nsys.stdin.read()\n");
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "claude"), '#!/usr/bin/env bash\nprintf \'%s\\0\' "$@" > "$ARGS_FILE"\n', { mode: 0o755 });

  const argsFile = join(dir, "fac-monitor.args");
  execFileSync("bash", [join(main, ".factory", "run-worker.sh"), "fac-monitor", "1"], {
    cwd: main,
    env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}`, ARGS_FILE: argsFile },
    stdio: "pipe",
  });
  const args = readFileSync(argsFile, "utf8").split("\0");
  const from = args.indexOf("--allowedTools") + 1;
  const allowed = args.slice(from, args.indexOf("--model"));

  const station = readJson(".factory/tools.json").stations["fac-monitor"].allow;
  const expected = [...station, ...sources.map((s) => `Bash(${s.command})`)];
  expect(allowed.sort()).toEqual(expected.sort());
});
