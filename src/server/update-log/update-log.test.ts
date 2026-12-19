import { describe, expect, it } from "vitest";
import type { IssueRef, PullInfo, SpecFile } from "../source/types.ts";
import { composeUpdateLog, evidencePullNumbers, parseSpecUpdate, parseTaskUpdate } from "./update-log.ts";

let n = 0;
const issue = (number: number, over: Partial<IssueRef> = {}): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "closed",
  labels: ["fac-kind-feature"],
  created_at: "2026-12-01T00:00:00Z",
  closed_at: `2026-12-10T0${(n++ % 9) + 1}:00:00Z`,
  ...over,
});
const pull = (number: number, over: Partial<PullInfo> = {}): PullInfo => ({
  number: 1000 + number,
  title: "",
  body: "",
  branch: `task/${number}`,
  state: "merged",
  head_sha: "x",
  ci: "success",
  reviews: [],
  comments: [],
  ...over,
});
const specJson = (name: string, num: number, phase = "done"): SpecFile => ({
  path: `specs/${name}/spec.json`,
  content: JSON.stringify({ issue: num, phase }),
  sha: `s-${name}`,
});
const update = (name: string, body: unknown): SpecFile => ({
  path: `specs/${name}/update.json`,
  content: typeof body === "string" ? body : JSON.stringify(body),
  sha: `u-${name}`,
});
const taskFile = (num: number, body: unknown): SpecFile => ({
  path: `docs/update-log/${num}.json`,
  content: typeof body === "string" ? body : JSON.stringify(body),
  sha: `t-${num}`,
});
const good = { title: "白話標題", summary: "一兩句說明", minor: false };

describe("composeUpdateLog", () => {
  it("已關且有已合併的 PR 才放；開著的、沒合併的、PR 只開著的都不放", () => {
    const issues = [
      issue(1),
      issue(2, { state: "open", closed_at: undefined }),
      issue(3),
      issue(4),
    ];
    const pulls = [pull(1), pull(2), pull(3, { state: "closed" }), pull(4, { state: "open" })];
    expect(composeUpdateLog(issues, pulls, []).map((i) => i.issue)).toEqual([1]);
  });

  it("沒有 PR 的已關任務不放", () => {
    expect(composeUpdateLog([issue(1)], [], [])).toEqual([]);
  });

  it("fac-kind-chore 排除", () => {
    const out = composeUpdateLog([issue(1, { labels: ["fac-kind-chore"] }), issue(2)], [pull(1), pull(2)], []);
    expect(out.map((i) => i.issue)).toEqual([2]);
  });

  it("沒有類型標籤的不放", () => {
    expect(composeUpdateLog([issue(1, { labels: [] })], [pull(1)], [])).toEqual([]);
  });

  it("類型照 fac-kind-*：feature、bug、copy", () => {
    const issues = [
      issue(1, { labels: ["fac-kind-feature"] }),
      issue(2, { labels: ["fac-kind-bug"] }),
      issue(3, { labels: ["fac-kind-copy"] }),
    ];
    const out = composeUpdateLog(issues, [pull(1), pull(2), pull(3)], []);
    expect(Object.fromEntries(out.map((i) => [i.issue, i.kind]))).toEqual({ 1: "feature", 2: "bug", 3: "copy" });
  });

  it("有 parent 的不放，標題不是「第 K 塊：」也一樣", () => {
    const out = composeUpdateLog([issue(1, { parent: 9 }), issue(2)], [pull(1), pull(2)], []);
    expect(out.map((i) => i.issue)).toEqual([2]);
  });

  it("沒有 parent 而標題有「第 2 塊：」、有已合併的 PR：照列", () => {
    const out = composeUpdateLog([issue(1, { title: "某功能 第 2 塊：收尾" })], [pull(1)], []);
    expect(out.map((i) => i.issue)).toEqual([1]);
  });

  it("有規格、done、pulls 裡完全沒有它的 PR：列出", () => {
    const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", good)]);
    expect(out.map((i) => i.issue)).toEqual([1]);
  });

  it("有規格、主任務開著：不放", () => {
    const out = composeUpdateLog([issue(1, { state: "open", closed_at: undefined })], [], [specJson("a", 1)]);
    expect(out).toEqual([]);
  });

  it("有規格而 phase 不是 done 不放（即使主任務已關）", () => {
    const files = [specJson("a", 1, "implementing"), update("a", good), specJson("b", 2, "done"), update("b", good)];
    const out = composeUpdateLog([issue(1), issue(2)], [], files);
    expect(out.map((i) => i.issue)).toEqual([2]);
  });

  it("有規格、update.json 有、minor false：一般的則，帶標題與說明與規格名", () => {
    const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", good)]);
    expect(out).toEqual([
      {
        issue: 1,
        title: "白話標題",
        summary: "一兩句說明",
        kind: "feature",
        tier: null,
        severity: null,
        shipped_at: expect.any(String),
        spec: "a",
        minor: false,
        missing: false,
        evidence: [],
      },
    ]);
  });

  it("evidence：主任務與子任務每個已合併 PR 各挑一次，接起來；沒合併的不算；沒有內容回 []", () => {
    const issues = [issue(1), issue(2, { parent: 1 }), issue(3, { parent: 1 })];
    const pulls = [
      pull(1, { head_sha: "aaa1111" }),
      pull(2, { head_sha: "bbb2222" }),
      pull(3, { head_sha: "ccc3333", state: "open" }),
    ];
    const ev = new Map([
      [1001, [{ name: "aaa1111/shots/a.png", size: 1 }]],
      [1002, [{ name: "bbb2222/run1/v.webm", size: 1 }, { name: "bbb2222/shots/b.png", size: 1 }]],
      [1003, [{ name: "ccc3333/shots/c.png", size: 1 }]],
    ]);
    const out = composeUpdateLog(issues, pulls, [], ev);
    expect(out).toHaveLength(1);
    expect(out[0]?.evidence.map((e) => e.path)).toEqual([
      "aaa1111/shots/a.png",
      "bbb2222/shots/b.png",
      "bbb2222/run1/v.webm",
    ]);
    expect(out[0]?.evidence.map((e) => e.pull)).toEqual([1001, 1002, 1002]);
    expect(composeUpdateLog(issues, pulls, [], new Map())[0]?.evidence).toEqual([]);
  });

  it("evidencePullNumbers：只列已關主任務與它子任務的已合併 PR", () => {
    const issues = [issue(1), issue(2, { parent: 1 }), issue(5, { state: "open", closed_at: undefined })];
    const pulls = [pull(1), pull(2), pull(5), pull(9, { state: "closed" })];
    expect(evidencePullNumbers(issues, pulls)).toEqual([1001, 1002]);
  });

  it("minor true 進小事：minor、不是漏寫、說明是空的", () => {
    const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", { ...good, minor: true })]);
    expect(out[0]).toMatchObject({ minor: true, missing: false, summary: "", title: "白話標題", spec: "a" });
  });

  it("有規格而漏寫：仍是一般的則，標題用任務原本的，missing", () => {
    const out = composeUpdateLog([issue(1, { title: "原本的標題" })], [], [specJson("a", 1)]);
    expect(out[0]).toMatchObject({ minor: false, missing: true, title: "原本的標題", summary: "", spec: "a" });
  });

  it("沒規格、<N>.json 有：小事，標題用它，不是漏寫", () => {
    const out = composeUpdateLog([issue(1)], [pull(1)], [taskFile(1, { title: "小修好了" })]);
    expect(out[0]).toMatchObject({ minor: true, missing: false, title: "小修好了", summary: "", spec: null });
  });

  it("沒規格而漏寫：小事，標題用任務原本的，missing", () => {
    const out = composeUpdateLog([issue(1, { title: "原本的標題" })], [pull(1)], []);
    expect(out[0]).toMatchObject({ minor: true, missing: true, title: "原本的標題", spec: null });
  });

  it("壞掉的 JSON、欄位缺、型別不對：當漏寫，不丟例外", () => {
    const bads: unknown[] = [
      "{ 壞掉",
      "[]",
      "null",
      {},
      { title: "只有標題" },
      { title: "x", summary: "y" },
      { title: "x", summary: "y", minor: "false" },
      { title: 3, summary: "y", minor: false },
      { title: "", summary: "y", minor: false },
    ];
    for (const bad of bads) {
      const out = composeUpdateLog([issue(1, { title: "原標題" })], [], [specJson("a", 1), update("a", bad)]);
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ missing: true, title: "原標題" });
    }
    for (const bad of ["{ 壞掉", "[]", {}, { title: 5 }, { title: "  " }]) {
      const out = composeUpdateLog([issue(1, { title: "原標題" })], [pull(1)], [taskFile(1, bad)]);
      expect(out[0]).toMatchObject({ missing: true, title: "原標題", minor: true });
    }
  });

  it("壞掉的 spec.json：當沒有規格（走沒規格那一條），不丟例外", () => {
    const broken: SpecFile = { path: "specs/a/spec.json", content: "{ 壞", sha: "x" };
    const out = composeUpdateLog([issue(1)], [pull(1)], [broken]);
    expect(out[0]).toMatchObject({ spec: null, minor: true, missing: true });
  });

  it("輸出依 shipped_at 由新到舊", () => {
    const issues = [
      issue(1, { closed_at: "2026-12-08T10:00:00Z" }),
      issue(2, { closed_at: "2026-12-10T10:00:00Z" }),
      issue(3, { closed_at: "2026-12-09T10:00:00Z" }),
    ];
    const out = composeUpdateLog(issues, [pull(1), pull(2), pull(3)], []);
    expect(out.map((i) => i.issue)).toEqual([2, 3, 1]);
  });

  it("shipped_at 是任務關掉的時間", () => {
    const out = composeUpdateLog([issue(1, { closed_at: "2026-12-10T10:00:00Z" })], [pull(1)], []);
    expect(out[0]?.shipped_at).toBe("2026-12-10T10:00:00Z");
  });
});

describe("parse", () => {
  it("parseSpecUpdate 與 parseTaskUpdate 合法的回值，不合法的回 null", () => {
    expect(parseSpecUpdate(JSON.stringify(good))).toEqual({ ...good, tier: null });
    expect(parseSpecUpdate("nope")).toBeNull();
    expect(parseTaskUpdate('{"title":"a"}')).toEqual({ title: "a" });
    expect(parseTaskUpdate("nope")).toBeNull();
  });
});

describe("tier", () => {
  for (const tier of ["added", "improved", "fixed"] as const) {
    it(`合法值 ${tier} 帶出來`, () => {
      const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", { ...good, tier })]);
      expect(out[0]?.tier).toBe(tier);
      expect(out[0]?.missing).toBe(false);
    });
  }

  for (const bad of ["new", "", 3, null, ["added"], "ADDED"]) {
    it(`壞值 ${JSON.stringify(bad)} 是 null，其他欄位照讀，不當漏寫`, () => {
      const out = composeUpdateLog([issue(1, { title: "原標題" })], [], [specJson("a", 1), update("a", { ...good, tier: bad })]);
      expect(out[0]?.tier).toBeNull();
      expect(out[0]?.missing).toBe(false);
      expect(out[0]?.title).toBe("白話標題");
      expect(out[0]?.summary).toBe("一兩句說明");
    });
  }

  it("缺 tier 是 null，missing 是 false", () => {
    const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", good)]);
    expect(out[0]?.tier).toBeNull();
    expect(out[0]?.missing).toBe(false);
  });

  it("壞的 tier 不影響 minor", () => {
    const out = composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", { ...good, minor: true, tier: "zzz" })]);
    expect(out[0]).toMatchObject({ minor: true, missing: false, tier: null });
  });

  it("update.json 壞掉或沒有：tier 是 null，仍是漏寫", () => {
    expect(composeUpdateLog([issue(1)], [], [specJson("a", 1), update("a", "nope")])[0]).toMatchObject({ tier: null, missing: true });
    expect(composeUpdateLog([issue(1)], [], [specJson("a", 1)])[0]).toMatchObject({ tier: null, missing: true });
  });

  it("沒有規格的任務 tier 是 null", () => {
    expect(composeUpdateLog([issue(1)], [pull(1)], [])[0]?.tier).toBeNull();
  });
});

describe("severity", () => {
  const sev = (l: string) => [`fac-sev-${l}`, "fac-kind-feature"];
  const withSpec = [specJson("a", 1), update("a", good)];

  it("有規格：主任務一般、子任務重大 → 重大", () => {
    const issues = [issue(1, { labels: sev("normal") }), issue(2, { parent: 1, labels: sev("major") })];
    expect(composeUpdateLog(issues, [], withSpec)[0]?.severity).toBe("major");
  });

  it("有規格：主任務比子任務高也取最高", () => {
    const issues = [issue(1, { labels: sev("important") }), issue(2, { parent: 1, labels: sev("notice") })];
    expect(composeUpdateLog(issues, [], withSpec)[0]?.severity).toBe("important");
  });

  it("有規格：讀不到的那一筆略過", () => {
    const issues = [
      issue(1, { labels: ["fac-kind-feature"] }),
      issue(2, { parent: 1, labels: ["fac-sev-normal", "fac-sev-major"] }),
      issue(3, { parent: 1, labels: sev("notice") }),
    ];
    expect(composeUpdateLog(issues, [], withSpec)[0]?.severity).toBe("notice");
  });

  it("別的主任務的子任務不算", () => {
    const issues = [issue(1, { labels: sev("normal") }), issue(2, { parent: 9, labels: sev("major") })];
    expect(composeUpdateLog(issues, [], withSpec)[0]?.severity).toBe("normal");
  });

  it("沒有規格：只看自己", () => {
    const issues = [issue(1, { labels: sev("important") }), issue(2, { parent: 1, labels: sev("major") })];
    expect(composeUpdateLog(issues, [pull(1)], [])[0]?.severity).toBe("important");
  });

  it("所有等級都讀不到是 null", () => {
    const issues = [issue(1, { labels: ["fac-kind-feature"] }), issue(2, { parent: 1, labels: ["fac-sev-normal", "fac-sev-notice"] })];
    expect(composeUpdateLog(issues, [], withSpec)[0]?.severity).toBeNull();
    expect(composeUpdateLog([issue(1)], [pull(1)], [])[0]?.severity).toBeNull();
  });
});
