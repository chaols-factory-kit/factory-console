import { describe, expect, it } from "vitest";
import type { Station, WeeklyQuestion } from "../../shared/model.ts";
import type { DispatchRow } from "./dispatch-rounds-full.ts";
import { computeBetter } from "./weekly-better.ts";
import { DAY_MS, windowOf } from "./weekly-common.ts";
import { computeFocus } from "./weekly-focus.ts";
import { computeUpgrade } from "./weekly-upgrade.ts";
import type { WhereRound } from "./where-rounds.ts";

const NOW = Date.parse("2026-12-11T00:00:00Z");
const win = windowOf(NOW);
const MIN = 60_000;

function ok(q: WeeklyQuestion) {
  if (!q.ok) throw new Error("not ok");
  return q;
}

// ---- 第一題 ----
// 每 10 分鐘一列，從 from 開始，共 n 列。
function rows(n: number, f: (i: number) => Partial<DispatchRow> = () => ({})): DispatchRow[] {
  return Array.from({ length: n }, (_, i) => ({
    at: win.from + i * 10 * MIN,
    running: true,
    halt: null,
    wait: null,
    ...f(i),
  }));
}
const perDay = 144;

describe("computeUpgrade", () => {
  it("涵蓋不到 3 天停在第一步，後面不畫，stopped_at 與 skipped_why 有值", () => {
    const q = ok(computeUpgrade(rows(perDay * 2), win));
    expect(q.steps.map((s) => s.key)).toEqual(["enough"]);
    expect(q.stopped_at).toBe("enough");
    expect(q.skipped_why).toBeTruthy();
    expect(q.verdict).toBe("unknown");
  });
  it("剛好 3 天算夠", () => {
    const q = ok(computeUpgrade(rows(perDay * 3 + 1), win));
    expect(q.steps.map((s) => s.key)).toEqual(["enough", "claude", "github", "cpu"]);
    expect(q.stopped_at).toBeNull();
  });
  it("沒有事做停在第一步", () => {
    const q = ok(computeUpgrade(rows(perDay * 4, () => ({ running: false })), win));
    expect(q.stopped_at).toBe("enough");
  });
  const n = 200; // 有事做 200 列
  it("Claude 剛好 5% 算擋住；4.5% 四捨五入成 5% 也算", () => {
    const at5 = ok(computeUpgrade(rows(n, (i) => (i < 10 ? { halt: "usage-limit" } : {})).concat(rows(0)), win));
    // 涵蓋要夠：補一列在第 4 天
    expect(at5.stopped_at).toBe("enough");
    const long = (k: number) =>
      rows(perDay * 4, (i) => (i < k ? { halt: "usage-limit" } : {}));
    const total = perDay * 4;
    const q5 = ok(computeUpgrade(long(Math.ceil(total * 0.05)), win));
    expect(q5.steps[1]!.so.verdict).toBe("over");
    const q4 = ok(computeUpgrade(long(Math.floor(total * 0.04)), win));
    expect(q4.steps[1]!.so.verdict).toBe("pass");
  });
  it("CPU 剛好 20% 算偏擠，19% 不算；沒有機器資料的列不進分母", () => {
    const total = perDay * 4;
    const at = (k: number) => rows(total, (i) => ({ wait: i < k ? 1 : 0 }));
    expect(ok(computeUpgrade(at(total * 0.2), win)).steps[3]!.so.verdict).toBe("watch");
    expect(ok(computeUpgrade(at(total * 0.19), win)).steps[3]!.so.verdict).toBe("pass");
    // 一半的列沒有機器資料：分母只算有的那一半
    const half = rows(total, (i) => (i % 2 === 0 ? { wait: i % 4 === 0 ? 1 : 0 } : { wait: null }));
    const s = ok(computeUpgrade(half, win)).steps[3]!;
    expect(s.seen.map((x) => x.t).join("")).toContain("50%");
  });
  it("Claude 與 GitHub 都達標時結論兩項都寫；都沒達標寫沒有明顯被擋", () => {
    const total = perDay * 4;
    const both = ok(
      computeUpgrade(rows(total, (i) => (i < 50 ? { halt: "usage-limit" } : i < 100 ? { halt: "github-quota" } : {})), win),
    );
    const text = both.conclusion.map((x) => x.t).join("");
    expect(text).toContain("Claude");
    expect(text).toContain("GitHub");
    expect(both.verdict).toBe("over");
    const none = ok(computeUpgrade(rows(total), win));
    expect(none.conclusion.map((x) => x.t).join("")).toBe("這週沒有明顯被擋");
  });
  it("追查名單全部帶、由新到舊；相隔太遠的拆成兩段", () => {
    const total = perDay * 4;
    const q = ok(
      computeUpgrade(rows(total, (i) => (i === 3 || i === 4 || i === 20 ? { halt: "usage-limit" } : {})), win),
    );
    const t = q.steps[1]!.trace;
    if (t.kind !== "spans") throw new Error();
    expect(t.rows).toHaveLength(2);
    expect(t.rows[0]!.from > t.rows[1]!.from).toBe(true);
    expect(t.rows[1]!.to).toBe(new Date(win.from + 5 * 10 * MIN).toISOString());
  });
  it("running 是陣列與 halt 非空也算有事做", () => {
    const q = ok(computeUpgrade(rows(perDay * 4, () => ({ running: false, halt: "usage-limit" })), win));
    expect(q.steps[1]!.so.verdict).toBe("over");
  });
});

// ---- 第二題 ----
let seq = 0;
function rd(o: Partial<WhereRound>): WhereRound {
  seq += 1;
  return {
    id: `r${seq}`,
    at: win.from + DAY_MS,
    ms: 10 * MIN,
    task: 1,
    station: "實作",
    skill: null,
    tokens: 100,
    cost: null,
    turns: null,
    prompt: null,
    cache_read: null,
    result: "success",
    ...o,
  };
}
// 一筆做完的任務：上線一輪，實作 impl 輪。
function done(task: number, weekOffsetDays: number, o: { tokens?: number | null; ms?: number | null; impl?: number } = {}) {
  const at = win.from + weekOffsetDays * DAY_MS;
  const out: WhereRound[] = [rd({ task, station: "上線", at, tokens: o.tokens === undefined ? 100 : o.tokens, ms: o.ms === undefined ? 10 * MIN : o.ms })];
  for (let i = 0; i < (o.impl ?? 1); i++) out.push(rd({ task, station: "實作", at: at - 1000, tokens: o.tokens === null ? null : 0, ms: 0 }));
  return out;
}
function many(from: number, count: number, weekOffsetDays: number, o: Parameters<typeof done>[2] = {}) {
  return Array.from({ length: count }, (_, i) => done(from + i, weekOffsetDays, o)).flat();
}
const noLog = [] as never[];

describe("computeBetter", () => {
  it("任何一週不足 5 筆停在第一步", () => {
    const q = ok(computeBetter([...many(1, 5, 1), ...many(100, 4, -3)], noLog, [], win));
    expect(q.steps.map((s) => s.key)).toEqual(["enough"]);
    expect(q.stopped_at).toBe("enough");
  });
  it("做完的任務算在最早上線那一週（兩輪上線，最早在上週）", () => {
    const rounds = [...many(1, 5, 1), ...many(100, 4, -3)];
    const extra = done(200, -3).concat(rd({ task: 200, station: "上線", at: win.from + DAY_MS }));
    const q = ok(computeBetter([...rounds, ...extra], noLog, [], win));
    expect(q.stopped_at).toBeNull(); // 上週 5 筆，200 算上週
  });
  const base = (cur: number, prev: number, f: "tokens" | "ms" = "tokens") => [
    ...many(1, 5, 1, { [f]: cur }),
    ...many(100, 5, -3, { [f]: prev }),
  ];
  it("剛好 10% 不算變化，超過才算；越低越好", () => {
    expect(ok(computeBetter(base(110, 100), noLog, [], win)).steps[1]!.so.verdict).toBe("plain");
    expect(ok(computeBetter(base(111, 100), noLog, [], win)).steps[1]!.so.verdict).toBe("worse");
    expect(ok(computeBetter(base(89, 100), noLog, [], win)).steps[1]!.so.verdict).toBe("better");
  });
  it("上週 0 本週大於 0 寫從 0 到 X 判變差；兩週都 0 沒有變化", () => {
    const s = ok(computeBetter(base(50, 0), noLog, [], win)).steps[1]!;
    expect(s.so.verdict).toBe("worse");
    expect(s.seen.map((x) => x.t).join("")).toContain("從 0 到");
    expect(ok(computeBetter(base(0, 0), noLog, [], win)).steps[1]!.so.verdict).toBe("plain");
  });
  it("一個指標整週沒有資料不用它判斷", () => {
    const rounds = [...many(1, 5, 1, { tokens: null }), ...many(100, 5, -3, { tokens: null })];
    const q = ok(computeBetter(rounds, noLog, [], win));
    expect(q.steps[1]!.so.verdict).toBe("unknown");
  });
  it("兩好一壞是看不出來；兩個以上同向且沒有反向才下結論", () => {
    // token 變好、跑多久變好、重做率變差
    const good = (start: number, w: number, redo: boolean, tokens: number, ms: number) =>
      Array.from({ length: 5 }, (_, i) => done(start + i, w, { tokens, ms, impl: redo ? 2 : 1 })).flat();
    const mixed = [...good(1, 1, true, 50, 5 * MIN), ...good(100, -3, false, 100, 10 * MIN)];
    const q = ok(computeBetter(mixed, noLog, [], win));
    expect(q.verdict).toBe("plain");
    expect(q.conclusion.map((x) => x.t).join("")).toContain("看不出來");
    const better = [...good(1, 1, false, 50, 5 * MIN), ...good(100, -3, false, 100, 10 * MIN)];
    expect(ok(computeBetter(better, noLog, [], win)).verdict).toBe("better");
    const worse = [...good(1, 1, false, 150, 15 * MIN), ...good(100, -3, false, 100, 10 * MIN)];
    expect(ok(computeBetter(worse, noLog, [], win)).verdict).toBe("over");
  });
  it("重做率只算實作審查驗證：分辨多輪不算", () => {
    const rounds = [...many(1, 5, 1), ...many(100, 5, -3)];
    const withIntake = rounds.concat(Array.from({ length: 5 }, (_, i) => [rd({ task: 1 + i, station: "分辨" }), rd({ task: 1 + i, station: "分辨" })]).flat());
    const q = ok(computeBetter(withIntake, noLog, [], win));
    expect(q.steps[3]!.so.verdict).toBe("plain");
  });
  it("commit 為 null 時第 6 步仍有帳本列且整題不失敗", () => {
    const at = win.from + DAY_MS;
    const q = ok(
      computeBetter(base(100, 100), [{ date: "2026-12-05", at: Date.parse("2026-12-05T00:00:00Z"), title: "訊號" }], null, win),
    );
    const last = q.steps[q.steps.length - 1]!;
    expect(at).toBeGreaterThan(0);
    expect(last.trace.kind).toBe("changes");
    if (last.trace.kind !== "changes") throw new Error();
    expect(last.trace.commits).toBeNull();
    expect(last.trace.log).toHaveLength(1);
    expect(last.so.text).toContain("commit 讀不到");
  });
});

// ---- 第三題 ----
const opts = { ratio: 2, minRuns: 3 };
function st(station: Station, tokens: (number | null)[], task0 = 1, at = win.from + DAY_MS): WhereRound[] {
  return tokens.map((t, i) => rd({ station, tokens: t, task: task0 + i, at: at + i }));
}
// 本週 20 輪以上的底：「實作」19 輪 100 + 1 輪 1000（中位數 100）。
const bg = () => st("實作", [...Array<number>(19).fill(100), 1000]);

describe("computeFocus", () => {
  it("本週少於 20 輪停在第一步", () => {
    const q = ok(computeFocus(st("實作", Array<number>(19).fill(100)), [], opts, win));
    expect(q.stopped_at).toBe("enough");
    expect(q.steps).toHaveLength(1);
  });
  it("多花 = 特別重的輪超出中位數的部分，加總", () => {
    const q = ok(computeFocus(st("實作", [...Array<number>(18).fill(100), 300, 500]), [], opts, win));
    const s = q.steps.find((x) => x.key === "station-實作")!;
    expect(s.seen.map((x) => x.t).join("")).toContain("特別重 2 輪");
    expect(q.conclusion.map((x) => x.t).join("")).toContain("多花 600");
  });
  it("ratio 讀設定", () => {
    const rounds = st("實作", [...Array<number>(19).fill(100), 300]);
    expect(ok(computeFocus(rounds, [], { ratio: 2, minRuns: 3 }, win)).verdict).toBe("watch");
    expect(ok(computeFocus(rounds, [], { ratio: 4, minRuns: 3 }, win)).verdict).toBe("plain");
  });
  it("少於 min_runs 的站整站不比", () => {
    const rounds = [...st("實作", Array<number>(18).fill(100)), ...st("審查", [10, 1000], 100)];
    const q = ok(computeFocus(rounds, [], opts, win));
    expect(q.steps.some((s) => s.key === "station-審查")).toBe(false);
    expect(q.conclusion.map((x) => x.t).join("")).toBe("這週沒有特別重的輪");
  });
  it("沒有特別重的輪：不指一站", () => {
    const q = ok(computeFocus(st("實作", Array<number>(20).fill(100)), [], opts, win));
    expect(q.verdict).toBe("plain");
    expect(q.conclusion.map((x) => x.t).join("")).toBe("這週沒有特別重的輪");
    expect(q.steps.some((s) => s.key === "top")).toBe(false);
  });
  it("全部缺 token", () => {
    const q = ok(computeFocus(st("實作", Array<null>(20).fill(null)), [], opts, win));
    expect(q.verdict).toBe("unknown");
    expect(q.stopped_at).toBe("heavy");
  });
  it("每一站一步，由多到少排", () => {
    const rounds = [
      ...st("實作", [...Array<number>(10).fill(100), 400]),
      ...st("審查", [...Array<number>(10).fill(100), 1000], 100),
    ];
    const keys = ok(computeFocus(rounds, [], opts, win)).steps.map((s) => s.key);
    expect(keys.filter((k) => k.startsWith("station-"))).toEqual(["station-審查", "station-實作"]);
  });
  const tied = (impl: WhereRound[], rev: WhereRound[]) => ok(computeFocus([...impl, ...rev], [], opts, win));
  const topNote = (q: ReturnType<typeof ok>) => q.steps.find((s) => s.key === "top")!.seen.map((x) => x.t).join("");
  it("平手第一層：重做率較高的站在前，並寫明用了哪一條", () => {
    // 兩站各一輪特別重（多花 300），審查的任務有重做（同任務兩輪）
    const impl = st("實作", [...Array<number>(10).fill(100), 400], 1);
    const rev = st("審查", [...Array<number>(10).fill(100), 400], 1); // 任務 1..11 與實作同號，各站內每任務一輪
    rev.push(rd({ station: "審查", task: 1, tokens: 100, at: win.from + 5 * DAY_MS }));
    const q = tied(impl, rev);
    expect(topNote(q)).toContain("審查");
    expect(topNote(q)).toContain("重做率較高");
  });
  it("平手第二層：重做率相同，本週輪數較多的在前", () => {
    const impl = st("實作", [...Array<number>(10).fill(100), 400], 1);
    const rev = [...st("審查", [...Array<number>(10).fill(100), 400], 1), ...st("審查", [100, 100], 50)];
    const q = tied(impl, rev);
    expect(topNote(q)).toContain("審查");
    expect(topNote(q)).toContain("本週輪數較多");
  });
  it("平手第三層：站別順序在前", () => {
    const impl = st("實作", [...Array<number>(10).fill(100), 400], 1);
    const rev = st("審查", [...Array<number>(10).fill(100), 400], 1);
    const q = tied(impl, rev);
    expect(topNote(q)).toContain("實作");
    expect(topNote(q)).toContain("站別順序在前");
  });
  it("上週對照只並排，上週沒有也不失敗", () => {
    const q = ok(computeFocus(bg(), [], opts, win));
    expect(q.steps[q.steps.length - 1]!.key).toBe("prev");
    const prevRounds = st("實作", [...Array<number>(10).fill(100), 400], 1, win.prevFrom + DAY_MS);
    const q2 = ok(computeFocus(bg(), prevRounds, opts, win));
    expect(q2.steps[q2.steps.length - 1]!.seen.map((x) => x.t).join("")).toContain("上週實作多花 300");
  });
});
