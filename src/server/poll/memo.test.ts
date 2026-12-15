import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PullInfo, SpecFile, TimelineEvent } from "../source/types.ts";
import { createMemo } from "./memo.ts";

const NOW = "2026-01-10T12:00:00Z";
const OLD = "2026-01-01T00:00:00Z";
const RECENT = "2026-01-10T11:59:55Z"; // 距 NOW 5 秒

const ev = (n: number): TimelineEvent[] => [{ type: "closed", at: `t${n}`, actor: "u" }];

function counter<T>(value: () => T) {
  let n = 0;
  return {
    read: async () => {
      n++;
      return value();
    },
    get count() {
      return n;
    },
  };
}

describe("memo：時間線", () => {
  it("同一個鍵第二次不呼叫讀取函式", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    await memo.timeline(1, OLD, NOW, r.read);
    expect(await memo.timeline(1, OLD, NOW, r.read)).toEqual(ev(1));
    expect(r.count).toBe(1);
  });

  it("updated_at 變了就重讀", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    await memo.timeline(1, OLD, NOW, r.read);
    await memo.timeline(1, "2026-01-02T00:00:00Z", NOW, r.read);
    expect(r.count).toBe(2);
  });

  it("updated_at 距 now 不到 10 秒，兩次都讀", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    await memo.timeline(1, RECENT, NOW, r.read);
    await memo.timeline(1, RECENT, NOW, r.read);
    expect(r.count).toBe(2);
  });

  it("updated_at 剛好超過 10 秒才存", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    const at = "2026-01-10T11:59:49Z"; // 11 秒
    await memo.timeline(1, at, NOW, r.read);
    await memo.timeline(1, at, NOW, r.read);
    expect(r.count).toBe(1);
  });

  it("沒有 updated_at 或讀不懂就不存", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    await memo.timeline(1, undefined, NOW, r.read);
    await memo.timeline(1, undefined, NOW, r.read);
    await memo.timeline(2, "不是時間", NOW, r.read);
    await memo.timeline(2, "不是時間", NOW, r.read);
    expect(r.count).toBe(4);
  });

  it("不同任務各自一格", async () => {
    const memo = createMemo();
    const r = counter(() => ev(1));
    await memo.timeline(1, OLD, NOW, r.read);
    await memo.timeline(2, OLD, NOW, r.read);
    expect(r.count).toBe(2);
  });
});

const pull = (state: PullInfo["state"], updated_at = OLD): PullInfo => ({
  number: 7,
  title: "p",
  body: "",
  branch: "b",
  state,
  head_sha: "s",
  ci: "none",
  reviews: [],
  comments: [],
  updated_at,
});

describe("memo：PR 細節", () => {
  it("已合併的 PR 第二次不呼叫讀取函式", async () => {
    const m = createMemo().forRead(NOW);
    const r = counter(() => pull("merged"));
    await m.pull(7, OLD, "merged", r.read);
    await m.pull(7, OLD, "merged", r.read);
    expect(r.count).toBe(1);
  });

  it("已關的 PR 也存", async () => {
    const m = createMemo().forRead(NOW);
    const r = counter(() => pull("closed"));
    await m.pull(7, OLD, "closed", r.read);
    await m.pull(7, OLD, "closed", r.read);
    expect(r.count).toBe(1);
  });

  it("開著的 PR 的細節不進暫存", async () => {
    const m = createMemo().forRead(NOW);
    const r = counter(() => pull("open"));
    await m.pull(7, OLD, "open", r.read);
    await m.pull(7, OLD, "open", r.read);
    expect(r.count).toBe(2);
  });

  it("updated_at 變了就重讀；不到 10 秒兩次都讀", async () => {
    const memo = createMemo();
    const r = counter(() => pull("merged"));
    await memo.forRead(NOW).pull(7, OLD, "merged", r.read);
    await memo.forRead(NOW).pull(7, "2026-01-02T00:00:00Z", "merged", r.read);
    expect(r.count).toBe(2);
    await memo.forRead(NOW).pull(8, RECENT, "merged", r.read);
    await memo.forRead(NOW).pull(8, RECENT, "merged", r.read);
    expect(r.count).toBe(4);
  });
});

describe("memo：規格檔案內容", () => {
  const files: SpecFile[] = [
    { path: "specs/a/x.md", content: "X", sha: "s1" },
    { path: "specs/a/y.md", content: "Y", sha: "s2" },
  ];

  it("永遠存，用 sha 取", () => {
    const memo = createMemo();
    memo.rememberSpecs(files);
    expect([...memo.knownSpecs()]).toEqual([
      ["s1", "X"],
      ["s2", "Y"],
    ]);
  });

  it("只留這一次還在的 sha", () => {
    const memo = createMemo();
    memo.rememberSpecs(files);
    memo.rememberSpecs([files[0] as SpecFile]);
    expect([...memo.knownSpecs().keys()]).toEqual(["s1"]);
  });

  it("檔案連路徑一起留，換成這一次的", () => {
    const memo = createMemo();
    expect(memo.knownSpecFiles()).toEqual([]);
    memo.rememberSpecs(files);
    expect(memo.knownSpecFiles().map((f) => f.path)).toEqual(["specs/a/x.md", "specs/a/y.md"]);
    memo.rememberSpecs([files[0] as SpecFile]);
    expect(memo.knownSpecFiles().map((f) => f.path)).toEqual(["specs/a/x.md"]);
  });
});

describe("memo：只在記憶體", () => {
  it("沒有 node:fs 的 import", () => {
    const src = readFileSync(join(import.meta.dirname, "memo.ts"), "utf8");
    expect(src).not.toMatch(/node:fs/);
    expect(src).not.toMatch(/from ["']fs["']/);
  });
});
