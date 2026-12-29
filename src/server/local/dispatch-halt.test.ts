import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { GAP_MS } from "../../shared/timeline.ts";
import { readDispatchHalt, type HaltFiles } from "./dispatch-halt.ts";

// specs/dispatch-paused design 第 6 節 B1。

const NOW = Date.parse("2026-12-04T12:00:00Z");
const MIN = 60_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const ago = (ms: number): string => iso(NOW - ms);

const root = mkdtempSync(join(tmpdir(), "halt-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

interface Contents {
  // 字串原樣寫進檔案；其他值轉 JSON。沒給就沒有這個檔。
  waiting?: unknown;
  rounds?: unknown[];
  running?: unknown;
}

const text = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v));

function files(c: Contents): HaltFiles {
  n += 1;
  const at = (name: string) => join(root, `${n}-${name}`);
  const out: HaltFiles = { waitingFile: at("waiting.json"), runningFile: at("running.json"), roundsFile: at("rounds.jsonl") };
  if (c.waiting !== undefined) writeFileSync(out.waitingFile, text(c.waiting));
  if (c.rounds !== undefined) writeFileSync(out.roundsFile, c.rounds.map((r) => `${text(r)}\n`).join(""));
  if (c.running !== undefined) writeFileSync(out.runningFile, text(c.running));
  return out;
}

const halted = (code: string, over: Record<string, unknown> = {}) => ({
  at: ago(MIN),
  halt: code,
  halt_reason: `${code} 的那一句`,
  tasks: [],
  ...over,
});
const round = (minutes: number, halt: string | null) => ({ at: ago(minutes * MIN), halt });
const read = (c: Contents, visible?: ReadonlySet<number>) => readDispatchHalt({ files: files(c), nowMs: NOW, visible });

describe("判斷順序表", () => {
  it("1：等待檔不存在回 null", () => {
    expect(read({})).toBeNull();
  });

  it.each([
    ["不是 JSON", "{壞掉"],
    ["是陣列", [1]],
    ["是字串", '"x"'],
    ["是 null", "null"],
    ["at 缺", { halt: "docker-down" }],
    ["at 不是字串", { at: 5, halt: "docker-down" }],
    ["at 不是時間", { at: "昨天", halt: "docker-down" }],
    ["halt 是數字", { at: ago(MIN), halt: 1 }],
    ["halt 是布林", { at: ago(MIN), halt: false }],
    ["halt 是物件", { at: ago(MIN), halt: {} }],
  ])("2：%s 回 unreadable", (_what, waiting) => {
    expect(read({ waiting })).toEqual({ kind: "unreadable" });
  });

  it("2 在 3 之前：過期而 halt 型別不對，仍是 unreadable", () => {
    expect(read({ waiting: { at: ago(60 * MIN), halt: 1 } })).toEqual({ kind: "unreadable" });
  });

  it("3：超過 5 分鐘回 silent，不帶舊的原因", () => {
    const at = ago(5 * MIN + 1);
    expect(read({ waiting: halted("docker-down", { at }) })).toEqual({ kind: "silent", last_at: at });
  });

  it("3：剛好 5 分鐘還不算 silent", () => {
    expect(read({ waiting: halted("docker-down", { at: ago(5 * MIN) }) })).toMatchObject({ kind: "halted" });
  });

  it("3 在 4 之前：沒有暫停而過期，也是 silent", () => {
    const at = ago(20 * MIN);
    expect(read({ waiting: { at, halt: null } })).toEqual({ kind: "silent", last_at: at });
  });

  it.each([
    ["缺", {}],
    ["null", { halt: null }],
    ["空字串", { halt: "" }],
  ])("4：halt %s 回 null", (_what, extra) => {
    expect(read({ waiting: { at: ago(MIN), ...extra } })).toBeNull();
  });

  it("5：其他回 halted，五個欄位", () => {
    expect(
      read({
        waiting: halted("code-changed"),
        rounds: [round(3, "code-changed"), round(1, "code-changed")],
        running: { "9702": { skill: "fac-implement" } },
      }),
    ).toEqual({ kind: "halted", code: "code-changed", reason: "code-changed 的那一句", since: ago(3 * MIN), running: [9702] });
  });
});

describe("reason", () => {
  it.each([[undefined], [null], [""], [3]])("halt_reason 是 %j 就用代號", (halt_reason) => {
    expect(read({ waiting: halted("unknown-code", { halt_reason }) })).toMatchObject({ reason: "unknown-code" });
  });

  it("像憑證的字串遮掉", () => {
    const token = `ghp_${"a".repeat(36)}`;
    const got = read({ waiting: halted("github-app", { halt_reason: `換不到 ${token}` }) });
    expect(got?.kind).toBe("halted");
    expect(JSON.stringify(got)).not.toContain(token);
  });
});

describe("since", () => {
  const since = (rounds: unknown[], code = "docker-down") => {
    const got = read({ waiting: halted(code), rounds });
    return got?.kind === "halted" ? got.since : undefined;
  };

  it("同一個原因連續，從第一筆算起", () => {
    expect(since([round(30, null), round(23, "docker-down"), round(14, "docker-down"), round(5, "docker-down")])).toBe(
      ago(23 * MIN),
    );
  });

  it("中斷超過 10 分鐘就從中斷之後算；剛好 10 分鐘算連續", () => {
    const at = (ms: number) => ({ at: ago(ms), halt: "docker-down" });
    expect(since([at(3 * GAP_MS), at(GAP_MS + 1), at(0)])).toBe(ago(0));
    expect(since([at(3 * GAP_MS), at(2 * GAP_MS + 1), at(GAP_MS), at(0)])).toBe(ago(GAP_MS));
  });

  it("原因換過，只算目前這一次", () => {
    expect(
      since([round(30, "docker-down"), round(20, "usage-limit"), round(10, "docker-down"), round(1, "docker-down")]),
    ).toBe(ago(10 * MIN));
  });

  it("最後一行的 halt 對不上回 null", () => {
    expect(since([round(10, "docker-down"), round(1, "usage-limit")])).toBeNull();
    expect(since([round(10, "docker-down"), round(1, null)])).toBeNull();
  });

  it("紀錄不存在、是空的、整份壞掉都回 null", () => {
    expect(since([])).toBeNull();
    expect(since(["壞掉"])).toBeNull();
    expect(read({ waiting: halted("docker-down") })).toMatchObject({ since: null });
  });

  it("紀錄後面又長出新行，下一次讀得到", () => {
    const f = files({ waiting: halted("docker-down"), rounds: [round(8, "docker-down")] });
    expect(readDispatchHalt({ files: f, nowMs: NOW })).toMatchObject({ since: ago(8 * MIN) });
    appendFileSync(f.roundsFile, `${JSON.stringify(round(1, "usage-limit"))}\n`);
    expect(readDispatchHalt({ files: f, nowMs: NOW })).toMatchObject({ since: null });
  });
});

describe("running", () => {
  const running = (value: unknown, visible?: ReadonlySet<number>) => {
    const got = read({ waiting: halted("code-changed"), running: value }, visible);
    return got?.kind === "halted" ? got.running : undefined;
  };

  it("數字鍵由小到大，不看 skill；monitor 這種鍵略過", () => {
    expect(
      running({ "9704": { skill: "fac-outer" }, monitor: { skill: "fac-monitor" }, "121": {}, "9702": { skill: "x" } }),
    ).toEqual([121, 9702, 9704]);
  });

  it("visible 有給就只留它裡面的", () => {
    expect(running({ "121": {}, "9702": {} }, new Set([9702]))).toEqual([9702]);
  });

  it.each([["壞掉{"], [[1, 2]], ["null"]])("讀不到（%j）是空陣列", (value) => {
    expect(running(value)).toEqual([]);
  });

  it("檔案不存在是空陣列", () => {
    expect(running(undefined)).toEqual([]);
  });
});

describe("scenario：一個檔當三個檔案的替身", () => {
  const scenario = (content: unknown, step: number) => {
    n += 1;
    const file = join(root, `${n}-scenario.json`);
    writeFileSync(file, text(content));
    return readDispatchHalt({ files: files({}), nowMs: NOW, scenario: { file, step } });
  };
  const paused = {
    waiting: halted("code-changed"),
    rounds: [round(2, "code-changed")],
    running: { "9702": {} },
  };

  it("照替身的三份內容回", () => {
    expect(scenario(paused, 1)).toMatchObject({ kind: "halted", since: ago(2 * MIN), running: [9702] });
  });

  it("recover_after：step 大於它才當作沒有暫停", () => {
    expect(scenario({ ...paused, recover_after: 3 }, 3)).toMatchObject({ kind: "halted" });
    expect(scenario({ ...paused, recover_after: 3 }, 4)).toBeNull();
  });

  it("替身讀不到就照原本的三個檔案", () => {
    const f = files({ waiting: halted("docker-down") });
    expect(readDispatchHalt({ files: f, nowMs: NOW, scenario: { file: join(root, "no-such.json"), step: 1 } })).toMatchObject({
      code: "docker-down",
    });
  });
});
