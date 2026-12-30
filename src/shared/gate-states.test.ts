// specs/task-decide-mode/design.md 第 6 節「每一關的狀態」那張表，一列至少一個測試。
import { describe, expect, it } from "vitest";
import { gateStates } from "./gate-states.ts";
import type { EffectiveGates, GateCell, GateFacts, GateSpecFacts } from "./model.ts";

const STOP: Record<string, GateCell> = { requirements: "stop", design: "stop", tasks: "stop", review: "stop", verify: "stop" };

const eff = (cells: Partial<Record<string, GateCell>> = {}, verifyFrom: "own" | "parent" | "default" = "own"): EffectiveGates => ({
  cells: { ...STOP, ...cells } as Record<string, GateCell>,
  source: "own",
  from: { requirements: "own", design: "own", tasks: "own", review: "own", verify: verifyFrom },
  unread: null,
});

const facts = (over: Partial<GateFacts> = {}): GateFacts => ({
  number: 1,
  state: "open",
  status: "fac-needs-spec",
  gate_labels: [],
  major: false,
  running: false,
  queue: "no",
  pull: "none",
  spec: "none",
  review_passed: false,
  nothing_to_see: false,
  ...over,
});

const no = { generated: false, approved: false };
const made = { generated: true, approved: false };
const ok = { generated: true, approved: true };

const spec = (over: Partial<GateSpecFacts> = {}): GateSpecFacts => ({
  approvals: { requirements: no, design: no, tasks: no },
  preapproved: false,
  hold: false,
  has_ui: false,
  ...over,
});

const SPEC_GATES = ["requirements", "design", "tasks"];

describe("規格三關", () => {
  it("是子任務：passed，蓋過其他條件", () => {
    const s = gateStates(facts({ spec: spec({ approvals: { requirements: made, design: no, tasks: no } }) }), eff(), true);
    for (const g of SPEC_GATES) expect(s[g], g).toBe("passed");
  });

  it("那一道產出而沒核准：waiting，先於預先核准", () => {
    const s = gateStates(facts({ spec: spec({ approvals: { requirements: made, design: no, tasks: no }, preapproved: true }) }), eff(), false);
    expect(s.requirements).toBe("waiting");
    expect(s.design).toBe("preapproved");
  });

  it("有預先核准：preapproved，已核准的也是", () => {
    const s = gateStates(facts({ spec: spec({ approvals: { requirements: ok, design: no, tasks: no }, preapproved: true }) }), eff(), false);
    for (const g of SPEC_GATES) expect(s[g], g).toBe("preapproved");
  });

  it("預先核准但需求那一格是有畫面才停、還沒核准：需求不算", () => {
    const f = facts({ spec: spec({ preapproved: true }) });
    const s = gateStates(f, eff({ requirements: "stop-if-ui" }), false);
    expect(s.requirements).toBe("open");
    expect(s.design).toBe("preapproved");
    const done = facts({ spec: spec({ preapproved: true, approvals: { requirements: ok, design: no, tasks: no } }) });
    expect(gateStates(done, eff({ requirements: "stop-if-ui" }), false).requirements).toBe("preapproved");
  });

  it("那一道已核准：passed", () => {
    const s = gateStates(facts({ spec: spec({ approvals: { requirements: ok, design: no, tasks: no } }) }), eff(), false);
    expect(s.requirements).toBe("passed");
    expect(s.design).toBe("open");
  });

  it.each(["fac-ready", "fac-in-pr", "fac-review-clean", "fac-review-flagged", "fac-evidence"])("沒有規格而狀態是 %s：no-spec", (status) => {
    const s = gateStates(facts({ status }), eff(), false);
    for (const g of SPEC_GATES) expect(s[g], g).toBe("no-spec");
  });

  it("沒有規格而已經有 PR：no-spec", () => {
    expect(gateStates(facts({ status: null, pull: "open" }), eff(), false).design).toBe("no-spec");
    expect(gateStates(facts({ status: null, pull: "merged" }), eff(), false).design).toBe("no-spec");
  });

  it("其他：open，含規格讀不到", () => {
    expect(gateStates(facts(), eff(), false).requirements).toBe("open");
    expect(gateStates(facts({ status: "fac-ready", spec: "unreadable" }), eff(), false).requirements).toBe("open");
  });
});

describe("審查", () => {
  const at = (over: Partial<GateFacts>, cells: Partial<Record<string, GateCell>> = {}) => gateStates(facts(over), eff(cells), false).review;

  it("PR 已合併：passed，蓋過其他", () => {
    expect(at({ pull: "merged", queue: "queued", review_passed: true })).toBe("passed");
  });

  it("PR 已排隊或這一輪看過了：round-passed", () => {
    expect(at({ pull: "open", queue: "queued" })).toBe("round-passed");
    expect(at({ pull: "open", status: "fac-review-flagged", review_passed: true })).toBe("round-passed");
  });

  it("狀態是 fac-review-*、這一格停、工人沒在跑：waiting", () => {
    expect(at({ status: "fac-review-clean" })).toBe("waiting");
    expect(at({ status: "fac-review-flagged" })).toBe("waiting");
  });

  it("少任何一個條件：open", () => {
    expect(at({ status: "fac-review-clean" }, { review: "auto" })).toBe("open");
    expect(at({ status: "fac-review-clean", running: { station: "審查" } })).toBe("open");
    expect(at({ status: "fac-review-clean", running: "unreadable" })).toBe("open");
    expect(at({ status: "fac-in-pr" })).toBe("open");
  });
});

describe("驗證", () => {
  const at = (over: Partial<GateFacts>, cells: Partial<Record<string, GateCell>> = {}, from: "own" | "parent" = "own") =>
    gateStates(facts({ status: "fac-evidence", pull: "open", ...over }), eff(cells, from), false).verify;

  it("PR 已合併：passed", () => {
    expect(at({ pull: "merged" })).toBe("passed");
  });

  it("PR 已排隊：queued", () => {
    expect(at({ queue: "queued" })).toBe("queued");
  });

  it("停在看證據、這一格停、工人沒在跑：waiting", () => {
    expect(at({})).toBe("waiting");
  });

  it("少任何一個條件：open", () => {
    expect(at({ status: "fac-in-pr" })).toBe("open");
    expect(at({}, { verify: "auto" })).toBe("open");
    expect(at({ running: { station: "驗證" } })).toBe("open");
    expect(at({ running: "unreadable" })).toBe("open");
  });

  it("沒有畫面放行（沿用主任務而沒東西可看）：open；自己設的照樣 waiting", () => {
    expect(at({ nothing_to_see: true }, {}, "parent")).toBe("open");
    expect(at({ nothing_to_see: true }, {}, "own")).toBe("waiting");
  });
});

describe("任務不寫規格的其他關", () => {
  it("剛開：五關都 open", () => {
    expect(gateStates(facts(), eff(), false)).toEqual({ requirements: "open", design: "open", tasks: "open", review: "open", verify: "open" });
  });
});
