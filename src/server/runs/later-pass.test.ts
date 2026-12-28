import { describe, expect, it } from "vitest";
import type { CallStatus } from "../../shared/run-record.ts";
import { DEFAULT_TIMEOUT_MS, laterPasses, MAX_TIMEOUT_MS, type PassCall } from "./later-pass.ts";

// run-log-later-passed design 第 6 節 B1：哪一次沒過的指令後來過了。

interface Spec {
  name?: string;
  input?: unknown;
  status?: CallStatus;
  ms?: number | null;
  use_at?: number;
  result_at?: number | null;
}

// 預設一個接一個跑：第 i 個的 tool_use 在 2i，tool_result 在 2i+1。
function calls(...specs: Spec[]): PassCall[] {
  return specs.map((s, i) => ({
    name: s.name ?? "Bash",
    input: s.input ?? {},
    status: s.status ?? "ok",
    duration_ms: s.ms === undefined ? 1000 : s.ms,
    use_at: s.use_at ?? i * 2,
    result_at: s.result_at === undefined ? i * 2 + 1 : s.result_at,
  }));
}

const ok = (command: string, extra: Spec = {}, input: object = {}): Spec => ({ input: { command, ...input }, ...extra });
const bad = (command: string, extra: Spec = {}): Spec => ok(command, { status: "failed", ...extra });
const edit: Spec = { name: "Edit", input: { file_path: "a.ts" } };
const pairs = (...specs: Spec[]) => [...laterPasses(calls(...specs))];
// 一次沒過、接著一次成功：成功的那一次算不算。
const counts = (failed: string, passed: string) => pairs(bad(failed), ok(passed)).length === 1;

describe("#3077 的例子", () => {
  it("seed-png.test.ts 兩次沒過指到後來一模一樣過了的那一次", () => {
    const c = "npx vitest run scripts/seed-png.test.ts";
    expect(pairs(bad(c), edit, bad(c), edit, ok(c))).toEqual([
      [0, 4],
      [2, 4],
    ]);
  });

  it("routes.actions.test.ts 被多帶 --testTimeout 60000 的那一次指到", () => {
    const c = "npx vitest run src/server/routes.actions.test.ts";
    expect(pairs(bad(c), edit, ok(`${c} --testTimeout 60000`))).toEqual([[0, 2]]);
  });

  it("npm run seed:verify 指到一模一樣的那一次", () => {
    expect(pairs(bad("npm run seed:verify"), ok("npm run build"), ok("npm run seed:verify"))).toEqual([[0, 2]]);
  });

  it("seed.test.ts -t 文章寬度 沒有算數的後來那一次", () => {
    expect(
      pairs(
        bad("npx vitest run src/server/runs/seed.test.ts -t 文章寬度"),
        ok("npm test", { ms: DEFAULT_TIMEOUT_MS }),
        bad("npx vitest run a.test.ts b.test.ts src/server/runs/seed.test.ts d.test.ts e.test.ts"),
        ok("npm test", {}, { run_in_background: true }),
      ),
    ).toEqual([]);
  });
});

describe("跑哪些測試", () => {
  it("資料夾算包含底下的檔案", () => {
    expect(counts("npx vitest run src/server/runs/a.test.ts", "npx vitest run src/server/")).toBe(true);
    expect(counts("npx vitest run src/server/runs/a.test.ts", "npx vitest run src/web")).toBe(false);
    expect(counts("npx vitest run src/server.test.ts", "npx vitest run src/server")).toBe(false);
  });

  it("全部測試包含任何一個；沒過的是全部測試時只有全部測試包含得了", () => {
    expect(counts("npx vitest run a.test.ts", "npm test")).toBe(true);
    expect(counts("npm test", "npx vitest run")).toBe(true);
    expect(counts("npm test", "npx vitest run a.test.ts")).toBe(false);
  });

  it("多個檔案要同一次全部包含", () => {
    const both = "npx vitest run a.test.ts b.test.ts";
    expect(pairs(bad(both), ok("npx vitest run a.test.ts"), ok("npx vitest run b.test.ts"))).toEqual([]);
    expect(counts(both, "npx vitest run b.test.ts c.test.ts a.test.ts")).toBe(true);
  });

  it.each([
    "vitest a.test.ts",
    "vitest run a.test.ts",
    "npx vitest a.test.ts",
    "npm test -- a.test.ts",
    "npm t -- a.test.ts",
    "npm run test -- a.test.ts",
    "CI=1 FOO='x y' npx vitest run a.test.ts",
    "npx vitest run ./a.test.ts",
    "npx vitest run /home/u/repo/.worktrees/task-1/a.test.ts",
    "npx vitest run /home/u/repo/.factory/x/worktrees/task-1/a.test.ts",
  ])("認得的寫法：%s", (failed) => {
    expect(counts(failed, "npx vitest run a.test.ts")).toBe(true);
  });

  it.each([
    "--testTimeout 5",
    "--hookTimeout=5",
    "--reporter verbose",
    "--pool=forks",
    "--maxWorkers 2",
    "--minWorkers 1",
    "--retry 1",
    "--bail 1",
    "--run",
    "--no-color",
    "--color",
    "--silent",
    "--no-file-parallelism",
    "--coverage",
  ])("認得的旗標：%s", (flag) => {
    expect(counts("npx vitest run a.test.ts", `npx vitest run a.test.ts ${flag}`)).toBe(true);
  });

  it.each([
    "-t 寬度",
    "--testNamePattern x",
    "--shard 1/2",
    "--changed",
    "--project web",
    "--exclude b",
    "--config c.ts",
    "--passWithNoTests",
    "--whatever",
    "--testTimeout",
  ])("不認得的旗標看不出：%s；指令一模一樣才算", (flag) => {
    const c = `npx vitest run a.test.ts ${flag}`;
    expect(counts("npx vitest run a.test.ts", c)).toBe(false);
    expect(counts(c, "npm test")).toBe(false);
    expect(counts(c, c)).toBe(true);
  });

  it.each([
    "npx vitest related a.test.ts",
    "npx vitest watch",
    "npx vitest list",
    "npx vitest bench",
    "npx vitest run a.test.ts:12",
    "npx vitest run src/*.test.ts",
    "npx vitest run $(git diff --name-only)",
    "npx vitest run `ls`",
    "(npx vitest run a.test.ts)",
    "npm test a.test.ts",
    "npm test --silent -- a.test.ts",
    "npm run test:related",
    "cd web && npm test",
    "pushd web && npm test",
    "npm test && npx vitest run a.test.ts",
    "npx vitest run a.test.ts # b.test.ts",
  ])("看不出跑了哪些：%s", (command) => {
    expect(counts("npx vitest run a.test.ts", command)).toBe(false);
    expect(counts(command, "npm test")).toBe(false);
  });

  it("後來的可以用 && 串別的指令；沒過的那一次串了就分不出是哪一段沒過", () => {
    expect(counts("npx vitest run a.test.ts", "npm run build && npm test")).toBe(true);
    expect(counts("npm run build && npm test", "npm test")).toBe(false);
  });

  it("沒過的不是跑測試，只認一模一樣", () => {
    expect(counts("npm run build", "npm test")).toBe(false);
    expect(counts("npm run build", "npm run build 2>&1")).toBe(false);
    expect(counts("  npm run build\n", "npm run build")).toBe(true);
  });
});

describe("串接", () => {
  it.each([
    "npm test | tail -5",
    "npm test |& tail",
    "npm test; echo done",
    "npm test || true",
    "npm test & wait",
    "npm test &",
    "npm test\necho done",
    "npm test <<EOF",
    "npm test -- 'a.test.ts",
    'npm test -- "a.test.ts',
  ])("不算過：%j", (command) => {
    expect(counts("npx vitest run a.test.ts", command)).toBe(false);
    expect(counts(command, command)).toBe(false);
  });

  it.each([
    "npm test 2>&1",
    "npm test >&2",
    "npm test > out.txt",
    "npm test >> out.txt",
    "npm test 2> err.txt",
    "npm test &> all.txt",
    "npm test >out.txt 2>&1",
    "npm run build && npm test",
    "npm test -- --reporter 'a|b;c\nd'",
    'npm test -- --reporter "a|b;c"',
    "npm test -- \\\n a.test.ts",
  ])("照算：%j", (command) => {
    expect(counts("npx vitest run a.test.ts", command)).toBe(true);
  });

  it("重導向的目標不當成測試檔", () => {
    expect(counts("npx vitest run a.test.ts > log.txt 2>&1", "npx vitest run a.test.ts")).toBe(true);
    expect(counts("npx vitest run a.test.ts", "npx vitest run b.test.ts > a.test.ts")).toBe(false);
  });
});

describe("後來的那一次要成立的條件", () => {
  const c = "npm run seed:verify";

  it("非指令、被擋、進行中不算", () => {
    expect(pairs({ name: "Read", status: "failed", input: { command: c } }, ok(c))).toEqual([]);
    expect(pairs(bad(c), { name: "Read", input: { command: c } })).toEqual([]);
    expect(pairs(bad(c, { status: "blocked" }), ok(c))).toEqual([]);
    expect(pairs(bad(c), ok(c, { status: "blocked" }))).toEqual([]);
    expect(pairs(bad(c), ok(c, { status: "failed" }))).toEqual([]);
    expect(pairs(bad(c), ok(c, { status: "pending", ms: null, result_at: null }))).toEqual([]);
  });

  it("input 沒有字串的 command 不算", () => {
    expect(pairs({ status: "failed", input: { command: 1 } }, { input: { command: 1 } })).toEqual([]);
    expect(pairs({ status: "failed", input: "ls" }, { input: "ls" })).toEqual([]);
  });

  it("並行的兩個指令不互相算", () => {
    expect(pairs(bad(c, { use_at: 0, result_at: 2 }), ok(c, { use_at: 1, result_at: 3 }))).toEqual([]);
  });

  it("花多久讀不到不算", () => {
    expect(pairs(bad(c), ok(c, { ms: null }))).toEqual([]);
  });

  it("花到時限不算：預設 120 秒，timeout 是正數就用它，上限 600 秒", () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(120_000);
    expect(MAX_TIMEOUT_MS).toBe(600_000);
    const run = (ms: number, input: object = {}) => pairs(bad(c), ok(c, { ms }, input)).length === 1;
    expect(run(119_999)).toBe(true);
    expect(run(120_000)).toBe(false);
    expect(run(300_000, { timeout: 400_000 })).toBe(true);
    expect(run(50_000, { timeout: 50_000 })).toBe(false);
    expect(run(130_000, { timeout: 0 })).toBe(false);
    expect(run(600_000, { timeout: 3_600_000 })).toBe(false);
  });

  it("好幾次都成立就指最早的那一次", () => {
    expect(pairs(bad(c), ok(c), ok(c))).toEqual([[0, 1]]);
  });

  it("前 300 字相同、後面不同的兩個指令不互相算", () => {
    const head = `node check.mjs ${"x".repeat(300)}`;
    expect(pairs(bad(`${head} a`), ok(`${head} b`))).toEqual([]);
  });
});
