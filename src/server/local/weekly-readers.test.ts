import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readDispatchRows } from "./dispatch-rounds-full.ts";
import { readFactoryCommits } from "./factory-commits.ts";
import { readLogRows } from "./factory-log.ts";
import { createFsCache } from "./fs-cache.ts";

function tmp(name: string, content: string): string {
  const p = join(mkdtempSync(join(tmpdir(), "weekly-")), name);
  writeFileSync(p, content);
  return p;
}

describe("readDispatchRows", () => {
  it("壞行略過；running 數字與陣列都收；halt 空字串當 null；wait 沒有是 null", () => {
    const p = tmp(
      "d.jsonl",
      [
        JSON.stringify({ at: "2026-12-10T00:00:00Z", running: 2, halt: "", machine: { cpu: { wait: 0.5 } } }),
        "不是 json",
        JSON.stringify({ at: "2026-12-10T00:02:00Z", running: [1, 2], halt: "usage-limit" }),
        JSON.stringify({ at: "2026-12-10T00:04:00Z", running: [], halt: null, machine: { cpu: { wait: null } } }),
        JSON.stringify({ at: "壞日期" }),
        "",
      ].join("\n"),
    );
    const rows = readDispatchRows(p, createFsCache())!;
    expect(rows.map((r) => [r.running, r.halt, r.wait])).toEqual([
      [true, null, 0.5],
      [true, "usage-limit", null],
      [false, null, null],
    ]);
  });
  it("簽名沒變不重讀也不重解析，回同一份清單", () => {
    const p = tmp("d.jsonl", JSON.stringify({ at: "2026-12-10T00:00:00Z", running: 1 }));
    let reads = 0;
    const cache = createFsCache({
      fs: {
        readFileSync: ((...a: Parameters<typeof readFileSync>) => {
          reads += 1;
          return (readFileSync as (...x: unknown[]) => unknown)(...a);
        }) as typeof readFileSync,
      },
    });
    const a = readDispatchRows(p, cache);
    const b = readDispatchRows(p, cache);
    expect(reads).toBe(1);
    expect(b).toBe(a);
  });
  it("讀不到回 null", () => {
    expect(readDispatchRows("/nope/none.jsonl", createFsCache())).toBeNull();
  });
});

describe("readLogRows", () => {
  it("解析「## 帳」底下的表，取日期與訊號；日期壞、欄位少略過", () => {
    const p = tmp(
      "log.md",
      [
        "# log",
        "| 2026-01-01 | x | 不在帳底下 | y |",
        "## 帳",
        "",
        "| 日期 | 層 | 訊號 | 改了什麼 |",
        "|---|---|---|---|",
        "| 2026-12-06 | skill | 訊號甲 | 改甲 |",
        "| 壞日期 | skill | 訊號乙 | 改乙 |",
        "| 2026-12-07 | skill |",
        "## 別的",
        "| 2026-12-08 | skill | 不要 | z |",
      ].join("\n"),
    );
    expect(readLogRows(p, createFsCache())!.map((r) => [r.date, r.title])).toEqual([["2026-12-06", "訊號甲"]]);
  });
  it("沒有那一節回空清單；讀不到回 null", () => {
    expect(readLogRows(tmp("log.md", "# 沒有帳\n"), createFsCache())).toEqual([]);
    expect(readLogRows("/nope/log.md", createFsCache())).toBeNull();
  });
  it("「補記」與「帳」兩節都讀，照檔案順序", () => {
    const p = tmp(
      "log.md",
      [
        "## 補記",
        "| 2026-12-07 | skill | 補記的訊號 | 改 | 標題 | | | | | |",
        "## 量測",
        "| 2026-12-09 | 1 | 2 | 3 |",
        "## 帳",
        "| 2026-12-06 | skill | 帳的訊號 | 改甲 |",
      ].join("\n"),
    );
    expect(readLogRows(p, createFsCache())!.map((r) => [r.date, r.title])).toEqual([
      ["2026-12-07", "補記的訊號"],
      ["2026-12-06", "帳的訊號"],
    ]);
  });
  it("欄內的 \\| 不切欄；標題依序取訊號、標題，都空是「當時沒有記」", () => {
    const p = tmp(
      "log.md",
      [
        "## 帳",
        "| 2026-12-06 | skill | 甲 \\| 乙 | 改 |",
        "| 2026-12-07 | skill | | 改 | 白話標題 | | | | | |",
        "| 2026-12-08 | | | | | | | | | |",
        "| 2026-12-09 | skill | | 改 |",
      ].join("\n"),
    );
    expect(readLogRows(p, createFsCache())!.map((r) => r.title)).toEqual(["甲 | 乙", "白話標題", "當時沒有記", "當時沒有記"]);
  });
});

describe("readFactoryCommits", () => {
  it("路徑只有 factory.json，只取 sha 與時間", () => {
    let args: string[] = [];
    const out = readFactoryCommits(
      "/repo",
      Date.parse("2026-12-01T00:00:00Z"),
      Date.parse("2026-12-10T00:00:00Z"),
      (a) => {
        args = a;
        return "abcdef1234567 2026-12-05T10:00:00+08:00 不該有的訊息\nabcdef1234567 2026-12-05T10:00:00+08:00\n";
      },
    );
    expect(args.slice(-2)).toEqual(["--", ".factory/factory.json"]);
    expect(args).toContain("--format=%H %cI");
    expect(out).toEqual([{ sha: "abcdef1234567", at: Date.parse("2026-12-05T10:00:00+08:00") }]);
  });
  it("git log 失敗回 null，不丟錯", () => {
    expect(
      readFactoryCommits("/repo", 0, 1, () => {
        throw new Error("boom");
      }),
    ).toBeNull();
  });
});
