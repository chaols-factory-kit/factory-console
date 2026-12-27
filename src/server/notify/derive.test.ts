import { describe, expect, it } from "vitest";
import { NO_HANDLING_CTX, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, LabelEvent, Task } from "../../shared/model.ts";
import { tableFromEntries } from "../line/table.ts";
import { deriveNotifications, type DeriveInput } from "./derive.ts";

const table = tableFromEntries({
  "": ["fac-intake", ""],
  "fac-triage": ["fac-triage", ""],
  "fac-needs-spec": ["fac-spec", ""],
  "fac-ready": ["fac-implement", ""],
  "fac-in-pr": ["fac-review", ""],
  "fac-review-clean": ["fac-verify", ""],
  "fac-review-flagged": ["fac-verify", ""],
  "fac-needs-info": [null, ""],
  "fac-needs-decision": [null, ""],
  "fac-evidence": [null, ""],
  "fac-wont-do": [null, ""],
});

const NOW = "2026-12-11T00:00:00.000Z";
const DAY = 86_400_000;
const ago = (ms: number): string => new Date(Date.parse(NOW) - ms).toISOString();
const ev = (label: string, at: string, action: "labeled" | "unlabeled" = "labeled"): LabelEvent => ({
  label,
  action,
  at,
  actor: "x",
});

interface Over {
  number?: number;
  state?: "open" | "closed";
  box?: string;
  events?: LabelEvent[];
  closed_at?: string;
  level?: "normal" | null;
  reasons?: string[];
}
function task(o: Over = {}): Task {
  return {
    number: o.number ?? 1,
    title: `任務 ${o.number ?? 1}`,
    state: o.state ?? "open",
    status_labels: [],
    severity: { level: o.level === undefined ? "normal" : o.level, labels: [], conflict: false },
    line: { waiting: [], waiting_items: [], anomaly_reasons: o.reasons ?? [] },
    label_events: o.events ?? [],
    place: o.state === "closed" ? null : { box: o.box ?? "實作", state: "running", since: null },
    ...(o.closed_at ? { closed_at: o.closed_at } : {}),
  } as unknown as Task;
}

const autoHandling: HandlingCtx = {
  settings: {
    status: "ok",
    gates: [],
    presets: [],
    cells: { requirements: "auto", design: "auto", tasks: "auto", review: "auto", verify: "auto" },
    reviewed_label: "fac-gate-reviewed",
  } as unknown as GateSettings,
  parent: () => null,
};

function run(tasks: Task[], o: Partial<DeriveInput> = {}) {
  return deriveNotifications({
    tasks,
    now: NOW,
    table,
    parentOf: () => null,
    handling: NO_HANDLING_CTX,
    ...o,
  });
}

describe("四類各一筆", () => {
  it("等廠主決定（待裁決）", () => {
    const [n] = run([task({ events: [ev("fac-needs-decision", ago(1000))] })]);
    expect(n).toMatchObject({ kind: "decision", to: { type: "box", box: "待裁決" }, level: "normal", reason: null, handled: null });
    expect(n.id).toBe(`1.decide.${Math.floor((Date.parse(NOW) - 1000) / 1000)}`);
  });
  it("等廠主決定（三個關卡）", () => {
    const ts = [
      task({ number: 1, events: [ev("fac-needs-spec", ago(3000))] }),
      task({ number: 2, events: [ev("fac-in-pr", ago(6000)), ev("fac-review-flagged", ago(2000))] }),
      task({ number: 3, events: [ev("fac-evidence", ago(1000))] }),
    ];
    const out = run(ts);
    const by = Object.fromEntries(out.map((n) => [n.number, n.to]));
    expect(by).toEqual({
      1: { type: "box", box: "規格關卡" },
      2: { type: "box", box: "審查關卡" },
      3: { type: "box", box: "驗證關卡" },
    });
  });
  it("審查標籤沒有 fac-in-pr 同時在就不算關卡", () => {
    expect(run([task({ events: [ev("fac-review-clean", ago(1000))] })])).toEqual([]);
  });
  it("待補充", () => {
    const [n] = run([task({ events: [ev("fac-needs-info", ago(1000))] })]);
    expect(n).toMatchObject({ kind: "info", to: { type: "box", box: "待補充" } });
  });
  it("出問題", () => {
    const [n] = run([
      task({ box: "異常", reasons: ["卡住", "別的"], events: [ev("fac-ready", ago(5000))] }),
    ]);
    expect(n).toMatchObject({
      kind: "problem",
      reason: "卡住",
      from: { type: "box", box: "實作" },
      to: { type: "box", box: "異常" },
      at: ago(5000),
    });
  });
  it("出問題沒有標籤事件用 now，沒有原因是 null", () => {
    const [n] = run([task({ box: "異常" })]);
    expect(n).toMatchObject({ at: NOW, reason: null, from: { type: "box", box: "分辨" } });
  });
  it("做完了", () => {
    const [n] = run([task({ state: "closed", closed_at: ago(1000), events: [ev("fac-evidence", ago(9000))] })]);
    expect(n).toMatchObject({ kind: "done", to: { type: "closed" }, from: { type: "box", box: "驗證" } });
  });
});

describe("合併過、還沒關的任務", () => {
  const MERGED_AT = ago(500);
  const merged = (ship: "waiting" | "running" | "failed", waiting_items: unknown[] = []): Task => ({
    ...task({ events: [ev("fac-evidence", ago(1000))] }),
    status_labels: ["fac-evidence"],
    gate_labels: [],
    line: { waiting: [], waiting_items, anomaly_reasons: [] },
    place: { box: "上線", state: "queued", since: MERGED_AT, ship },
  }) as unknown as Task;
  const verifyOnly = (verify: "auto" | "stop", review: "auto" | "stop"): HandlingCtx => ({
    settings: {
      ...autoHandling.settings,
      cells: { requirements: "auto", design: "auto", tasks: "auto", review, verify },
    } as unknown as GateSettings,
    parent: () => null,
  });

  it.each(["waiting", "running"] as const)("%s：驗證關卡那一則留著、標成處理過，去處是上線，時間是合併時間", (ship) => {
    const out = run([merged(ship)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: "decision",
      to: { type: "box", box: "驗證關卡" },
      handled: { to: { type: "box", box: "上線" }, at: MERGED_AT },
    });
  });

  it("照驗證那一格判要不要有這一則，不看審查那一格", () => {
    expect(run([merged("waiting")], { handling: verifyOnly("stop", "auto") })).toHaveLength(1);
    expect(run([merged("waiting")], { handling: verifyOnly("auto", "stop") })).toEqual([]);
  });

  it("上線沒成功：照舊是沒處理的", () => {
    const item = { kind: "other", text: "上線沒成功，看留言", hold: true };
    const [n] = run([merged("failed", [item])], { handling: autoHandling });
    expect(n).toMatchObject({ to: { type: "box", box: "驗證關卡" }, handled: null });
  });
});

describe("不處理", () => {
  it("貼上 fac-wont-do 產生一則，to 是不處理", () => {
    const [n] = run([task({ events: [ev("fac-wont-do", ago(1000))] })]);
    expect(n).toMatchObject({ kind: "info", to: { type: "box", box: "不處理" }, handled: null });
    expect(n.id).toBe(`1.wontdo.${Math.floor((Date.parse(NOW) - 1000) / 1000)}`);
  });
  it("沒有自動通過的模式也照樣產生", () => {
    const out = run([task({ events: [ev("fac-wont-do", ago(1000))] })], { handling: autoHandling });
    expect(out).toHaveLength(1);
  });
  it("標籤被撕掉之後 handled 有值", () => {
    const [n] = run([
      task({ events: [ev("fac-wont-do", ago(5000)), ev("fac-wont-do", ago(3000), "unlabeled"), ev("fac-triage", ago(2000))] }),
    ]);
    expect(n.handled).toEqual({ to: { type: "box", box: "分辨" }, at: ago(3000) });
  });
  it("超過通知窗口的不產生", () => {
    expect(run([task({ events: [ev("fac-wont-do", ago(30 * DAY + 1000))] })])).toEqual([]);
  });
  it("沒有 fac-wont-do 事件的任務輸出照舊", () => {
    expect(run([task({ events: [ev("fac-ready", ago(1000))] })])).toEqual([]);
  });
});

describe("不產生", () => {
  it("換站", () => {
    const ts = [task({ events: [ev("fac-triage", ago(3000)), ev("fac-ready", ago(2000)), ev("fac-in-pr", ago(1000))] })];
    expect(run(ts)).toEqual([]);
  });
  it("自動通過的三個關卡不放，待裁決與待補充照放", () => {
    const ts = [
      task({ number: 1, events: [ev("fac-needs-spec", ago(1000))] }),
      task({ number: 2, events: [ev("fac-in-pr", ago(3000)), ev("fac-review-clean", ago(2000))] }),
      task({ number: 3, events: [ev("fac-evidence", ago(1000))] }),
    ];
    expect(run(ts, { handling: autoHandling })).toEqual([]);
    const stops = [
      task({ number: 4, events: [ev("fac-needs-decision", ago(1000))] }),
      task({ number: 5, events: [ev("fac-needs-info", ago(1000))] }),
    ];
    expect(run(stops, { handling: autoHandling }).map((n) => n.number).sort()).toEqual([4, 5]);
  });
  it("子任務做完、關係 unknown 不放；獨立與主任務放", () => {
    const mk = (n: number) => task({ number: n, state: "closed", closed_at: ago(1000) });
    const parentOf = (n: number) => (n === 1 ? 99 : n === 2 ? "unknown" : null);
    const out = run([mk(1), mk(2), mk(3), mk(4)], { parentOf });
    expect(out.map((n) => n.number).sort()).toEqual([3, 4]);
  });
  it("任務離開異常之後沒有出問題", () => {
    expect(run([task({ box: "實作", events: [ev("fac-ready", ago(1000))] })])).toEqual([]);
  });
});

describe("30 天", () => {
  it("剛好 30 天算在內，多一秒不算", () => {
    const edge = task({ number: 1, events: [ev("fac-needs-decision", ago(30 * DAY))] });
    const over = task({ number: 2, events: [ev("fac-needs-decision", ago(30 * DAY + 1000))] });
    expect(run([edge, over]).map((n) => n.number)).toEqual([1]);
  });
  it("做完了與出問題也受限", () => {
    const out = run([
      task({ number: 1, state: "closed", closed_at: ago(30 * DAY + 1000) }),
      task({ number: 2, state: "closed", closed_at: ago(30 * DAY) }),
      task({ number: 3, box: "異常", events: [ev("fac-ready", ago(30 * DAY + 1000))] }),
    ]);
    expect(out.map((n) => n.number)).toEqual([2]);
  });
});

describe("from 與 handled", () => {
  it("from 是事件之前一刻的框，沒有就是分辨", () => {
    const [a] = run([task({ events: [ev("fac-needs-decision", ago(1000))] })]);
    expect(a.from).toEqual({ type: "box", box: "分辨" });
    const [b] = run([task({ events: [ev("fac-ready", ago(3000)), ev("fac-needs-decision", ago(1000))] })]);
    expect(b.from).toEqual({ type: "box", box: "實作" });
  });
  it("from 不含這個事件自己", () => {
    const [n] = run([task({ events: [ev("fac-needs-info", ago(1000))] })]);
    expect(n.from).toEqual({ type: "box", box: "分辨" });
  });
  it("標籤被撕掉：handled.to 是下一個框", () => {
    const [n] = run([
      task({
        events: [
          ev("fac-needs-spec", ago(5000)),
          ev("fac-needs-spec", ago(3000), "unlabeled"),
          ev("fac-ready", ago(3000)),
        ],
      }),
    ]);
    expect(n.handled).toEqual({ to: { type: "box", box: "實作" }, at: ago(3000) });
  });
  it("撕掉而任務關掉了：closed；沒有下一個又開著：分辨", () => {
    const evs = [ev("fac-evidence", ago(5000)), ev("fac-evidence", ago(3000), "unlabeled")];
    const [closed] = run([task({ state: "closed", events: evs })]);
    expect(closed.handled?.to).toEqual({ type: "closed" });
    const [open] = run([task({ events: evs })]);
    expect(open.handled?.to).toEqual({ type: "box", box: "分辨" });
  });
  it("審查關卡撕掉的是觸發它的審查標籤", () => {
    const [n] = run([
      task({
        events: [
          ev("fac-in-pr", ago(9000)),
          ev("fac-review-flagged", ago(5000)),
          ev("fac-review-flagged", ago(2000), "unlabeled"),
        ],
      }),
    ]);
    expect(n.handled?.at).toBe(ago(2000));
  });
});

describe("id、排序、純度", () => {
  it("同一秒兩個關卡 id 不同", () => {
    const at = "2026-12-10T00:00:00.000Z";
    const out = run([task({ events: [ev("fac-needs-decision", at), ev("fac-evidence", at)] })]);
    expect(out).toHaveLength(2);
    expect(new Set(out.map((n) => n.id)).size).toBe(2);
  });
  it("at 新的在前，同時間 id 大的在前", () => {
    const at = "2026-12-10T00:00:00.000Z";
    const out = run([
      task({ number: 2, events: [ev("fac-needs-decision", at)] }),
      task({ number: 9, events: [ev("fac-needs-decision", at)] }),
      task({ number: 5, events: [ev("fac-needs-decision", ago(1000))] }),
    ]);
    expect(out.map((n) => n.number)).toEqual([5, 9, 2]);
  });
  it("空任務回空陣列", () => {
    expect(run([])).toEqual([]);
  });
  it("輸入的陣列與任務沒被改", () => {
    const ts = [
      task({ number: 1, events: [ev("fac-needs-spec", ago(5000)), ev("fac-needs-spec", ago(3000), "unlabeled")] }),
      task({ number: 2, state: "closed", closed_at: ago(1000) }),
    ];
    const snap = JSON.stringify(ts);
    const before = [...ts];
    run(ts);
    expect(JSON.stringify(ts)).toBe(snap);
    expect(ts).toEqual(before);
  });
});
