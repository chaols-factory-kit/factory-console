import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { IssueRef, PullInfo, TimelineEvent } from "../source/types.ts";
import type { RoundRead, TraceIndex } from "../local/traces.ts";
import { deriveLine, stateChain, type LineInput } from "./derive.ts";
import { REQUIRED_EDGES } from "./paths.ts";
import { loadDispatchTable } from "./table.ts";

const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));

let clock = 0;
const T0 = Date.parse("2026-03-01T09:00:00Z");
function at(sec: number): string {
  return new Date(T0 + sec * 1000).toISOString().replace(".000Z", "Z");
}
function lab(label: string, sec: number): TimelineEvent {
  return { type: "labeled", label, at: at(sec), actor: "owner" };
}
function unlab(label: string, sec: number): TimelineEvent {
  return { type: "unlabeled", label, at: at(sec), actor: "owner" };
}
// 先貼新、再撕舊。兩步差 2 秒，跟 B4 一樣。
function move(from: string | null, to: string, sec: number): TimelineEvent[] {
  return from ? [lab(to, sec), unlab(from, sec + 2)] : [lab(to, sec)];
}

function input(over: Partial<LineInput> & { timeline: TimelineEvent[]; labels: string[] }): LineInput {
  clock += 1;
  const task: IssueRef = {
    number: 100 + clock,
    title: "範例",
    body: "",
    state: over.task?.state ?? "open",
    labels: over.labels,
    created_at: at(0),
    ...(over.task?.closed_at ? { closed_at: over.task.closed_at } : {}),
  };
  return {
    task, timeline: over.timeline, pulls: over.pulls ?? [], table, dispatch: over.dispatch, waiting: [], waiting_items: [], account: "o",
    traces: over.traces ?? { get: () => [] },
  };
}

function round(id: string, over: Partial<RoundRead> = {}): RoundRead {
  return {
    id, started_at: "2026-01-01T00:00:00.000Z", result: "success", turns: 3, model: "m",
    tokens: 100, cost: 0.5, blocked: 0, duration_ms: 1000, tools: [], ...over,
  };
}

describe("動作紀錄接進推導", () => {
  it("沒有紀錄的站 trace 是 null，有紀錄的站有值", () => {
    const traces: TraceIndex = { get: (_t, s) => (s === "實作" ? [round("a"), round("b", { result: "failure" })] : []) };
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: [lab("fac-ready", 0)], traces }));
    for (const s of line.stations) {
      if (s.station === "實作") {
        expect(s.trace?.summary.rounds).toBe(2);
        expect(s.trace?.summary.failed_rounds).toBe(1);
        expect(s.trace?.rounds).toHaveLength(2);
      } else {
        expect(s.trace).toBeNull();
      }
    }
  });

  it("用這筆任務的編號與站名查索引", () => {
    const asked: [number, string][] = [];
    const traces: TraceIndex = { get: (t, s) => (asked.push([t, s]), []) };
    const inp = input({ labels: [], timeline: [], traces });
    deriveLine(inp);
    expect(asked).toHaveLength(7);
    expect(new Set(asked.map(([t]) => t))).toEqual(new Set([inp.task.number]));
    expect(asked.map(([, s]) => s)).toEqual(["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"]);
  });
});

describe("留言歸站用動作紀錄的期間", () => {
  const note = (body: string, sec: number): TimelineEvent => ({ type: "commented", body, at: at(sec), actor: "o" });
  const tl = (): TimelineEvent[] => [lab("fac-triage", 0), ...move("fac-triage", "fac-ready", 10)];
  const tracesOf = (rounds: RoundRead[]): TraceIndex => ({ get: (_t, s) => (s === "分辨" ? rounds : []) });
  const commentsOf = (line: ReturnType<typeof deriveLine>) => line.stations.flatMap((s) => s.comments.map((c) => ({ ...c, station: s.station })));

  it("標籤先換、留言 3 秒後貼：歸有一輪的站，不是推定", () => {
    const traces = tracesOf([round("a", { started_at: at(0), duration_ms: 10_000 })]);
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: [...tl(), note("好了", 13)], traces }));
    const [c] = commentsOf(line);
    expect(c?.station).toBe("分辨");
    expect(c?.presumed).toBe(false);
  });

  it("沒有輪次：照標籤時間，標推定", () => {
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: [...tl(), note("好了", 13)] }));
    const [c] = commentsOf(line);
    expect(c?.station).toBe("實作");
    expect(c?.presumed).toBe(true);
  });

  it("duration_ms 為 null 的輪不開期間", () => {
    const traces = tracesOf([round("a", { started_at: at(0), duration_ms: null })]);
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: [...tl(), note("好了", 13)], traces }));
    const [c] = commentsOf(line);
    expect(c?.station).toBe("實作");
    expect(c?.presumed).toBe(true);
  });

  it("沒有留言回空陣列，而且七站只查一次", () => {
    const asked: string[] = [];
    const traces: TraceIndex = { get: (_t, s) => (asked.push(s), []) };
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: tl(), traces }));
    expect(commentsOf(line)).toEqual([]);
    expect(asked).toHaveLength(7);
  });
});

function pull(over: Partial<PullInfo> = {}): PullInfo {
  return {
    number: 9, title: "t", body: "", branch: "task/1", state: "open", head_sha: "abcdef1234567",
    ci: "none", reviews: [], comments: [], ...over,
  };
}

function edgeCount(line: ReturnType<typeof deriveLine>, from: string, to: string): number | undefined {
  return line.edges.find((e) => e.from === from && e.to === to)?.count;
}

describe("狀態串", () => {
  it("先貼後撕壓成一次轉換，兩步之間的兩個標籤不算一個狀態", () => {
    const chain = stateChain(
      [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-ready", 60)],
      table,
    );
    expect(chain.map((s) => s.label)).toEqual(["fac-triage", "fac-ready"]);
    expect(chain[1]?.at).toBe(at(62));
  });

  it("先撕後貼也是一次轉換", () => {
    const chain = stateChain(
      [lab("fac-triage", 0), unlab("fac-triage", 30), lab("fac-needs-info", 31)],
      table,
    );
    expect(chain.map((s) => s.label)).toEqual(["fac-triage", "fac-needs-info"]);
    expect(chain[1]?.at).toBe(at(31));
  });

  it("兩個以上的標籤重疊時，只有剩一個的那一刻才是狀態", () => {
    const chain = stateChain(
      [lab("fac-triage", 0), lab("fac-ready", 10), lab("fac-in-pr", 11), unlab("fac-triage", 12), unlab("fac-ready", 13)],
      table,
    );
    expect(chain.map((s) => s.label)).toEqual(["fac-triage", "fac-in-pr"]);
  });

  it("類型標籤與別的標籤不進狀態串", () => {
    const chain = stateChain([lab("fac-kind-bug", 0), lab("bug", 0), lab("fac-triage", 1)], table);
    expect(chain.map((s) => s.label)).toEqual(["fac-triage"]);
  });

  it("依時間排序，不信輸入順序", () => {
    const chain = stateChain([lab("fac-ready", 10), lab("fac-triage", 0), unlab("fac-triage", 12)], table);
    expect(chain.map((s) => s.label)).toEqual(["fac-triage", "fac-ready"]);
  });
});

describe("一定畫的路：每一條至少一筆合成 timeline", () => {
  const MAIN = [
    ["分辨", "規格"], ["規格", "實作"], ["實作", "審查"],
    ["審查", "驗證"], ["驗證", "上線"], ["上線", "監控"],
  ] as const;

  it("清單正好是六種：主線六條、跳過規格、停靠三條、回頭三條，沒有入口", () => {
    expect(REQUIRED_EDGES).toHaveLength(6 + 1 + 3 + 1 + 2 + 1);
    expect(REQUIRED_EDGES.some(([f, t]) => (f as string) === "入口" || (t as string) === "入口")).toBe(false);
  });

  it("沒走過的路也在，次數 0，而且都是一定畫的", () => {
    const line = deriveLine(input({ labels: ["fac-triage"], timeline: [lab("fac-triage", 0)] }));
    for (const [from, to] of REQUIRED_EDGES) {
      const e = line.edges.find((x) => x.from === from && x.to === to);
      expect(e, `${from}→${to}`).toBeDefined();
      expect(e?.required).toBe(true);
    }
    expect(edgeCount(line, "分辨", "規格")).toBe(0);
  });

  it("主線：分辨→規格→實作→審查→驗證", () => {
    const tl = [
      ...move(null, "fac-triage", 0), ...move("fac-triage", "fac-needs-spec", 100),
      ...move("fac-needs-spec", "fac-ready", 200), ...move("fac-ready", "fac-in-pr", 300),
      ...move("fac-in-pr", "fac-review-clean", 400), ...move("fac-review-clean", "fac-evidence", 500),
    ];
    const line = deriveLine(input({ labels: ["fac-evidence"], timeline: tl }));
    for (const [f, t] of MAIN.slice(0, 4)) expect(edgeCount(line, f, t), `${f}→${t}`).toBe(1);
    // review-clean → evidence 都在驗證站，不是一條路。
    expect(line.edges.some((e) => e.from === "驗證" && e.to === "驗證")).toBe(false);
    expect(line.current).toBe("驗證");
  });

  it("上線與監控：PR 合併了，驗證→上線，任務還帶 fac-evidence 或已關掉，現在所在的站都是上線", () => {
    const tl = [...move(null, "fac-evidence", 0)];
    const open = deriveLine(input({ labels: ["fac-evidence"], timeline: tl, pulls: [pull({ state: "merged" })] }));
    expect(edgeCount(open, "驗證", "上線")).toBe(1);
    expect(open.stations.find((s) => s.station === "上線")?.visited).toBe(true);
    expect(open.current).toBe("上線");
    const closed = deriveLine(
      input({ labels: [], timeline: tl, pulls: [pull({ state: "merged" })], task: { state: "closed" } as IssueRef }),
    );
    expect(closed.current).toBe("上線");
  });

  it("跳過規格：分辨→實作", () => {
    const line = deriveLine(
      input({ labels: ["fac-ready"], timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-ready", 60)] }),
    );
    expect(edgeCount(line, "分辨", "實作")).toBe(1);
    expect(line.stations.find((s) => s.station === "規格")?.visited).toBe(false);
    expect(line.stations.find((s) => s.station === "規格")?.not_visited_note).toMatch(/跳過/);
    const notes = line.stations.flatMap((s) => (s.not_visited_note ? [s.not_visited_note] : [])).join("\n");
    expect(notes).not.toMatch(/簡單|複雜/);
    expect(notes).toContain("直接實作");
    expect(notes).toContain("先寫規格");
  });

  it("停靠：分辨→三個停靠點", () => {
    for (const stop of ["fac-needs-info", "fac-needs-decision", "fac-wont-do"]) {
      const line = deriveLine(
        input({ labels: [stop], timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", stop, 60)] }),
      );
      expect(edgeCount(line, "分辨", stop), stop).toBe(1);
      expect(line.current).toBe(stop);
    }
  });

  it("回頭一：fac-needs-info→分辨", () => {
    const line = deriveLine(
      input({
        labels: ["fac-triage"],
        timeline: [
          ...move(null, "fac-triage", 0), ...move("fac-triage", "fac-needs-info", 60),
          ...move("fac-needs-info", "fac-triage", 120),
        ],
      }),
    );
    expect(edgeCount(line, "fac-needs-info", "分辨")).toBe(1);
  });

  it("回頭二：審查→實作、驗證→實作。走過兩次的那一條次數是 2", () => {
    const tl = [
      ...move(null, "fac-ready", 0), ...move("fac-ready", "fac-in-pr", 100),
      ...move("fac-in-pr", "fac-ready", 200), ...move("fac-ready", "fac-in-pr", 300),
      ...move("fac-in-pr", "fac-review-flagged", 400), ...move("fac-review-flagged", "fac-ready", 500),
      ...move("fac-ready", "fac-in-pr", 600), ...move("fac-in-pr", "fac-ready", 700),
    ];
    const line = deriveLine(input({ labels: ["fac-ready"], timeline: tl }));
    expect(edgeCount(line, "審查", "實作")).toBe(2);
    expect(edgeCount(line, "驗證", "實作")).toBe(1);
    expect(edgeCount(line, "實作", "審查")).toBe(3);
  });

  it("回頭三：監控→分辨。B3 不產生監控，但路在", () => {
    const line = deriveLine(input({ labels: [], timeline: [] }));
    expect(edgeCount(line, "監控", "分辨")).toBe(0);
  });
});

describe("表外", () => {
  it("狀態串裡表外的轉換照樣畫出來，標表外的路", () => {
    const line = deriveLine(
      input({
        labels: ["fac-needs-decision"],
        timeline: [
          ...move(null, "fac-triage", 0), ...move("fac-triage", "fac-needs-decision", 60),
          ...move("fac-needs-decision", "fac-triage", 120), ...move("fac-triage", "fac-needs-decision", 180),
        ],
      }),
    );
    const e = line.edges.find((x) => x.from === "fac-needs-decision" && x.to === "分辨");
    expect(e).toMatchObject({ count: 1, required: false });
  });

  it("派工表沒有的標籤當停靠點，記在 unknown_labels", () => {
    const t2 = { ...table, nodeOf: (l: string) => (l === "fac-weird" ? ({ kind: "stop", label: l, in_table: false } as const) : table.nodeOf(l)), statusLabels: new Set([...table.statusLabels, "fac-weird"]) };
    const line = deriveLine({ ...input({ labels: ["fac-weird"], timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-weird", 60)] }), table: t2 });
    expect(line.unknown_labels).toEqual(["fac-weird"]);
    expect(line.edges.find((e) => e.to === "fac-weird")?.required).toBe(false);
  });
});

describe("異常", () => {
  it("60 秒內先貼後撕：不異常", () => {
    const line = deriveLine(
      input({ labels: ["fac-ready"], timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-ready", 60)] }),
    );
    expect(line.anomaly).toBe(false);
    expect(line.current).toBe("實作");
  });

  it("同時帶兩個狀態標籤：異常，現在所在的站是空的", () => {
    const line = deriveLine(
      input({
        labels: ["fac-triage", "fac-ready", "fac-kind-bug"],
        timeline: [lab("fac-triage", 0), lab("fac-ready", 600)],
      }),
    );
    expect(line.anomaly).toBe(true);
    expect(line.current).toBeNull();
    expect(line.stations.some((s) => s.current)).toBe(false);
    expect(line.anomaly_reasons.join()).toMatch(/fac-triage.*fac-ready|fac-ready.*fac-triage/);
  });

  it("一個狀態標籤加一個類型標籤不是異常", () => {
    const line = deriveLine(input({ labels: ["fac-triage", "fac-kind-bug"], timeline: [lab("fac-triage", 0)] }));
    expect(line.anomaly).toBe(false);
  });

  it("同時對到兩個 PR：異常", () => {
    const line = deriveLine(
      input({ labels: ["fac-in-pr"], timeline: [lab("fac-in-pr", 0)], pulls: [pull({ number: 1 }), pull({ number: 2 })] }),
    );
    expect(line.anomaly).toBe(true);
    expect(line.anomaly_reasons.join()).toMatch(/#1.*#2/);
    // 現在的站只因標籤異常而留空，PR 異常不留空。
    expect(line.current).toBe("審查");
  });

  const closedTask = { state: "closed" } as IssueRef;

  it("已關掉、一個 merged 加一個 closed（#511 情形）：不異常，原因空，現在的站仍是上線", () => {
    const line = deriveLine(
      input({
        labels: [],
        timeline: [],
        task: closedTask,
        pulls: [pull({ number: 1, state: "merged" }), pull({ number: 2, state: "closed" })],
      }),
    );
    expect(line.anomaly).toBe(false);
    expect(line.anomaly_reasons).toEqual([]);
    expect(line.current).toBe("上線");
  });

  it("開著、一個 open 加一個 closed：不判多PR", () => {
    const line = deriveLine(
      input({
        labels: ["fac-in-pr"],
        timeline: [lab("fac-in-pr", 0)],
        pulls: [pull({ number: 1, state: "open" }), pull({ number: 2, state: "closed" })],
      }),
    );
    expect(line.anomaly).toBe(false);
    expect(line.anomaly_reasons).toEqual([]);
  });

  it("開著、一個 open 加一個 merged：判多PR，原因文字只列這兩個", () => {
    const line = deriveLine(
      input({
        labels: ["fac-in-pr"],
        timeline: [lab("fac-in-pr", 0)],
        pulls: [pull({ number: 1, state: "open" }), pull({ number: 2, state: "merged" }), pull({ number: 3, state: "closed" })],
      }),
    );
    expect(line.anomaly).toBe(true);
    expect(line.anomaly_reasons).toEqual(["對到 2 個 PR：#1、#2"]);
  });

  it("開著、兩個 closed：不判多PR", () => {
    const line = deriveLine(
      input({
        labels: ["fac-in-pr"],
        timeline: [lab("fac-in-pr", 0)],
        pulls: [pull({ number: 1, state: "closed" }), pull({ number: 2, state: "closed" })],
      }),
    );
    expect(line.anomaly).toBe(false);
  });

  it("已關掉、同時帶兩個狀態標籤：不異常", () => {
    const line = deriveLine(
      input({ labels: ["fac-triage", "fac-ready"], timeline: [lab("fac-triage", 0), lab("fac-ready", 600)], task: closedTask }),
    );
    expect(line.anomaly).toBe(false);
    expect(line.anomaly_reasons).toEqual([]);
  });

  it("已關掉、狀態標籤不在派工表：不異常", () => {
    const t2 = { ...table, nodeOf: (l: string) => (l === "fac-weird" ? ({ kind: "stop", label: l, in_table: false } as const) : table.nodeOf(l)), statusLabels: new Set([...table.statusLabels, "fac-weird"]) };
    const line = deriveLine({
      ...input({ labels: ["fac-weird"], timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-weird", 60)], task: closedTask }),
      table: t2,
    });
    expect(line.anomaly).toBe(false);
    expect(line.anomaly_reasons).toEqual([]);
  });

  it("開著、同時帶兩個狀態標籤：照舊異常", () => {
    const line = deriveLine(
      input({ labels: ["fac-triage", "fac-ready"], timeline: [lab("fac-triage", 0), lab("fac-ready", 600)] }),
    );
    expect(line.anomaly).toBe(true);
    expect(line.anomaly_reasons).toHaveLength(1);
  });

  it("沒有 PR：不判多PR", () => {
    const line = deriveLine(input({ labels: ["fac-in-pr"], timeline: [lab("fac-in-pr", 0)], pulls: [] }));
    expect(line.anomaly).toBe(false);
  });
});

describe("現在的站", () => {
  it("剛開、沒有 fac- 標籤：分辨", () => {
    const line = deriveLine(input({ labels: [], timeline: [] }));
    expect(line.current).toBe("分辨");
    expect(line.stations.find((s) => s.station === "分辨")?.visited).toBe(true);
    expect(line.stations.some((s) => (s.station as string) === "入口")).toBe(false);
  });

  it("任務關了但 PR 沒合併：沒有現在的站", () => {
    const line = deriveLine(
      input({ labels: ["fac-wont-do"], timeline: move(null, "fac-wont-do", 0), task: { state: "closed" } as IssueRef }),
    );
    expect(line.current).toBeNull();
    expect(line.anomaly).toBe(false);
  });
});

describe("上一個狀態", () => {
  it("等於狀態串的倒數第二個", () => {
    const tl = [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-ready", 60), ...move("fac-ready", "fac-in-pr", 120)];
    const line = deriveLine(input({ labels: ["fac-in-pr"], timeline: tl }));
    expect(line.previous_state).toBe("fac-ready");
  });

  it("只有一個狀態就沒有上一個", () => {
    const line = deriveLine(input({ labels: ["fac-triage"], timeline: [lab("fac-triage", 0)] }));
    expect(line.previous_state).toBeNull();
  });

  it("連續貼同一個標籤不算新狀態", () => {
    const chain = stateChain([lab("fac-triage", 0), unlab("fac-triage", 10), lab("fac-triage", 20)], table);
    expect(chain).toHaveLength(1);
  });
});

describe("站的資訊", () => {
  it("每一站的標籤事件、skill、派工紀錄、動作紀錄", () => {
    const line = deriveLine(
      input({
        labels: ["fac-ready"],
        timeline: [...move(null, "fac-triage", 0), ...move("fac-triage", "fac-ready", 60)],
        dispatch: { raw: "fac-ready", label: "fac-ready" },
      }),
    );
    expect(line.stations).toHaveLength(7);
    const impl = line.stations.find((s) => s.station === "實作");
    expect(impl).toMatchObject({ skill: "fac-implement", visited: true, current: true, trace: null });
    expect(impl?.label_events.map((e) => `${e.action}:${e.label}`)).toEqual(["labeled:fac-ready"]);
    expect(impl?.dispatch?.raw).toBe("fac-ready");
    const triage = line.stations.find((s) => s.station === "分辨");
    expect(triage?.label_events.map((e) => `${e.action}:${e.label}`)).toEqual(["labeled:fac-triage", "unlabeled:fac-triage"]);
    expect(triage?.dispatch).toBeNull();
    expect(line.stations.find((s) => s.station === "審查")?.not_visited_note).toMatch(/還沒走到/);
  });
});
