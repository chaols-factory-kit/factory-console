import { describe, expect, it } from "vitest";
import type { Task } from "./model.ts";
import { STATION_KEYS, STATION_META, keyOfSegment, keyOfStation, stationStates, stationOfKey, type StationKey } from "./task-stations.ts";

const ALL: Array<[string, StationKey]> = [
  ["分辨", "triage"], ["規格", "spec"], ["實作", "implement"],
  ["審查", "review"], ["驗證", "verify"], ["上線", "ship"],
];

interface Over {
  visited?: string[];
  current?: string | null;
  edges?: Array<{ from: string; to: string; count: number; required?: boolean }>;
  box?: string | null;
  state?: "running" | "waiting" | "queued";
  stopped_from?: string | null;
  awaiting_children?: boolean;
  labels?: string[];
  noLine?: boolean;
  summary?: { visited: number; back: number };
  pulls?: unknown[];
  closed?: boolean;
}
function task(o: Over = {}): Task {
  const names = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"];
  const visited = o.visited ?? [];
  const line = o.noLine
    ? undefined
    : {
        stations: names.map((n) => ({
          station: n,
          visited: visited.includes(n),
          current: o.current === n,
          label_events: [],
          comments: [],
        })),
        edges: (o.edges ?? []).map((e) => ({ required: true, ...e })),
        current: o.current ?? null,
        previous_state: null,
        waiting: [],
        waiting_items: [],
        ...(o.summary ? { summary: o.summary } : {}),
      };
  return {
    number: 1,
    title: "t",
    body: "",
    state: o.closed ? "closed" : "open",
    status_labels: o.labels ?? [],
    kind_labels: [],
    label_events: [],
    pulls: o.pulls ?? [],
    line,
    place:
      o.closed || o.box === null
        ? null
        : {
            box: o.box ?? "實作",
            state: o.state ?? "running",
            since: null,
            blocker_station: false,
            stopped_from: o.stopped_from ?? null,
            ...(o.awaiting_children ? { awaiting_children: true } : {}),
          },
  } as unknown as Task;
}
const by = (t: Task, k: StationKey, parent: Task | null = null) =>
  stationStates(t, parent).stations.find((s) => s.key === k);

describe("站名與網址片段", () => {
  it("六個站依序，片段與畫面名對得上", () => {
    expect(STATION_KEYS).toHaveLength(6);
    expect(STATION_KEYS).toEqual(ALL.map(([, k]) => k));
    for (const [name, key] of ALL) {
      expect(STATION_META[key]).toEqual({ key, station: name, segment: key, label: name });
      expect(keyOfStation(name as never)).toBe(key);
      expect(stationOfKey(key)).toBe(name);
    }
  });
  it("舊網址片段 intake 對到分辨", () => {
    expect(keyOfSegment("intake")).toBe("triage");
  });
  it("監控沒有分頁", () => {
    expect(keyOfStation("監控")).toBeNull();
  });
});

describe("stationStates：走過、現在、還沒走到", () => {
  it("走過的 walked、現在的 current、後面的 ahead 並有原因", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    const r = stationStates(t, null);
    expect(r.current).toBe("implement");
    expect(r.stations.map((s) => s.key)).toEqual(STATION_KEYS);
    expect(by(t, "triage")?.status).toBe("walked");
    expect(by(t, "implement")?.status).toBe("current");
    expect(by(t, "review")?.status).toBe("ahead");
    expect(by(t, "review")?.reason).toBeTruthy();
  });
  it("走過幾次：edges 進入該站的 count 加總", () => {
    const t = task({
      visited: ["分辨", "規格", "實作", "審查"],
      current: "審查",
      box: "審查",
      edges: [
        { from: "規格", to: "實作", count: 1 },
        { from: "審查", to: "實作", count: 2, required: false },
        { from: "實作", to: "審查", count: 3 },
      ],
    });
    expect(by(t, "implement")?.count).toBe(3);
    expect(by(t, "review")?.count).toBe(3);
  });
  it("退回要重走：現在在前面，後面走過的 redo", () => {
    const t = task({ visited: ["分辨", "實作", "審查"], current: "實作", box: "實作" });
    expect(by(t, "review")?.redo).toBe(true);
    expect(by(t, "review")?.status).toBe("walked");
    expect(by(t, "implement")?.redo).toBe(false);
    expect(by(t, "triage")?.redo).toBe(false);
  });
  it("沒有退回就沒有 redo", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    expect(stationStates(t, null).stations.some((s) => s.redo)).toBe(false);
  });
  it("現在停在停靠點（標籤名）時，現在是最後走過的那一站", () => {
    const t = task({ visited: ["分辨"], current: "fac-needs-info", box: "待補充" });
    expect(stationStates(t, null).current).toBe("triage");
  });
  it("已關任務：現在是最後走到的那一站", () => {
    const t = task({ visited: ["分辨", "實作", "審查", "驗證", "上線"], current: null, closed: true });
    const r = stationStates(t, null);
    expect(r.current).toBe("ship");
    expect(by(t, "ship")?.status).not.toBe("ahead");
  });
  it("已關任務的精簡版沒有 stations：不丟錯，次數 0", () => {
    const t = task({ closed: true, summary: { visited: 6, back: 1 } });
    (t as unknown as { line: { stations: unknown[] } }).line.stations = [];
    (t as unknown as { line: { edges: unknown[] } }).line.edges = [];
    expect(() => stationStates(t, null)).not.toThrow();
    expect(stationStates(t, null).stations.every((s) => s.count === 0)).toBe(true);
  });
});

describe("stationStates：等你決定掛哪一站", () => {
  const w = (o: Over) => stationStates(task({ state: "waiting", visited: ["分辨", "規格", "實作", "審查"], current: "審查", ...o }), null);
  it("規格關卡 → spec", () => {
    const r = w({ box: "規格關卡" });
    expect(r.stations.find((s) => s.key === "spec")?.status).toBe("waiting");
  });
  it("審查關卡 → review", () => {
    expect(w({ box: "審查關卡" }).stations.find((s) => s.key === "review")?.status).toBe("waiting");
  });
  it("帶 fac-review-flagged 且在等 → review", () => {
    const r = w({ box: "實作", labels: ["fac-review-flagged"], current: "實作" });
    expect(r.stations.find((s) => s.key === "review")?.status).toBe("waiting");
  });
  it("帶 fac-review-flagged 但不在等 → 不是 waiting", () => {
    const r = stationStates(task({ box: "實作", state: "running", labels: ["fac-review-flagged"], visited: ["分辨", "實作"], current: "實作" }), null);
    expect(r.stations.some((s) => s.status === "waiting")).toBe(false);
  });
  it("驗證關卡 → verify", () => {
    expect(w({ box: "驗證關卡" }).stations.find((s) => s.key === "verify")?.status).toBe("waiting");
  });
  it("待補充、待裁決且 stopped_from 是站名 → 那一站", () => {
    expect(w({ box: "待裁決", stopped_from: "實作" }).stations.find((s) => s.key === "implement")?.status).toBe("waiting");
    expect(w({ box: "待補充", stopped_from: "分辨" }).stations.find((s) => s.key === "triage")?.status).toBe("waiting");
  });
  it("待裁決、來源不明 → 最後走過的那一站", () => {
    expect(w({ box: "待裁決", stopped_from: "來源不明" }).stations.find((s) => s.key === "review")?.status).toBe("waiting");
  });
  it("異常 → 最後走過的那一站", () => {
    expect(w({ box: "異常" }).stations.find((s) => s.key === "review")?.status).toBe("waiting");
  });
  it("stopped_from 落在監控 → 最後走過的那一站", () => {
    expect(w({ box: "待裁決", stopped_from: "監控" }).stations.find((s) => s.key === "review")?.status).toBe("waiting");
  });
  it("其他 box 不在等你", () => {
    expect(w({ box: "實作", current: "實作" }).stations.some((s) => s.status === "waiting")).toBe(false);
  });
  it("同時只有一站是 waiting", () => {
    expect(w({ box: "規格關卡" }).stations.filter((s) => s.status === "waiting")).toHaveLength(1);
  });
});

describe("stationStates：不用走的站", () => {
  it("簡單任務沒走過規格而已經過了規格 → skipped", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    const s = by(t, "spec");
    expect(s?.status).toBe("skipped");
    expect(s?.reason).toBeTruthy();
  });
  it("還沒到規格時，規格是 ahead，不是 skipped", () => {
    const t = task({ visited: ["分辨"], current: "分辨", box: "分辨" });
    expect(by(t, "spec")?.status).toBe("ahead");
  });
  it("主任務等子任務：實作、審查、驗證 skipped", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
    for (const k of ["implement", "review", "verify"] as const) expect(by(t, k)?.status).toBe("skipped");
    expect(by(t, "ship")?.status).toBe("ahead");
  });
});

describe("stationStates：主任務靠子任務", () => {
  const kid = (closed: boolean, running = false): Task => task({ closed, state: running ? "running" : "queued" });
  const closedMain = () => task({ closed: true, visited: ["分辨", "規格", "上線"], current: "上線" });
  it("關掉的主任務，子任務 3／3：實作、審查、驗證走過", () => {
    const r = stationStates(closedMain(), null, [kid(true), kid(true), kid(true)]);
    for (const k of ["implement", "review", "verify"] as const) {
      const s = r.stations.find((x) => x.key === k);
      expect(s?.status).toBe("walked");
      expect(s?.reason).toBe("子任務 3／3");
    }
  });
  it("還在做：寫幾個在跑，不算走過", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
    const s = stationStates(t, null, [kid(true), kid(false, true), kid(false)]).stations.find((x) => x.key === "implement");
    expect(s?.status).toBe("skipped");
    expect(s?.reason).toBe("子任務 1／3，1 個在跑");
  });
  it("沒有子任務的關掉任務照舊", () => {
    expect(by(closedMain(), "implement")?.status).toBe("ahead");
  });
});

describe("stationStates：子任務", () => {
  it("前面沒走過的不在陣列裡，後面是 ahead", () => {
    const t = task({ visited: ["實作"], current: "實作", box: "實作" });
    const r = stationStates(t, task());
    expect(r.stations.map((s) => s.key)).toEqual(["implement", "review", "verify", "ship"]);
    expect(r.stations[1]?.status).toBe("ahead");
  });
  it("子任務沒有任何一站走過：至少留下分辨之後的整排不丟錯", () => {
    const r = stationStates(task({ box: "實作" }), task());
    expect(r.current).toBe("triage");
    expect(r.stations.length).toBeGreaterThan(0);
  });
});

describe("stationStates：空的時候", () => {
  it("line 缺：只有分辨，其餘 ahead，不丟錯", () => {
    const t = task({ noLine: true });
    const r = stationStates(t, null);
    expect(r.current).toBe("triage");
    expect(r.stations.map((s) => s.key)).toEqual(STATION_KEYS);
    expect(r.stations[0]?.status).toBe("current");
    expect(r.stations.slice(1).every((s) => s.status === "ahead")).toBe(true);
  });
  it("沒有任何一站走過：current 是 triage", () => {
    expect(stationStates(task({ visited: [] }), null).current).toBe("triage");
  });
  it("place 是 null（已關）而且 line 缺也不丟錯", () => {
    expect(() => stationStates(task({ noLine: true, closed: true }), null)).not.toThrow();
  });
});

describe("stationStates：每一站的輪", () => {
  const note = (commit: string, at: string) => ({ body: "b", at, commit });
  it("審查與驗證：舊快取沒有 rounds，由 risk_note、evidence 組一輪", () => {
    const t = task({
      visited: ["分辨", "實作", "審查", "驗證"],
      current: "驗證",
      pulls: [{ number: 5, head_sha: "abc1234", risk_note: note("abc1234", "2026-01-02"), evidence: note("abc1234", "2026-01-03"), evidence_valid: true }],
    });
    expect(by(t, "review")?.rounds).toHaveLength(1);
    expect(by(t, "verify")?.rounds[0]?.commit).toBe("abc1234");
    expect(by(t, "triage")?.rounds).toEqual([]);
  });
  it("有 rounds 就用它，順序照給的（新的在前）", () => {
    const t = task({
      visited: ["實作", "審查"],
      current: "審查",
      pulls: [{ number: 5, head_sha: "b", risk_note: null, evidence: null, evidence_valid: false, rounds: [
        { commit: "bbbbbbb", risk_note: null, evidence: null, evidence_valid: false },
        { commit: "aaaaaaa", risk_note: note("aaaaaaa", "2026-01-01"), evidence: null, evidence_valid: false },
      ] }],
    });
    expect(by(t, "review")?.rounds.map((r) => r.commit)).toEqual(["bbbbbbb", "aaaaaaa"]);
  });
  it("沒有 PR：rounds 是空陣列", () => {
    expect(by(task({ visited: ["分辨"], current: "分辨" }), "review")?.rounds).toEqual([]);
  });
});
