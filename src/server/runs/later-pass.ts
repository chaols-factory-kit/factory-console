import type { CallStatus } from "../../shared/run-record.ts";
import { stripWorktree } from "./worktree-path.ts";

// 判斷一個沒過的指令後來有沒有過（run-log-later-passed design 第 6 節 B1）。
// 純函式，不讀檔。看不出來就不記。原始指令只拿來比對，不放進回傳。

// 指令沒寫 timeout 時 Claude Code 給的時限，與 timeout 寫得再大也不超過的上限。
export const DEFAULT_TIMEOUT_MS = 120_000;
export const MAX_TIMEOUT_MS = 600_000;

export interface PassCall {
  name: string;
  input: unknown; // 原始的 input
  status: CallStatus;
  duration_ms: number | null;
  use_at: number; // tool_use 在事件裡的位置
  result_at: number | null; // tool_result 在事件裡的位置
}

interface Shell {
  segments: string[][]; // && 隔開的每一段，一段是拆好引號的字
  opaque: boolean; // 有 $(、反引號、括號、註解：看不出跑了什麼
}

// 切指令。用管線、;、||、&、換行串起別的指令，或引號沒收、<< 這類切不開的，回 null。
function splitCommand(s: string): Shell | null {
  const segments: string[][] = [[]];
  let opaque = false;
  let word: string | null = null;
  let redirect = false; // 下一個字是重導向的目標，丟掉
  const add = (text: string) => {
    word = (word ?? "") + text;
  };
  const endWord = () => {
    if (word === null) return;
    if (!redirect) segments[segments.length - 1]!.push(word);
    redirect = false;
    word = null;
  };

  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    const next = s[i + 1];
    if (c === "\\") {
      // 行尾的 \ 接下一行。
      if (next !== "\n") add(next ?? "");
      i++;
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) return null;
      add(s.slice(i + 1, end));
      i = end;
    } else if (c === '"') {
      add("");
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === "`" || (s[i] === "$" && s[i + 1] === "(")) opaque = true;
        if (s[i] === "\\" && '"\\$`\n'.includes(s[i + 1] ?? " ")) {
          i++;
          if (s[i] === "\n") continue;
        }
        add(s[i]!);
      }
      if (i >= s.length) return null;
    } else if (c === " " || c === "\t" || c === "\r") {
      endWord();
    } else if (c === "\n" || c === ";" || c === "|") {
      return null;
    } else if (c === "&") {
      endWord();
      if (next === "&") {
        segments.push([]);
        redirect = false;
        i++;
      } else if (next === ">") {
        i += s[i + 2] === ">" ? 2 : 1;
        redirect = true;
      } else {
        return null;
      }
    } else if (c === ">" || c === "<") {
      if (c === "<" && next === "<") return null;
      // 黏在前面的數字是 2> 的 2，不是參數。
      if (word !== null && /^\d+$/.test(word)) word = null;
      else endWord();
      if (next === ">") i++;
      if (s[i + 1] === "&") i++;
      redirect = true;
    } else {
      if (c === "(" || c === ")" || c === "`" || (c === "#" && word === null)) opaque = true;
      add(c);
    }
  }
  endWord();
  return { segments, opaque };
}

const VALUE_FLAGS = new Set([
  "--testTimeout",
  "--hookTimeout",
  "--reporter",
  "--pool",
  "--maxWorkers",
  "--minWorkers",
  "--retry",
  "--bail",
]);
const BOOL_FLAGS = new Set(["--run", "--no-color", "--color", "--silent", "--no-file-parallelism", "--coverage"]);
const VITEST_SUBCOMMANDS = new Set(["related", "watch", "list", "bench"]);

// 不是跑測試的段回 null。是跑測試、但寫法看不出跑了哪些的回 { args: null }。
function testRun(words: string[]): { args: string[] | null } | null {
  const start = words.findIndex((w) => !/^[A-Za-z_]\w*=/.test(w));
  const rest = start < 0 ? [] : words.slice(start);
  const [a, b, c] = rest;
  if (a === "vitest" || (a === "npx" && b === "vitest")) {
    let args = rest.slice(a === "vitest" ? 1 : 2);
    if (args[0] === "run") args = args.slice(1);
    return { args: VITEST_SUBCOMMANDS.has(args[0] ?? "") ? null : args };
  }
  let after: string[] | null = null;
  if (a === "npm" && (b === "test" || b === "t")) after = rest.slice(2);
  else if (a === "npm" && b === "run" && c === "test") after = rest.slice(3);
  if (after === null) return null;
  // npm 的參數要在 -- 後面。
  if (after.length === 0) return { args: [] };
  return { args: after[0] === "--" ? after.slice(1) : null };
}

// 參數裡點名的路徑。空陣列是全部測試，null 是看不出。
function testPaths(args: string[]): string[] | null {
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith("-")) {
      const eq = arg.indexOf("=");
      const flag = eq < 0 ? arg : arg.slice(0, eq);
      if (VALUE_FLAGS.has(flag)) {
        if (eq < 0) {
          const value = args[++i];
          if (value === undefined || value.startsWith("-")) return null;
        }
      } else if (!BOOL_FLAGS.has(flag)) {
        return null;
      }
      continue;
    }
    const path = stripWorktree(arg).replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
    if (path === "" || /:\d+(?:-\d+)?$/.test(path) || path.includes("*") || path.includes("$")) return null;
    paths.push(path);
  }
  return paths;
}

function testsOf({ segments, opaque }: Shell): string[] | null {
  if (opaque || segments.some((w) => w[0] === "cd" || w[0] === "pushd")) return null;
  const runs = segments.map(testRun).filter((r) => r !== null);
  const args = runs.length === 1 ? runs[0]!.args : null;
  return args === null ? null : testPaths(args);
}

interface Command {
  at: number;
  call: PassCall;
  text: string;
  shell: Shell | null;
  tests: string[] | null;
}

function commandOf(call: PassCall, at: number): Command | null {
  if (call.name !== "Bash" || call.input === null || typeof call.input !== "object") return null;
  const raw = (call.input as Record<string, unknown>).command;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const shell = splitCommand(text);
  return { at, call, text, shell, tests: shell === null ? null : testsOf(shell) };
}

// 成功了而且信得過：整串的結果看得到、沒放背景、在時限內跑完。
function trustedPass({ call, shell }: Command): boolean {
  if (call.status !== "ok" || shell === null || call.duration_ms === null) return false;
  const input = call.input as Record<string, unknown>;
  if (input.run_in_background === true) return false;
  const timeout = input.timeout;
  const limit = typeof timeout === "number" && timeout > 0 ? Math.min(timeout, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  return call.duration_ms < limit;
}

function covers(failed: Command, later: Command): boolean {
  if (failed.text === later.text) return true;
  // 沒過的那一次串了別的指令，分不出是哪一段沒過。
  if (failed.tests === null || later.tests === null || failed.shell!.segments.length !== 1) return false;
  if (later.tests.length === 0) return true;
  if (failed.tests.length === 0) return false;
  return failed.tests.every((p) => later.tests!.some((a) => p === a || p.startsWith(`${a}/`)));
}

// 回傳「沒過的第幾個 → 指到它後來過了的第幾個」，照 calls 的順序從 0 起。
export function laterPasses(calls: readonly PassCall[]): Map<number, number> {
  const commands = calls.map(commandOf).filter((c) => c !== null);
  const passes = commands.filter(trustedPass);
  const out = new Map<number, number>();
  for (const failed of commands) {
    const end = failed.call.result_at;
    if (failed.call.status !== "failed" || end === null) continue;
    const hit = passes.find((later) => later.call.use_at > end && covers(failed, later));
    if (hit !== undefined) out.set(failed.at, hit.at);
  }
  return out;
}
