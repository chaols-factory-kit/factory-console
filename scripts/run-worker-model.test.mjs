// 在暫存目錄裡真的跑一次 run-worker.sh，看它起工人時帶了哪些參數（任務 #2888）。
// claude 換成假的：只把參數記下來。
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");
const STATIONS = ["fac-triage", "fac-spec", "fac-implement", "fac-review", "fac-verify", "fac-ship", "fac-monitor"];

let dir;
let worktree;

function git(cwd, ...args) {
  execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { stdio: "pipe" });
}

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "run-worker-")));
  const main = join(dir, "main");
  worktree = join(dir, "wt");
  mkdirSync(main);
  git(main, "init", "-q");
  git(main, "commit", "-q", "--allow-empty", "-m", "init");
  // fac-verify 只准在停在 origin/task/<編號> 的 worktree 裡起。
  git(main, "update-ref", "refs/remotes/origin/task/1", "HEAD");
  git(main, "worktree", "add", "-q", "--detach", worktree);

  mkdirSync(join(main, ".factory"));
  writeFileSync(join(main, ".factory", "trace.py"), "");
  mkdirSync(join(worktree, ".factory", "worker"), { recursive: true });
  for (const f of ["run-worker.sh", "tools.json"]) copyFileSync(join(ROOT, ".factory", f), join(worktree, ".factory", f));
  writeFileSync(join(worktree, ".factory", "factory.json"), "{}");
  writeFileSync(join(worktree, ".factory", "worker", "stream-view.py"), "import sys\nsys.stdin.read()\n");

  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "claude"), '#!/usr/bin/env bash\nprintf \'%s\\0\' "$@" > "$ARGS_FILE"\n', { mode: 0o755 });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("run-worker.sh 起工人的模型", () => {
  it.each(STATIONS)("%s 指定 claude-sonnet-5-6，思考強度 high", (skill) => {
    const argsFile = join(dir, `${skill}.args`);
    execFileSync("bash", [join(worktree, ".factory", "run-worker.sh"), skill, "1"], {
      cwd: worktree,
      env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}`, ARGS_FILE: argsFile },
      stdio: "pipe",
    });
    const args = readFileSync(argsFile, "utf8").split("\0");
    expect(args[args.indexOf("--model") + 1]).toBe("claude-sonnet-5-6");
    expect(args[args.indexOf("--effort") + 1]).toBe("high");
  });
});
