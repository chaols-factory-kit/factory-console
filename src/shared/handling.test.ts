import { describe, expect, it } from "vitest";
import { compareWaiting, countByHandling, handlingOf, isParked, NO_HANDLING_CTX, PARKED_LINE, taskHandling, type HandlingCtx } from "./handling.ts";
import type { GateSettings, Task, WaitingItem } from "./model.ts";

const settings = {
  status: "ok",
  gates: [],
  presets: [{ id: "p", name: "全停", label: "fac-gate-p", gates: { design: "stop", requirements: "stop" } }],
  cells: { requirements: "stop", design: "auto", tasks: "unreadable", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;

interface Over {
  number?: number;
  labels?: string[];
  gate_labels?: string[] | undefined;
  box?: string;
  level?: "major" | "important" | "notice" | "normal" | null;
  since?: string | null;
  items?: WaitingItem[];
  body?: string | undefined;
}
function task(o: Over = {}): Task {
  return {
    ...("body" in o ? { body: o.body } : {}),
    number: o.number ?? 1,
    title: "t",
    state: "open",
    status_labels: o.labels ?? [],
    gate_labels: "gate_labels" in o ? o.gate_labels : [],
    place: { box: o.box ?? "規格關卡", state: "waiting", since: o.since === undefined ? "2026-01-01T00:00:00Z" : o.since },
    severity: { level: o.level ?? null, labels: [], conflict: false },
    line: { waiting: [], waiting_items: o.items ?? [] },
  } as unknown as Task;
}
const item = (cell?: WaitingItem["cell"], hold?: true): Pick<WaitingItem, "cell" | "hold"> => ({
  ...(cell ? { cell } : {}),
  ...(hold ? { hold } : {}),
});

describe("handlingOf：design 6.1 八條", () => {
  it("1 設定是 null 回 owner", () => {
    expect(handlingOf(task(), null, null, item("design"))).toBe("owner");
  });
  it("1 設定 status 不是 ok 回 owner", () => {
    expect(handlingOf(task(), { ...settings, status: "unreadable" }, null, item("design"))).toBe("owner");
  });
  it.each(["fac-needs-info", "fac-needs-decision", "fac-wont-do"])("2 帶 %s 回 owner", (l) => {
    expect(handlingOf(task({ labels: [l] }), settings, null, item("design"))).toBe("owner");
  });
  it("3 異常框回 owner", () => {
    expect(handlingOf(task({ box: "異常" }), settings, null, item("design"))).toBe("owner");
  });
  it("4 major 回 owner", () => {
    expect(handlingOf(task({ level: "major" }), settings, null, item("design"))).toBe("owner");
  });
  it("5 hold 回 owner", () => {
    expect(handlingOf(task(), settings, null, item("design", true))).toBe("owner");
  });
  it("6 沒有 cell 回 owner", () => {
    expect(handlingOf(task(), settings, null, item())).toBe("owner");
  });
  it("7 那一格是 auto 回 auto", () => {
    expect(handlingOf(task(), settings, null, item("design"))).toBe("auto");
    expect(handlingOf(task(), settings, null, item("verify"))).toBe("auto");
  });
  it("7 模式標籤蓋過預設，主任務的也沿用", () => {
    expect(handlingOf(task({ gate_labels: ["fac-gate-p"] }), settings, null, item("design"))).toBe("owner");
    expect(handlingOf(task(), settings, { gate_labels: ["fac-gate-p"] }, item("design"))).toBe("owner");
  });
  it("8 stop 與 unreadable 回 owner", () => {
    expect(handlingOf(task(), settings, null, item("requirements"))).toBe("owner");
    expect(handlingOf(task(), settings, null, item("tasks"))).toBe("owner");
  });
  describe("stop-if-ui", () => {
    const sui = {
      ...settings,
      presets: [
        { id: "p", name: "全停", label: "fac-gate-p", gates: { design: "stop", requirements: "stop" } },
        { id: "q", name: "有畫面才停", label: "fac-gate-q", gates: { design: "stop", requirements: "stop-if-ui" } },
      ],
      cells: { ...settings.cells, requirements: "stop-if-ui", design: "stop-if-ui" },
    } as unknown as GateSettings;
    const req = (has_ui?: true): Pick<WaitingItem, "cell" | "hold" | "has_ui"> => ({ cell: "requirements", ...(has_ui ? { has_ui } : {}) });
    it("requirements 有畫面回 owner", () => {
      expect(handlingOf(task(), sui, null, req(true))).toBe("owner");
    });
    it("requirements 沒有畫面回 auto", () => {
      expect(handlingOf(task(), sui, null, req())).toBe("auto");
    });
    it("其他格出現它回 owner", () => {
      expect(handlingOf(task(), sui, null, { cell: "design", has_ui: true })).toBe("owner");
      expect(handlingOf(task(), sui, null, { cell: "design" })).toBe("owner");
    });
    it("任務貼模式標籤時照標籤的值，蓋過全域", () => {
      expect(handlingOf(task({ gate_labels: ["fac-gate-p"] }), sui, null, req())).toBe("owner");
      expect(handlingOf(task({ gate_labels: ["fac-gate-q"] }), sui, null, req())).toBe("auto");
      expect(handlingOf(task({ gate_labels: ["fac-gate-q"] }), sui, null, req(true))).toBe("owner");
    });
    it("前面的條件仍先判", () => {
      expect(handlingOf(task({ level: "major" }), sui, null, req())).toBe("owner");
    });
  });
  it("gate_labels 沒有欄位不丟錯", () => {
    expect(handlingOf(task({ gate_labels: undefined }), settings, null, item("design"))).toBe("auto");
  });
});

const ctx: HandlingCtx = { settings, parent: () => null };

describe("taskHandling：多條取最嚴", () => {
  it("兩條都 auto 才是 auto", () => {
    expect(taskHandling(task({ items: [{ kind: "spec-gate", text: "a", cell: "design" }, { kind: "other", text: "b", cell: "verify" }] }), ctx)).toBe("auto");
  });
  it("其中一條 owner 整筆 owner", () => {
    expect(taskHandling(task({ items: [{ kind: "spec-gate", text: "a", cell: "design" }, { kind: "other", text: "b", cell: "requirements" }] }), ctx)).toBe("owner");
  });
  it("沒有等待項目用 review 那一格", () => {
    expect(taskHandling(task(), ctx)).toBe("owner");
    expect(taskHandling(task(), { settings: { ...settings, cells: { ...settings.cells, review: "auto" } }, parent: () => null })).toBe("auto");
  });
});

const autoItems: WaitingItem[] = [{ kind: "spec-gate", text: "a", cell: "design" }];

describe("taskHandling：派工停手", () => {
  const stopped = (o: Over = {}): Task =>
    ({ ...task({ items: [{ cell: "design" } as WaitingItem], ...o }), dispatch_stopped: { at: "2026-01-02T00:00:00Z", reason: "r" } }) as Task;
  it("設定自動的那一格，帶 dispatch_stopped 也是 owner", () => {
    expect(taskHandling(task({ items: [{ cell: "design" } as WaitingItem] }), ctx)).toBe("auto");
    expect(taskHandling(stopped(), ctx)).toBe("owner");
  });
  it("設定讀不到也是 owner；countByHandling 算 owner", () => {
    expect(taskHandling(stopped(), NO_HANDLING_CTX)).toBe("owner");
    expect(countByHandling([stopped(), task({ number: 2, items: [{ cell: "design" } as WaitingItem] })], ctx)).toEqual({ owner: 1, parked: 0, auto: 1 });
  });
  it("排序：停手的在 owner 段", () => {
    const a = task({ number: 2, items: [{ cell: "design" } as WaitingItem] });
    expect([a, stopped({ number: 3 })].sort(compareWaiting(ctx)).map((t) => t.number)).toEqual([3, 2]);
  });
});

describe("taskHandling：派工停手之後已合併", () => {
  const merged = (o: Over = {}, note?: Task["waiting_note"]): Task =>
    ({
      ...task({ items: [{ cell: "design" } as WaitingItem], ...o }),
      dispatch_stopped: { at: "2026-01-02T00:00:00Z", reason: "r", merged_at: "2026-01-03T00:00:00Z" },
      ...(note === undefined ? {} : { waiting_note: note }),
    }) as Task;
  it("有 merged_at 且設定自動回 auto", () => {
    expect(taskHandling(merged(), ctx)).toBe("auto");
  });
  it("有 merged_at 但 hold 仍 owner", () => {
    expect(taskHandling(merged({ items: [{ cell: "design", hold: true } as WaitingItem] }), ctx)).toBe("owner");
  });
  it("有 merged_at 但工人失敗仍 owner", () => {
    expect(taskHandling(merged({}, { code: "worker-failed", human: false, reason: "" } as Task["waiting_note"]), ctx)).toBe("owner");
  });
  it("有 merged_at 但設定不是自動仍 owner", () => {
    expect(taskHandling(merged({ items: [{ cell: "requirements" } as WaitingItem] }), ctx)).toBe("owner");
    expect(taskHandling(merged(), NO_HANDLING_CTX)).toBe("owner");
  });
  it("沒有 merged_at 仍 owner", () => {
    expect(taskHandling(stoppedNoMerge(), ctx)).toBe("owner");
  });
  it("五處共用同一個結果：countByHandling 與排序", () => {
    const a = merged();
    expect(countByHandling([a], ctx)).toEqual({ owner: 0, parked: 0, auto: 1 });
  });
});
function stoppedNoMerge(): Task {
  return { ...task({ items: [{ cell: "design" } as WaitingItem] }), dispatch_stopped: { at: "2026-01-02T00:00:00Z", reason: "r" } } as Task;
}

// specs/no-screen-auto-mark/design.md B3。三種模式的值照 .factory/gates.json。
describe("taskHandling：沒有東西可看的子任務", () => {
  const preset = (id: string, label: string, requirements: string, design: string, verify = "stop") => ({
    id, name: id, label, gates: { requirements, design, tasks: design, review: design, verify },
  });
  const s = {
    ...settings,
    presets: [
      preset("engineer", "fac-gate-engineer", "stop", "stop"),
      preset("pm", "fac-gate-pm", "stop", "auto"),
      preset("general", "fac-gate-general", "stop-if-ui", "auto"),
      preset("autopilot", "fac-gate-autopilot", "auto", "auto", "auto"),
    ],
    cells: { requirements: "stop", design: "stop", tasks: "stop", review: "stop", verify: "stop" },
  } as unknown as GateSettings;

  const PARENTS = ["fac-gate-engineer", "fac-gate-pm", "fac-gate-general"];
  const under = (label: string | null, st: GateSettings | null = s): HandlingCtx => ({
    settings: st,
    parent: () => (label === null ? null : { gate_labels: [label] }),
  });
  const CI_WAIT = "不派工。沒有可操作的畫面，等 CI 全綠。待核准：看證據，然後合併或退回";
  const note = (code: string, reason: string): Task["waiting_note"] => ({ code, human: true, reason });
  const stuck = (o: Over = {}, extra: Partial<Task> = {}): Task => ({
    ...task({ labels: ["fac-evidence"], box: "驗證關卡", items: [{ kind: "other", text: "看證據", cell: "verify" }], ...o }),
    nothing_to_see: true,
    ...extra,
  });

  it.each(PARENTS)("沿用主任務的 %s：auto", (label) => {
    expect(taskHandling(stuck(), under(label))).toBe("auto");
  });

  it("沒有 nothing_to_see 照舊", () => {
    const { nothing_to_see: _drop, ...plain } = stuck();
    expect(taskHandling(plain, under("fac-gate-pm"))).toBe("owner");
  });

  it.each(PARENTS)("自己貼 %s：照舊 owner", (label) => {
    expect(taskHandling(stuck({ gate_labels: [label] }), under("fac-gate-pm"))).toBe("owner");
  });

  it("主任務沒貼、主任務讀不到、設定讀不到：照舊 owner", () => {
    expect(taskHandling(stuck(), under(null))).toBe("owner");
    expect(taskHandling(stuck(), { settings: s, parent: () => ({ gate_labels: [] }) })).toBe("owner");
    expect(taskHandling(stuck(), under("fac-gate-pm", null))).toBe("owner");
    expect(taskHandling(stuck(), under("fac-gate-pm", { ...s, status: "unreadable" } as GateSettings))).toBe("owner");
  });

  // 派工看的是驗證那一格從哪裡來（gates_for 的 inherited），不看別格。
  const gates = ["requirements", "design", "tasks", "review", "verify"].map((id) => ({ id, name: id }));
  const labelled = { ...s, gates, gate_label: "fac-gate-{gate}-{value}" } as GateSettings;

  it("自己只貼別格的逐關標籤，驗證那一格仍沿用主任務：auto", () => {
    expect(taskHandling(stuck({ gate_labels: ["fac-gate-design-stop"] }), under("fac-gate-pm", labelled))).toBe("auto");
  });

  it("自己貼驗證那一格的逐關標籤：照舊 owner", () => {
    expect(taskHandling(stuck({ gate_labels: ["fac-gate-verify-stop"] }), under("fac-gate-pm", labelled))).toBe("owner");
  });

  it("關卡標籤讀不懂：owner", () => {
    const parent = { gate_labels: ["fac-gate-pm", "fac-gate-verify-maybe"] };
    expect(taskHandling(stuck(), { settings: labelled, parent: () => parent })).toBe("owner");
  });

  it("重大、hold、異常框、要廠主回答的標籤：照舊 owner", () => {
    expect(taskHandling(stuck({ level: "major" }), under("fac-gate-pm"))).toBe("owner");
    expect(taskHandling(stuck({ items: [{ kind: "other", text: "x", cell: "verify", hold: true }] }), under("fac-gate-pm"))).toBe("owner");
    expect(taskHandling(stuck({ box: "異常" }), under("fac-gate-pm"))).toBe("owner");
    expect(taskHandling(stuck({ labels: ["fac-evidence", "fac-needs-decision"], body: "要裁決" }), under("fac-gate-pm"))).toBe("owner");
  });

  it("只作用在驗證那一格", () => {
    expect(taskHandling(stuck({ items: [{ kind: "spec-gate", text: "x", cell: "requirements" }] }), under("fac-gate-pm"))).toBe("owner");
    expect(taskHandling(stuck({ items: [{ kind: "other", text: "x", cell: "review" }] }), under("fac-gate-engineer"))).toBe("owner");
  });

  it("那一格本來就是 auto 照舊 auto", () => {
    expect(taskHandling(stuck(), under("fac-gate-autopilot"))).toBe("auto");
  });

  describe("加派工的等待紀錄", () => {
    const pm = under("fac-gate-pm");
    const withNote = (n: Task["waiting_note"]): Task => stuck({}, { waiting_note: n });

    it("在等 CI 全綠：auto", () => {
      expect(taskHandling(withNote(note("evidence", CI_WAIT)), pm)).toBe("auto");
    });
    const NOT_SAID = "不派工。驗證站說沒有可操作的畫面，但規格沒說這一筆沒有畫面。待核准：看證據，然後合併或退回";
    it("規格沒說沒有畫面的舊紀錄，內文現在有那一行了：auto", () => {
      expect(taskHandling(withNote(note("evidence", NOT_SAID)), pm)).toBe("auto");
    });
    it("規格沒說沒有畫面，內文仍沒有那一行：owner", () => {
      const { nothing_to_see: _drop, ...plain } = withNote(note("evidence", NOT_SAID));
      expect(taskHandling(plain, pm)).toBe("owner");
    });
    it("讀不到任務內文：owner", () => {
      const unreadable = "不派工。驗證站說沒有可操作的畫面，但讀不到任務內文，對不了規格。待核准：看證據，然後合併或退回";
      expect(taskHandling(withNote(note("evidence", unreadable)), pm)).toBe("owner");
    });
    it("同一個 code 換別的理由：owner", () => {
      expect(taskHandling(withNote(note("evidence", "不派工。CI 紅了。沒有可操作的畫面，但 CI 紅了")), pm)).toBe("owner");
      expect(taskHandling(withNote(note("evidence", "不派工。待核准：看證據，然後合併或退回")), pm)).toBe("owner");
    });
    it("在等 CI 的字出現在別的 code：owner", () => {
      expect(taskHandling(withNote(note("held", CI_WAIT)), pm)).toBe("owner");
    });
    it("在等 CI 但沿用的條件不成立：owner", () => {
      expect(taskHandling(stuck({ gate_labels: ["fac-gate-pm"] }, { waiting_note: note("evidence", CI_WAIT) }), pm)).toBe("owner");
      const { nothing_to_see: _drop, ...plain } = withNote(note("evidence", CI_WAIT));
      expect(taskHandling(plain, pm)).toBe("owner");
    });
    it("在等 CI 但是重大：owner", () => {
      expect(taskHandling(stuck({ level: "major" }, { waiting_note: note("evidence", CI_WAIT) }), pm)).toBe("owner");
    });
    it("沒有紀錄：auto", () => {
      expect(taskHandling(stuck(), pm)).toBe("auto");
    });
    it("停手留言：owner", () => {
      const stopped = stuck({}, { waiting_note: note("evidence", CI_WAIT), dispatch_stopped: { at: "2026-01-02T00:00:00Z", reason: "r" } });
      expect(taskHandling(stopped, pm)).toBe("owner");
    });
    it("worker-failed 與 held 照舊排在前面", () => {
      expect(taskHandling(withNote({ code: "worker-failed", human: false, reason: "" }), pm)).toBe("owner");
      expect(taskHandling(withNote({ code: "held", human: false, reason: "" }), pm)).toBe("owner");
    });
  });
});

describe("compareWaiting", () => {
  const sorted = (ts: Task[], c: HandlingCtx = ctx) => [...ts].sort(compareWaiting(c)).map((t) => t.number);
  it("要介入在代處理之前，即使代處理等級較高、等較久", () => {
    const a = task({ number: 1, items: autoItems, level: "important", since: "2025-01-01T00:00:00Z" });
    const o = task({ number: 2, items: [{ kind: "other", text: "x", cell: "requirements" }], level: "normal" });
    expect(sorted([a, o])).toEqual([2, 1]);
  });
  it("同種內等級高在前，再等最久在前", () => {
    const x = task({ number: 1, items: autoItems, level: "normal", since: "2025-01-01T00:00:00Z" });
    const y = task({ number: 2, items: autoItems, level: "important", since: "2026-01-01T00:00:00Z" });
    const z = task({ number: 3, items: autoItems, level: "normal", since: "2024-01-01T00:00:00Z" });
    expect(sorted([x, y, z])).toEqual([2, 3, 1]);
  });
  it("沒有 since 排同級最後；同樣就編號小的在前", () => {
    const a = task({ number: 5, items: autoItems, since: null });
    const b = task({ number: 4, items: autoItems, since: null });
    const c = task({ number: 9, items: autoItems });
    expect(sorted([a, b, c])).toEqual([9, 4, 5]);
  });
  it("只有代處理時照同一種裡面的規則", () => {
    expect(sorted([task({ number: 2, items: autoItems, level: "normal" }), task({ number: 1, items: autoItems, level: "important" })])).toEqual([1, 2]);
  });
  it("設定讀不到全部 owner，照等級與時間", () => {
    expect(sorted([task({ number: 2, items: autoItems }), task({ number: 1, items: autoItems, level: "important" })], NO_HANDLING_CTX)).toEqual([1, 2]);
  });
  it("0 筆與 128 筆", () => {
    expect(sorted([])).toEqual([]);
    const many = Array.from({ length: 128 }, (_, i) => task({ number: 128 - i, items: autoItems }));
    expect(sorted(many)).toEqual(Array.from({ length: 128 }, (_, i) => i + 1));
  });
});

describe("countByHandling", () => {
  it("三種各幾筆", () => {
    expect(countByHandling([task({ number: 1, items: autoItems }), task({ number: 2 }), task({ number: 3, items: autoItems })], ctx)).toEqual({ owner: 1, parked: 0, auto: 2 });
    expect(countByHandling([], ctx)).toEqual({ owner: 0, parked: 0, auto: 0 });
  });
  it("三個欄位都在，合計等於輸入長度", () => {
    const ts = [
      task({ number: 1, items: autoItems }),
      task({ number: 2, labels: ["fac-needs-decision"], body: PARKED }),
      task({ number: 3, labels: ["fac-needs-decision"], body: "要裁決" }),
      task({ number: 4, labels: ["fac-needs-decision"], body: PARKED }),
    ];
    const c = countByHandling(ts, ctx);
    expect(c).toEqual({ owner: 1, parked: 2, auto: 1 });
    expect(c.owner + c.parked + c.auto).toBe(ts.length);
  });
  it("只有先放著，其餘是 0", () => {
    expect(countByHandling([task({ labels: ["fac-needs-decision"], body: PARKED })], ctx)).toEqual({ owner: 0, parked: 1, auto: 0 });
  });
});

const PARKED = "先放著，等廠主說開始。";
const parkedTask = (o: Over = {}): Task => task({ labels: ["fac-needs-decision"], body: PARKED, ...o });

describe("isParked", () => {
  it("帶 fac-needs-decision 且第一行吻合", () => {
    expect(isParked(parkedTask())).toBe(true);
    expect(isParked(parkedTask({ body: `${PARKED}\n其餘內文` }))).toBe(true);
    expect(isParked(parkedTask({ body: ` ${PARKED}\r\n其餘` }))).toBe(true);
  });
  it("PARKED_LINE 就是那一句", () => {
    expect(PARKED_LINE).toBe(PARKED);
  });
  it("沒有 fac-needs-decision 不算", () => {
    expect(isParked(task({ labels: ["fac-ready"], body: PARKED }))).toBe(false);
  });
  it("開頭有空行不算", () => {
    expect(isParked(parkedTask({ body: `\n${PARKED}` }))).toBe(false);
  });
  it("body 缺欄位或不是字串不丟錯", () => {
    expect(isParked(task({ labels: ["fac-needs-decision"] }))).toBe(false);
    expect(isParked(task({ labels: ["fac-needs-decision"], body: undefined }))).toBe(false);
  });
  it("半形逗號不算", () => {
    expect(isParked(parkedTask({ body: "先放著,等廠主說開始。" }))).toBe(false);
  });
  it("第一行不是這句不算", () => {
    expect(isParked(parkedTask({ body: "要裁決" }))).toBe(false);
  });
});

describe("taskHandling：parked", () => {
  it("先放著回 parked", () => {
    expect(taskHandling(parkedTask(), ctx)).toBe("parked");
  });
  it("fac-sev-major 仍是 parked", () => {
    expect(taskHandling(parkedTask({ level: "major" }), ctx)).toBe("parked");
  });
  it("在異常框仍是 parked", () => {
    expect(taskHandling(parkedTask({ box: "異常" }), ctx)).toBe("parked");
  });
  it("設定 null 時仍是 parked", () => {
    expect(taskHandling(parkedTask(), NO_HANDLING_CTX)).toBe("parked");
  });
  it("真的要裁決的是 owner", () => {
    expect(taskHandling(task({ labels: ["fac-needs-decision"], body: "要裁決" }), ctx)).toBe("owner");
  });
});

describe("compareWaiting：三段", () => {
  const sorted = (ts: Task[], c: HandlingCtx = ctx) => [...ts].sort(compareWaiting(c)).map((t) => t.number);
  const a = () => task({ number: 1, items: autoItems, level: "important" });
  const p = (n: number, o: Over = {}) => parkedTask({ number: n, ...o });
  const o = (n: number) => task({ number: n, items: [{ kind: "other", text: "x", cell: "requirements" }] });
  it("owner、parked、auto 的順序，不管等級", () => {
    expect(sorted([a(), p(2, { level: "major" }), o(3)])).toEqual([3, 2, 1]);
  });
  it("段內等級再等最久", () => {
    expect(sorted([p(1, { level: "normal", since: "2025-01-01T00:00:00Z" }), p(2, { level: "important" }), p(3, { level: "normal", since: "2024-01-01T00:00:00Z" })])).toEqual([2, 3, 1]);
  });
  it("沒有 since 排同級最後，再編號", () => {
    expect(sorted([p(5, { since: null }), p(4, { since: null }), p(9)])).toEqual([9, 4, 5]);
  });
  it("某一段 0 筆直接略過", () => {
    expect(sorted([a(), o(2)])).toEqual([2, 1]);
    expect(sorted([a(), p(2)])).toEqual([2, 1]);
    expect(sorted([p(2), o(3)])).toEqual([3, 2]);
  });
  it("只有先放著", () => {
    expect(sorted([p(2), p(1)])).toEqual([1, 2]);
  });
  it("沒有要介入", () => {
    expect(sorted([a(), p(2)])).toEqual([2, 1]);
  });
  it("128 筆", () => {
    const many = Array.from({ length: 128 }, (_, i) => p(128 - i));
    expect(sorted(many)).toEqual(Array.from({ length: 128 }, (_, i) => i + 1));
  });
});
