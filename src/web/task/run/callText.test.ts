import { describe, expect, it } from "vitest";
import type { RunCall, RunRecord } from "../../../shared/run-record.ts";
import { describeCall, formatTokensShort, summaryLine } from "./callText.ts";

function call(name: string, input: unknown): RunCall {
  return {
    name,
    input: typeof input === "string" ? input : JSON.stringify(input),
    status: "ok",
    error: null,
    started_at_ms: null,
    duration_ms: null,
  };
}

function bash(command: string) {
  return describeCall(call("Bash", { command }));
}

function record(over: Partial<RunRecord> = {}): RunRecord {
  return {
    station: "實作",
    started_at: null,
    model: "Sonnet 5.5",
    outcome: "success",
    summary: null,
    total: {
      cost_usd: 0.31,
      duration_ms: 1000,
      tokens: { input: 100_000, output: 100_000, cache_read: 900_000, cache_creation: 0 },
    },
    alive: "gone",
    source: "files",
    steps: [],
    docker_lines: null,
    ...over,
  };
}

describe("describeCall 動詞表", () => {
  it("Skill → 載入 skill 名稱", () => {
    expect(describeCall(call("Skill", { skill: "fac-implement" }))).toEqual({
      verb: "載入",
      target: "fac-implement",
    });
  });
  it("Read → 讀 檔案路徑", () => {
    expect(describeCall(call("Read", { file_path: "/a/b.ts" }))).toEqual({ verb: "讀", target: "/a/b.ts" });
  });
  it("Glob → 找檔案 樣式", () => {
    expect(describeCall(call("Glob", { pattern: "src/**/*.ts" }))).toEqual({
      verb: "找檔案",
      target: "src/**/*.ts",
    });
  });
  it("Grep → 搜尋 樣式與範圍", () => {
    expect(describeCall(call("Grep", { pattern: "foo", path: "src" }))).toEqual({
      verb: "搜尋",
      target: "foo src",
    });
    expect(describeCall(call("Grep", { pattern: "foo" }))).toEqual({ verb: "搜尋", target: "foo" });
  });
  it("grep 指令 → 搜尋", () => {
    expect(bash("grep -rn foo src")).toEqual({ verb: "搜尋", target: "-rn foo src" });
  });
  it("Edit → 改", () => {
    expect(describeCall(call("Edit", { file_path: "/a.ts" }))).toEqual({ verb: "改", target: "/a.ts" });
  });
  it("Write → 寫", () => {
    expect(describeCall(call("Write", { file_path: "/a.ts" }))).toEqual({ verb: "寫", target: "/a.ts" });
  });
  it("gh → GitHub，目標是 gh 後面那一段", () => {
    expect(bash("gh issue view 2664 --comments")).toEqual({
      verb: "GitHub",
      target: "issue view 2664 --comments",
    });
  });
  it("git → git，目標是 git 後面那一段", () => {
    expect(bash("git status")).toEqual({ verb: "git", target: "status" });
  });
  it("vitest → 測試，有範圍寫範圍", () => {
    expect(bash("npx vitest run src/a.test.ts")).toEqual({ verb: "測試", target: "src/a.test.ts" });
  });
  it("vitest 沒有範圍 → 全部", () => {
    expect(bash("npx vitest run")).toEqual({ verb: "測試", target: "全部" });
    expect(bash("vitest")).toEqual({ verb: "測試", target: "全部" });
  });
  it("npm test 沒有範圍 → 全部", () => {
    expect(bash("npm test")).toEqual({ verb: "測試", target: "全部" });
  });
  it("npm test 有範圍", () => {
    expect(bash("npm test -- src/a.test.ts")).toEqual({ verb: "測試", target: "src/a.test.ts" });
  });
  it("其他指令 → 指令，整個指令", () => {
    expect(bash("ls -la")).toEqual({ verb: "指令", target: "ls -la" });
  });
  it("認不得的 → 原本的工具名與內容", () => {
    expect(describeCall(call("WebFetch", '{"url":"x"}'))).toEqual({
      verb: "WebFetch",
      target: '{"url":"x"}',
    });
  });
  it("空輸入 → 目標是空字串", () => {
    expect(describeCall(call("Mystery", ""))).toEqual({ verb: "Mystery", target: "" });
  });
});

describe("describeCall 被截斷的輸入", () => {
  it("截斷的 JSON 不拋例外，目標用字串本身", () => {
    const cut = '{"file_path":"/a/very/long/pa';
    expect(() => describeCall(call("Read", cut))).not.toThrow();
    expect(describeCall(call("Read", cut))).toEqual({ verb: "讀", target: cut });
  });
  it("被截短的寫檔、讀、改顯示檔名", () => {
    const cut = '{"file_path":"/a/b.ts","content":"export const x = 1;\\nexport const y';
    expect(describeCall(call("Write", cut))).toEqual({ verb: "寫", target: "/a/b.ts" });
    expect(describeCall(call("Read", cut))).toEqual({ verb: "讀", target: "/a/b.ts" });
    expect(describeCall(call("Edit", cut))).toEqual({ verb: "改", target: "/a/b.ts" });
  });
  it("檔名有跳脫字元時還原", () => {
    const cut = '{"file_path":"/a/\\"q\\".ts","content":"xx';
    expect(describeCall(call("Write", cut))).toEqual({ verb: "寫", target: '/a/"q".ts' });
  });
  it("截斷的 Bash 仍是指令，目標是字串本身", () => {
    const cut = '{"command":"gh issue vi';
    expect(describeCall(call("Bash", cut))).toEqual({ verb: "指令", target: cut });
  });
  it("截斷的 Grep 用字串本身", () => {
    const cut = '{"pattern":"fo';
    expect(describeCall(call("Grep", cut))).toEqual({ verb: "搜尋", target: cut });
  });
});

describe("formatTokensShort", () => {
  it("100 萬以上寫 N 萬", () => {
    expect(formatTokensShort(1_100_000)).toBe("110 萬");
    expect(formatTokensShort(1_000_000)).toBe("100 萬");
  });
  it("萬以下照 formatTokens", () => {
    expect(formatTokensShort(999_999)).toBe("999,999");
    expect(formatTokensShort(32_435)).toBe("32,435");
  });
});

describe("summaryLine", () => {
  it("全部都有", () => {
    expect(summaryLine(record(), 26, 1)).toEqual([
      "26 個動作",
      "1 個失敗",
      "Sonnet 5.5",
      "token 110 萬",
      "約 $0.31",
    ]);
  });
  it("失敗 0 不寫失敗那一段", () => {
    expect(summaryLine(record(), 3, 0)).not.toContain("0 個失敗");
    expect(summaryLine(record(), 3, 0).join()).not.toContain("後來過了");
    expect(summaryLine(record(), 9, 1, 2).slice(0, 3)).toEqual(["9 個動作", "1 個失敗", "2 個後來過了"]);
    expect(summaryLine(record(), 9, 0, 2).slice(0, 2)).toEqual(["9 個動作", "2 個後來過了"]);
    expect(summaryLine(record(), 3, 0)[1]).toBe("Sonnet 5.5");
  });
  it("模型 null 不寫", () => {
    expect(summaryLine(record({ model: null }), 3, 0)).toEqual(["3 個動作", "token 110 萬", "約 $0.31"]);
  });
  it("token null 不寫", () => {
    const r = record({ total: { cost_usd: 0.31, duration_ms: null, tokens: null } });
    expect(summaryLine(r, 3, 0)).toEqual(["3 個動作", "Sonnet 5.5", "約 $0.31"]);
  });
  it("費用 null 不寫", () => {
    const r = record({
      total: { cost_usd: null, duration_ms: null, tokens: { input: 1, output: 2, cache_read: 3, cache_creation: 4 } },
    });
    expect(summaryLine(r, 3, 0)).toEqual(["3 個動作", "Sonnet 5.5", "token 10"]);
  });
  it("total 整個是 null 不寫 token 與費用", () => {
    expect(summaryLine(record({ total: null }), 3, 0)).toEqual(["3 個動作", "Sonnet 5.5"]);
  });
  it("跑著：寫 token 還在算，不寫 token 與費用", () => {
    expect(summaryLine(record({ alive: "running", outcome: null }), 17, 0)).toEqual([
      "17 個動作",
      "Sonnet 5.5",
      "token 還在算",
    ]);
  });
});
