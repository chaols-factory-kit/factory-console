// 對照 .factory/dispatch.py（只讀）。派工的規則改了，這一支要紅。
// 取不出來也是紅：不默默通過。

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AWAITING_CHILDREN_PHASE, BLOCK_RE, SPEC_NO_READ_PHASES, SPEC_PREAPPROVED_PHASES, WAIT_FOR_BLOCKERS } from "../server/line/place.ts";
import { DISPATCH_CHILDREN_TEXT, DISPATCH_MERGING_TEXT, DISPATCH_SPAWNING_CONDITION, DISPATCH_SPAWNING_TEXT } from "./waiting-on.ts";

const HINT = "派工的規則改了，要對照更新";

export interface DispatchRules {
  waitForBlockers: string[];
  noReadPhases: string[];
  preapprovedPhases: string[];
}

const strings = (s: string): string[] => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);

// 從 dispatch.py 的原始碼取出兩條規則。取不出來就丟錯，訊息寫明原因。
export function extractRules(src: string): DispatchRules {
  const wait = /^WAIT_FOR_BLOCKERS\s*=\s*\{([^}]*)\}/m.exec(src);
  if (!wait) throw new Error(`取不出 WAIT_FOR_BLOCKERS。${HINT}`);

  const fn = /def spec_reads_code\(spec\):([\s\S]*?)(?=\n(?:def |class |[A-Za-z_]))/.exec(src);
  if (!fn) throw new Error(`取不出 spec_reads_code。${HINT}`);
  const body = fn[1]!;

  const noRead = /if phase in \(([^)]*)\):\s*\n\s*return False/.exec(body);
  const pre = /if phase in \(([^)]*)\):\s*\n\s*return bool\(spec\.get\("preapproved"\)\)/.exec(body);
  if (!noRead) throw new Error(`取不出 spec_reads_code 裡不用等的 phase。${HINT}`);
  if (!pre) throw new Error(`取不出 spec_reads_code 裡看 preapproved 的 phase。${HINT}`);
  if (!/^\s*if not spec:\s*\n\s*return False/m.test(body)) throw new Error(`spec_reads_code 沒有「沒有 spec 就不等」的那一條。${HINT}`);
  if (!/^\s*return True\s*$/m.test(body)) throw new Error(`spec_reads_code 沒有「其餘都要等」的那一條。${HINT}`);

  const waitForBlockers = strings(wait[1]!.replace(/'/g, '"'));
  if (waitForBlockers.length === 0) throw new Error(`WAIT_FOR_BLOCKERS 是空的。${HINT}`);
  return {
    waitForBlockers,
    noReadPhases: strings(noRead[1]!),
    preapprovedPhases: strings(pre[1]!),
  };
}

export interface ChildrenRules {
  phase: string;
  childrenText: string;
  spawningCondition: string;
  spawningText: string;
  mergingText: string;
  blockRe: string;
}

// 從 dispatch.py 的「在等子任務」那一段取出五項，再加 BLOCK_RE。取不出來就丟錯，訊息寫明是哪一項。
export function extractChildrenRules(src: string): ChildrenRules {
  const seg = /kids = ""\n\s*if spec and spec\.get\("phase"\) == "([^"]+)":([\s\S]*?)\n\s*if skill in WAIT_FOR_BLOCKERS/.exec(src);
  if (!seg) throw new Error(`取不出 implementing 那一段（spec.get("phase") == ...）。${HINT}`);
  const body = seg[2]!;

  const children = /不派工。(在等子任務) /.exec(body);
  if (!children) throw new Error(`取不出「在等子任務」字樣。${HINT}`);
  const cond = /if (blocks and total < blocks):/.exec(body);
  if (!cond) throw new Error(`取不出補開的條件（blocks and total < blocks）。${HINT}`);
  const spawn = /(子任務只開了)/.exec(body);
  if (!spawn) throw new Error(`取不出「子任務只開了」字樣。${HINT}`);
  const merge = /不派工。(子任務都關了，但)/.exec(body);
  if (!merge) throw new Error(`取不出「子任務都關了，但」字樣。${HINT}`);
  const re = /^BLOCK_RE = re\.compile\(r"([^"]*)"/m.exec(src);
  if (!re) throw new Error(`取不出 BLOCK_RE。${HINT}`);

  return {
    phase: seg[1]!,
    childrenText: children[1]!,
    spawningCondition: cond[1]!,
    spawningText: spawn[1]!,
    mergingText: merge[1]!,
    blockRe: re[1]!,
  };
}

const sorted = (a: readonly string[]) => [...a].sort();
const ours = (): DispatchRules => ({
  waitForBlockers: sorted(WAIT_FOR_BLOCKERS),
  noReadPhases: sorted(SPEC_NO_READ_PHASES),
  preapprovedPhases: sorted(SPEC_PREAPPROVED_PHASES),
});
const normalize = (r: DispatchRules): DispatchRules => ({
  waitForBlockers: sorted(r.waitForBlockers),
  noReadPhases: sorted(r.noReadPhases),
  preapprovedPhases: sorted(r.preapprovedPhases),
});

const oursChildren = (): ChildrenRules => ({
  phase: AWAITING_CHILDREN_PHASE,
  childrenText: DISPATCH_CHILDREN_TEXT,
  spawningCondition: DISPATCH_SPAWNING_CONDITION,
  spawningText: DISPATCH_SPAWNING_TEXT,
  mergingText: DISPATCH_MERGING_TEXT,
  blockRe: BLOCK_RE.source,
});

const dispatchPath =resolve(import.meta.dirname, "..", "..", ".factory", "dispatch.py");
const real = readFileSync(dispatchPath, "utf8");

describe("對照 .factory/dispatch.py", () => {
  it("WAIT_FOR_BLOCKERS 與 spec_reads_code 的三條判斷，與 place.ts 的常數一致", () => {
    expect(normalize(extractRules(real))).toEqual(ours());
  });

  it("比對的一側改掉就紅：派工多一個要等的站", () => {
    const fake = real.replace(/WAIT_FOR_BLOCKERS = \{"fac-implement", "fac-spec"\}/, 'WAIT_FOR_BLOCKERS = {"fac-implement", "fac-spec", "fac-verify"}');
    expect(fake).not.toBe(real);
    expect(normalize(extractRules(fake))).not.toEqual(ours());
  });

  it("比對的一側改掉就紅：派工讓 implementing 也要等", () => {
    const fake = real.replace('if phase in ("implementing", "done"):', 'if phase in ("done",):');
    expect(fake).not.toBe(real);
    expect(normalize(extractRules(fake))).not.toEqual(ours());
  });

  it("比對的一側改掉就紅：派工讓 initialized 不再看 preapproved", () => {
    const fake = real.replace('("", "initialized")', '("",)');
    expect(fake).not.toBe(real);
    expect(normalize(extractRules(fake))).not.toEqual(ours());
  });

  it("取不出來就紅，並寫明要對照更新", () => {
    expect(() => extractRules(real.replace("WAIT_FOR_BLOCKERS", "WAIT_FOR_OTHERS"))).toThrow(HINT);
    expect(() => extractRules(real.replace("def spec_reads_code(spec):", "def spec_needs_code(spec):"))).toThrow(HINT);
    expect(() => extractRules(real.replace('if phase in ("implementing", "done"):', "if phase == 'done':"))).toThrow(HINT);
    expect(() => extractRules(real.replace("    if not spec:\n        return False\n    phase", "    phase"))).toThrow(HINT);
  });
});

describe("對照 .factory/dispatch.py：母任務在等子任務", () => {
  it("phase、字樣、補開的條件、BLOCK_RE 與 place.ts、waiting-on.ts 一致", () => {
    expect(extractChildrenRules(real)).toEqual(oursChildren());
  });

  // 每一項都換掉一次，要看得到不一致。字串替換只在測試內，不動檔案。
  const swaps: [string, string, string][] = [
    ["phase", 'kids = ""\n        if spec and spec.get("phase") == "implementing":', 'kids = ""\n        if spec and spec.get("phase") == "done":'],
    ["在等子任務", "不派工。在等子任務 ", "不派工。等子任務 "],
    ["補開的條件", "total = got[1]\n            if blocks and total < blocks:", "total = got[1]\n            if blocks and total <= blocks:"],
    ["子任務只開了", "子任務只開了", "只開了子任務"],
    ["子任務都關了，但", "不派工。子任務都關了，但", "不派工。子任務關完了，但"],
    ["BLOCK_RE", 'r"^- \\[[ xX]\\] (\\d+)\\. "', 'r"^- \\[[ xX]\\] (\\d+)[.] "'],
  ];
  it.each(swaps)("把 dispatch.py 的「%s」改掉就紅", (_name, from, to) => {
    const fake = real.replace(from, to);
    expect(fake).not.toBe(real);
    let rules: ChildrenRules | Error;
    try {
      rules = extractChildrenRules(fake);
    } catch (e) {
      rules = e as Error;
    }
    // 取不出來（丟錯）或取出來的跟我們的不一樣，兩種都是紅。
    expect(rules instanceof Error || JSON.stringify(rules) !== JSON.stringify(oursChildren())).toBe(true);
  });

  it("取不出來丟的錯訊息寫明是哪一項", () => {
    const cases: [string, string, string][] = [
      ["implementing 那一段", 'kids = ""\n', 'kids = None\n'],
      ["在等子任務", "不派工。在等子任務 ", "不派工。等子任務 "],
      ["補開的條件", "total = got[1]\n            if blocks and total < blocks:", "total = got[1]\n            if total < blocks:"],
      ["子任務只開了", "子任務只開了", "只開了子任務"],
      ["子任務都關了，但", "不派工。子任務都關了，但", "不派工。子任務關完了，但"],
      ["BLOCK_RE", "BLOCK_RE = re.compile(", "BLOCK_PATTERN = re.compile("],
    ];
    for (const [name, from, to] of cases) {
      const fake = real.replace(from, to);
      expect(fake).not.toBe(real);
      expect(() => extractChildrenRules(fake)).toThrow(name);
    }
  });
});
