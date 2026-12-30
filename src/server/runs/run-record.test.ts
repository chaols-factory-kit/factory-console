import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultReadTail, type ReadTail } from "./run-logs.ts";
import { cleanText, readRunRecord, SUMMARY_MAX_CHARS, type RunStateInput } from "./run-record.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const STEM = "20260101-000001-fac-implement-7";
const GONE: RunStateInput = { alive: "gone", dockerLines: null };

function mk(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "run-record-"));
  dirs.push(root);
  const runs = join(root, "runs");
  mkdirSync(runs);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runs, name), body);
  return runs;
}

const j = (...evs: object[]) => evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
const use = (id: string, name = "Bash", input: unknown = { command: "ls" }) => ({ type: "tool_use", id, name, input });
const res = (id: string, is_error = false, denied = false) => ({ type: "tool_result", id, is_error, denied, size: 1 });
const turn = (input: number, output: number) => ({
  type: "turn",
  usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: 100, cache_creation_input_tokens: 10 },
});
const result = (extra: object = {}) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  total_cost_usd: 0.5,
  duration_ms: 1000,
  usage: { input_tokens: 9, output_tokens: 9 },
  result: "完成",
  ...extra,
});
const init = { type: "init", model: "m-1", session_id: "SESSION-XYZ", tools: ["TOOL-SECRET-LIST"] };

const THREE_STEPS = [init, use("a"), res("a"), turn(10, 20), use("b"), use("c"), res("b"), res("c"), turn(30, 40), use("d"), res("d"), turn(5, 5), result()];

function rec(runs: string, state: RunStateInput = GONE, tail?: ReadTail) {
  const r = readRunRecord(runs, 7, 1, state, tail);
  if (r === null || r.status !== "ok") throw new Error(`not ok: ${JSON.stringify(r)}`);
  return r.record;
}

describe("分步與費用", () => {
  it("三步，其中一步兩個指令；費用加總等於總額", () => {
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...THREE_STEPS) }));
    expect(r.steps).toHaveLength(3);
    expect(r.steps.map((s) => s.calls.length)).toEqual([1, 2, 1]);
    const sum = r.steps.reduce((a, s) => a + (s.cost_usd ?? 0), 0);
    expect(Math.abs(sum - 0.5)).toBeLessThan(0.00001);
    expect(r.model).toBe("m-1");
    expect(r.outcome).toBe("success");
    expect(r.summary).toBe("完成");
    expect(r.steps[0]!.cost_approx).toBe(true);
    expect(r.steps[0]!.tokens).toEqual({ input: 10, output: 20, cache_read: 100, cache_creation: 10 });
  });

  it("刪掉最後的 turn：那一步 tokens 與 cost_usd 是 null", () => {
    const evs = THREE_STEPS.filter((e, i) => i !== 11);
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...evs) }));
    expect(r.steps).toHaveLength(3);
    expect(r.steps[2]!.tokens).toBeNull();
    expect(r.steps[2]!.cost_usd).toBeNull();
    const sum = r.steps.reduce((a, s) => a + (s.cost_usd ?? 0), 0);
    expect(Math.abs(sum - 0.5)).toBeLessThan(0.00001);
  });

  it("刪掉 result：total、summary、outcome、每步費用都是 null，步驟照列", () => {
    const evs = THREE_STEPS.filter((e) => (e as { type: string }).type !== "result");
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...evs) }));
    expect(r.total).toBeNull();
    expect(r.summary).toBeNull();
    expect(r.outcome).toBeNull();
    expect(r.steps).toHaveLength(3);
    expect(r.steps.every((s) => s.cost_usd === null)).toBe(true);
  });

  it("最後一行截半、中間壞行：不報錯，少那一行", () => {
    const body = j(...THREE_STEPS.slice(0, 4)) + "not json\n" + j(use("z")) + '{"type":"tool_re';
    const r = rec(mk({ [`${STEM}.jsonl`]: body }));
    expect(r.steps).toHaveLength(2);
    expect(r.steps[1]!.calls).toHaveLength(1);
    expect(r.steps[1]!.calls[0]!.status).toBe("pending");
  });

  it("沒有這一輪回 null", () => {
    const runs = mk({ [`${STEM}.jsonl`]: j(init) });
    expect(readRunRecord(runs, 7, 2, GONE)).toBeNull();
    expect(readRunRecord(runs, 8, 1, GONE)).toBeNull();
  });
});

describe("錯誤訊息配對", () => {
  const evs = [init, use("a"), res("a", true), use("b"), res("b", true, true), use("c"), res("c", true), turn(1, 1), result()];

  it(".log 兩行失敗、.jsonl 三個失敗：前兩個有文字，第三個 not-saved；被擋是 blocked", () => {
    const log = "12:00:00  跑  ls\n12:00:01    失敗：第一個\n  被擋：permission denied\n結束\n";
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...evs), [`${STEM}.log`]: log }));
    const calls = r.steps[0]!.calls;
    expect(calls.map((c) => c.status)).toEqual(["failed", "blocked", "failed"]);
    expect(calls[0]!.error).toEqual({ kind: "text", text: "第一個" });
    expect(calls[1]!.error).toEqual({ kind: "text", text: "permission denied" });
    expect(calls[2]!.error).toEqual({ kind: "not-saved" });
  });

  it(".log 空：全部 not-saved，步驟照列", () => {
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...evs), [`${STEM}.log`]: "" }));
    expect(r.steps[0]!.calls.map((c) => c.error)).toEqual([{ kind: "not-saved" }, { kind: "not-saved" }, { kind: "not-saved" }]);
  });

  it("成功的指令 error 是 null", () => {
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...THREE_STEPS) }));
    expect(r.steps[0]!.calls[0]!.error).toBeNull();
  });
});

describe("遮憑證、路徑與原始行", () => {
  const TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2";

  it("指令裡的權杖是 [已遮]", () => {
    const e = [init, use("a", "Bash", { command: `curl -H x ${TOKEN}` }), res("a"), turn(1, 1)];
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...e) }));
    expect(r.steps[0]!.calls[0]!.input).toContain("[已遮]");
    expect(r.steps[0]!.calls[0]!.input).not.toContain("ghp_A1b2");
  });

  it("權杖在超過截斷長度之後的尾端也遮得到（先遮再截）", () => {
    const text = "x".repeat(290) + " " + TOKEN;
    const out = cleanText(text, 300);
    expect(out).not.toContain("ghp_");
    expect(out.length).toBeLessThanOrEqual(301);
    const long = cleanText("y".repeat(5000) + TOKEN, 300);
    expect(long).not.toContain(TOKEN);
  });

  it("worktree 前綴不見", () => {
    const e = [init, use("a", "Read", { file_path: "/home/u/orca/.worktrees/task-1/src/a.ts" }), res("a"), turn(1, 1)];
    const r = rec(mk({ [`${STEM}.jsonl`]: j(...e) }));
    expect(r.steps[0]!.calls[0]!.input).toContain("src/a.ts");
    expect(r.steps[0]!.calls[0]!.input).not.toContain(".worktrees");
    expect(r.steps[0]!.calls[0]!.input).not.toContain("/home/");
  });

  it("序列化後沒有 session_id 與 tools", () => {
    const s = JSON.stringify(rec(mk({ [`${STEM}.jsonl`]: j(...THREE_STEPS) })));
    expect(s).not.toContain("SESSION-XYZ");
    expect(s).not.toContain("TOOL-SECRET-LIST");
    expect(s).not.toContain("session_id");
  });
});

describe("兩個檔案都空", () => {
  it("有 Docker 的行：source 是 docker", () => {
    const runs = mk({ [`${STEM}.jsonl`]: "", [`${STEM}.log`]: "" });
    const r = rec(runs, { alive: "running", dockerLines: [{ at: null, text: "hello ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2" }] });
    expect(r.source).toBe("docker");
    expect(r.alive).toBe("running");
    expect(r.steps).toEqual([]);
    expect(r.docker_lines![0]!.text).toContain("[已遮]");
  });

  it("沒有 Docker 行：no-record 且有原因", () => {
    const runs = mk({ [`${STEM}.jsonl`]: "" });
    const r = readRunRecord(runs, 7, 1, GONE);
    expect(r?.status).toBe("no-record");
    if (r?.status === "no-record") expect(r.reason.length).toBeGreaterThan(0);
  });

  it("讀不到 runs 目錄：unreadable", () => {
    const root = mkdtempSync(join(tmpdir(), "run-record-"));
    dirs.push(root);
    writeFileSync(join(root, "runs"), "file, not dir");
    expect(readRunRecord(join(root, "runs"), 7, 1, GONE)?.status).toBe("unreadable");
  });
});

describe("動作的時間", () => {
  const at = (ev: object, t?: unknown) => ({ ...ev, t });
  const calls = (evs: object[]) => rec(mk({ [`${STEM}.jsonl`]: j(init, ...evs, turn(1, 1)) })).steps.flatMap((s) => s.calls);

  it("有 tool_result：開始時間與花多久是數字", () => {
    const [c] = calls([at(use("a"), 10.0004), at(res("a"), 12.5)]);
    expect(c!.started_at_ms).toBe(10000);
    expect(c!.duration_ms).toBe(2500);
  });

  it("沒有 tool_result（進行中）：duration_ms 是 null", () => {
    const [c] = calls([at(use("a"), 10)]);
    expect(c!.started_at_ms).toBe(10000);
    expect(c!.duration_ms).toBeNull();
  });

  it("缺 t：兩個欄位是 null", () => {
    const [noUse, noRes] = calls([use("a"), at(res("a"), 5), at(use("b"), 3), res("b")]);
    expect(noUse!.started_at_ms).toBeNull();
    expect(noUse!.duration_ms).toBeNull();
    expect(noRes!.started_at_ms).toBe(3000);
    expect(noRes!.duration_ms).toBeNull();
  });

  it("t 不是有限數字：null", () => {
    const [c] = calls([at(use("a"), "x"), at(res("a"), Number.NaN)]);
    expect(c!.started_at_ms).toBeNull();
    expect(c!.duration_ms).toBeNull();
  });

  it("負數是 0", () => {
    const [c] = calls([at(use("a"), 10), at(res("a"), 9)]);
    expect(c!.duration_ms).toBe(0);
  });

  it("重複的 tool_result 取第一次", () => {
    const [c] = calls([at(use("a"), 10), at(res("a"), 11), at(res("a"), 20)]);
    expect(c!.duration_ms).toBe(1000);
  });
});

// task-run-log-3 design 第 6 節：每一次停下來說的話。
describe("中途停下來說的話", () => {
  const RUNNING: RunStateInput = { alive: "running", dockerLines: null };
  const UNKNOWN: RunStateInput = { alive: "unknown", dockerLines: null };
  const said = (text: unknown, t?: number) => result({ result: text, t });
  const run = (evs: object[], state: RunStateInput) => rec(mk({ [`${STEM}.jsonl`]: j(init, ...evs) }), state);
  // 三次停下來：第一次在 1 個動作後，第二次在 3 個動作後，第三次在 4 個動作後。
  const THREE_RESULTS = [
    use("a"), res("a"), turn(1, 1), said("第一次", 10),
    use("b"), res("b"), use("c"), res("c"), turn(1, 1), said("第二次", 20.0004),
    use("d"), res("d"), turn(1, 1), result({ result: "第三次", t: 30, total_cost_usd: 0.9 }),
  ];
  const ALL = [
    { at_ms: 10000, text: "第一次", after_calls: 1 },
    { at_ms: 20000, text: "第二次", after_calls: 3 },
    { at_ms: 30000, text: "第三次", after_calls: 4 },
  ];

  it("跑著：outcome 與 summary 是 null，said 有全部，total 照最後一筆", () => {
    const r = run(THREE_RESULTS, RUNNING);
    expect(r.outcome).toBeNull();
    expect(r.summary).toBeNull();
    expect(r.said).toEqual(ALL);
    expect(r.total?.cost_usd).toBe(0.9);
  });

  it("結束：summary 是最後一筆，said 是前面幾筆", () => {
    const r = run(THREE_RESULTS, GONE);
    expect(r.outcome).toBe("success");
    expect(r.summary).toBe("第三次");
    expect(r.said).toEqual(ALL.slice(0, 2));
    expect(r.total?.cost_usd).toBe(0.9);
  });

  it.each([
    ["tool_use", use("z")],
    ["tool_result", res("a")],
    ["turn", turn(1, 1)],
  ])("unknown，最後一筆 result 之後還有 %s：還在跑", (_name, after) => {
    const r = run([use("a"), said("停一下"), after], UNKNOWN);
    expect(r.outcome).toBeNull();
    expect(r.summary).toBeNull();
    expect(r.said!.map((s) => s.text)).toEqual(["停一下"]);
  });

  it("unknown，後面沒有事件：當成結束", () => {
    const r = run([use("a"), said("停一下"), use("b"), said("做完")], UNKNOWN);
    expect(r.outcome).toBe("success");
    expect(r.summary).toBe("做完");
    expect(r.said!.map((s) => s.text)).toEqual(["停一下"]);
  });

  it("gone，後面還有事件：照樣當成結束", () => {
    const r = run([said("停一下"), use("a")], GONE);
    expect(r.outcome).toBe("success");
    expect(r.summary).toBe("停一下");
    expect(r.said).toEqual([]);
  });

  it("running，後面沒有事件：還在跑", () => {
    const r = run([use("a"), said("停一下")], RUNNING);
    expect(r.outcome).toBeNull();
    expect(r.summary).toBeNull();
    expect(r.said!.map((s) => s.text)).toEqual(["停一下"]);
  });

  it("結束而且是失敗：outcome 照最後一筆", () => {
    const r = run([said("停一下"), result({ is_error: true, result: "壞了" })], GONE);
    expect(r.outcome).toBe("failure");
    expect(r.summary).toBe("壞了");
    expect(r.said!.map((s) => s.text)).toEqual(["停一下"]);
  });

  it("文字是空的或不是字串：不進 said", () => {
    const r = run([said(""), said("   \n"), said(undefined), said(42), said("\u001b[31m\u001b[0m"), said("有字")], RUNNING);
    expect(r.said!.map((s) => s.text)).toEqual(["有字"]);
  });

  it("只有一筆 result、已結束：said 是空的", () => {
    expect(run([use("a"), said("做完")], GONE).said).toEqual([]);
  });

  it("沒有 result：said 是空陣列", () => {
    const r = run([use("a"), res("a")], RUNNING);
    expect(r.said).toEqual([]);
    expect(r.outcome).toBeNull();
    expect(r.summary).toBeNull();
  });

  it("最後一筆沒有文字、已結束：summary 沒有字，前面幾筆留在 said", () => {
    const r = run([said("第一次"), said("第二次"), said(null)], GONE);
    expect(r.outcome).toBe("success");
    expect(r.summary).toBeNull();
    expect(r.said!.map((s) => s.text)).toEqual(["第一次", "第二次"]);
  });

  it("沒有 t：at_ms 是 null，位置照檔案順序", () => {
    const r = run([use("a"), said("停一下"), use("b")], RUNNING);
    expect(r.said).toEqual([{ at_ms: null, text: "停一下", after_calls: 1 }]);
  });

  it("Docker 退路：said 是空陣列", () => {
    const r = rec(mk({ [`${STEM}.jsonl`]: "" }), { alive: "running", dockerLines: [{ at: null, text: "x" }] });
    expect(r.said).toEqual([]);
  });

  it("只讀尾端：被切掉的那幾筆不列", () => {
    const tail: ReadTail = (p) => defaultReadTail(p, 400);
    const body = j(said("切掉的"), use("pad", "Bash", { command: "x".repeat(500) }), use("a"), said("留下的"), use("b"));
    const r = rec(mk({ [`${STEM}.jsonl`]: body }), RUNNING, tail);
    expect(r.said).toEqual([{ at_ms: null, text: "留下的", after_calls: 1 }]);
  });

  it("said 也去 ANSI、遮憑證、拿掉路徑、截斷", () => {
    const token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2";
    const dirty = `\u001b[31m紅\u001b[0m ${token} /home/u/orca/.worktrees/task-1/src/a.ts`;
    const r = run([said(dirty), said("y".repeat(SUMMARY_MAX_CHARS + 10))], RUNNING);
    expect(r.said![0]!.text).toBe("紅 [已遮] src/a.ts");
    expect(r.said![1]!.text).toBe("y".repeat(SUMMARY_MAX_CHARS) + "…");
  });
});

// run-log-later-passed B1：沒過、後來過了的動作記下是哪一次。
describe("後來過了", () => {
  const at = (ev: object, t: number) => ({ ...ev, t });
  const bash = (id: string, command: string, t: number, failed = false) => [
    at(use(id, "Bash", { command }), t),
    at(res(id, failed), t + 1),
  ];
  const run = (evs: object[]) => rec(mk({ [`${STEM}.jsonl`]: j(init, ...evs) })).steps.flatMap((s) => s.calls);

  it("passed_by 是攤平後的第幾個動作，跨步驟也一樣；其他動作沒有這個欄位", () => {
    const calls = run([
      ...bash("a", "ls", 1),
      turn(1, 1),
      ...bash("b", "npm run build", 3, true),
      turn(1, 1),
      ...bash("c", "npm run build", 5),
      turn(1, 1),
    ]);
    expect(calls.map((c) => c.passed_by)).toEqual([undefined, 2, undefined]);
    expect(calls.map((c) => "passed_by" in c)).toEqual([false, true, false]);
  });

  it("並行的兩個指令不互相算", () => {
    const x = { command: "npm run build" };
    const calls = run([at(use("a", "Bash", x), 1), at(use("b", "Bash", x), 2), at(res("a", true), 3), at(res("b"), 4)]);
    expect(calls.map((c) => c.passed_by)).toEqual([undefined, undefined]);
  });

  it("拿完整的指令比：前 300 字相同、後面不同的不互相算，一模一樣的照算", () => {
    const head = `node check.mjs ${"x".repeat(400)}`;
    const differ = run([...bash("a", `${head} a`, 1, true), ...bash("b", `${head} b`, 3)]);
    expect(differ[0]!.input).toBe(differ[1]!.input);
    expect(differ[0]!.passed_by).toBeUndefined();
    const same = run([...bash("a", `${head} a`, 1, true), ...bash("b", `${head} a`, 3)]);
    expect(same[0]!.passed_by).toBe(1);
    expect(JSON.stringify(same)).not.toContain(`${head} a`);
  });

  it("很多動作的一輪仍只讀兩次檔", () => {
    const evs = Array.from({ length: 1000 }, (_, i) => bash(`c${i}`, "npm run build", i * 2, i % 10 === 0)).flat();
    const runs = mk({ [`${STEM}.jsonl`]: j(init, ...evs), [`${STEM}.log`]: "x\n" });
    const opened: string[] = [];
    const r = rec(runs, GONE, (p, m) => {
      opened.push(p);
      return defaultReadTail(p, m);
    });
    expect(opened.sort()).toEqual([join(runs, `${STEM}.jsonl`), join(runs, `${STEM}.log`)]);
    expect(r.steps.flatMap((s) => s.calls).filter((c) => c.passed_by !== undefined)).toHaveLength(100);
  });
});

describe("空檔時間", () => {
  const at = (ev: object, t: number) => ({ ...ev, t });
  const events = [
    at(init, 100),
    at(use("a"), 101),
    at(res("a"), 102),
    at(result({ result: "停一下" }), 103),
    { ...turn(1, 1), t: 224, start: 203 },
    at(use("b"), 224),
    at(res("b"), 225),
    at(result(), 226),
  ];

  it("有空檔的一輪合成一次：gaps、times、idle 都填，.jsonl 與 .log 各只開一次", () => {
    const runs = mk({ [`${STEM}.jsonl`]: j(...events), [`${STEM}.log`]: "結束\n" });
    const opened: string[] = [];
    const counting: ReadTail = (path, max) => {
      opened.push(path);
      return defaultReadTail(path, max);
    };
    const r = rec(runs, GONE, counting);
    expect(r.gaps).toEqual([
      { kind: "wait", duration_ms: 100_000, after_calls: 1, said_before: 1 },
      { kind: "prep", duration_ms: 22_000, after_calls: 1, said_before: 1 },
    ]);
    expect(r.times).toEqual({ wait_ms: 100_000, action_ms: 2_000, prep_ms: 24_000 });
    expect(r.idle).toBeNull();
    expect(opened.filter((p) => p.endsWith(".jsonl"))).toHaveLength(1);
    expect(opened.filter((p) => p.endsWith(".log"))).toHaveLength(1);
  });

  it("只讀了尾端：times 是 null，空檔照算", () => {
    const body = j(...events);
    const runs = mk({ [`${STEM}.jsonl`]: `${"x".repeat(100)}\n${body}` });
    const cutting: ReadTail = (path) => defaultReadTail(path, Buffer.byteLength(body) + 10);
    const r = rec(runs, GONE, cutting);
    expect(r.gaps).toHaveLength(2);
    expect(r.times).toBeNull();
  });

  it("Docker 的紀錄不填那三個欄位", () => {
    const r = rec(mk({ [`${STEM}.jsonl`]: "" }), { alive: "running", dockerLines: [{ at: null, text: "x" }] });
    expect(r.source).toBe("docker");
    expect("gaps" in r).toBe(false);
    expect("times" in r).toBe(false);
    expect("idle" in r).toBe(false);
  });
});

describe("讀檔次數", () => {
  it("中途有多筆 result：.jsonl 與 .log 照樣各開一次", () => {
    const evs = [init, use("a"), result({ result: "一" }), use("b"), result({ result: "二" }), use("c"), result()];
    const runs = mk({ [`${STEM}.jsonl`]: j(...evs), [`${STEM}.log`]: "x\n" });
    const opened: string[] = [];
    rec(runs, GONE, (p, m) => {
      opened.push(p);
      return defaultReadTail(p, m);
    });
    expect(opened.sort()).toEqual([join(runs, `${STEM}.jsonl`), join(runs, `${STEM}.log`)]);
  });

  it(".jsonl 與 .log 各開一次", () => {
    const runs = mk({ [`${STEM}.jsonl`]: j(...THREE_STEPS), [`${STEM}.log`]: "x\n" });
    const opened: string[] = [];
    rec(runs, GONE, (p, m) => {
      opened.push(p);
      return defaultReadTail(p, m);
    });
    expect(opened.sort()).toEqual([join(runs, `${STEM}.jsonl`), join(runs, `${STEM}.log`)]);
  });
});
