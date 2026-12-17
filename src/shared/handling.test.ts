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
