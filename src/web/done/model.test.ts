import { afterEach, describe, expect, it } from "vitest";
import type { Relations } from "../../shared/model.ts";
import type { SeverityLevel } from "../../shared/severity.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { buildView, intervalOf, spanText, toDoneTasks, type DoneSource, type DoneTask, type DoneView, type Query, type Range, type SourceTask } from "./model.ts";

const ms = (iso: string) => Date.parse(iso);
// 星期三。vitest 設定 TZ=UTC。
const NOW = ms("2026-03-18T12:34:00Z");
const H = 3_600_000;
const RANGES: Range[] = ["1h", "3h", "8h", "today", "yesterday", "7d", "30d", "all"];

const task = (number: number, o: Partial<SourceTask> = {}): SourceTask => ({
  number,
  title: `範例：任務 ${number}`,
  state: "closed",
  kind_labels: [],
  severity: { level: null, labels: [], conflict: false },
  ...(o.state === "open" ? {} : { closed_at: "2026-03-18T12:00:00Z" }),
  ...o,
});
const sev = (level: SeverityLevel) => ({ level, labels: [`fac-sev-${level}`], conflict: false });
const rel = (o: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...o,
});
// 每一筆都讀得到，parents 有寫的才有主任務。
const okFor = (tasks: SourceTask[], parents: Record<number, number> = {}, extra: Record<number, Relations> = {}): RelationsState => ({
  phase: "loaded",
  status: "ok",
  relations: { ...Object.fromEntries(tasks.map((t) => [t.number, rel({ parent: parents[t.number] ?? null })])), ...extra },
});

const query = (o: Partial<Query> = {}): Query => ({
  range: "today",
  zoom: null,
  mode: "main",
  text: "",
  kind: null,
  severity: null,
  backOnly: false,
  wontOnly: false,
  ...o,
});

const tasksOf = (s: DoneSource): DoneTask[] => {
  if (s.status === "loading") throw new Error("還在讀");
  return s.tasks;
};
const one = (s: DoneSource, n: number): DoneTask => tasksOf(s).find((t) => t.number === n)!;
const sourceOf = (tasks: SourceTask[], parents: Record<number, number> = {}) => toDoneTasks(tasks, okFor(tasks, parents), true);
const numbers = (v: DoneView) => v.rows.map((r) => r.number);

const back = (n: number) => ({ stations: [], edges: [], summary: { visited: 7, back: n } });

// 主任務 10（功能、重大）有子任務 11、12、13；主任務 20（修錯）沒有子任務；主任務 30 還開著，有已關子任務 31。
const SAMPLE: SourceTask[] = [
  task(10, { title: "匯出 Report", kind_labels: ["fac-kind-feature"], severity: sev("major"), closed_at: "2026-03-18T12:00:00Z" }),
  task(11, { title: "export 子任務 1：資料層", closed_at: "2026-03-18T10:00:00Z", line: back(2) }),
  task(12, { title: "export 子任務 2：畫面", kind_labels: ["fac-kind-copy"], severity: sev("normal"), closed_at: "2026-03-17T09:00:00Z" }),
  task(13, { title: "export 子任務 3：不做的那一塊", closed_at: "2026-03-18T11:00:00Z", wont_do: true }),
  task(20, { title: "修好登入", kind_labels: ["fac-kind-bug"], closed_at: "2026-03-18T12:30:00Z" }),
  task(21, { title: "不做的想法", closed_at: "2026-03-01T12:00:00Z", wont_do: true }),
  task(30, { title: "大工程", state: "open", kind_labels: ["fac-kind-chore"] }),
  task(31, { title: "big 子任務 1：打底", closed_at: "2026-03-18T05:00:00Z" }),
];
const PARENTS = { 11: 10, 12: 10, 13: 10, 31: 30 };
const sample = () => sourceOf(SAMPLE, PARENTS);

describe("toDoneTasks", () => {
  it("子任務有 root、標題去掉前綴、沒有類型的用主任務的", () => {
    const s = sample();
    expect(s.status).toBe("ok");
    expect(one(s, 11)).toMatchObject({ root: 10, title: "資料層", kind: ["fac-kind-feature"] });
    expect(one(s, 12).kind).toEqual(["fac-kind-copy"]);
    expect(one(s, 31)).toMatchObject({ root: 30, kind: ["fac-kind-chore"] });
    expect(one(s, 10)).toMatchObject({ root: null, title: "匯出 Report" });
  });

  it("closedAt 是毫秒，開著是 null；wontDo 照任務", () => {
    const s = sample();
    expect(one(s, 10).closedAt).toBe(ms("2026-03-18T12:00:00Z"));
    expect(one(s, 30).closedAt).toBeNull();
    expect(one(s, 13).wontDo).toBe(true);
    expect(one(s, 10).wontDo).toBe(false);
  });

  it("多層沿著往上走到最上層", () => {
    const tasks = [task(1), task(2), task(3)];
    expect(one(sourceOf(tasks, { 3: 2, 2: 1 }), 3).root).toBe(1);
  });

  it("成環就停在自己", () => {
    const tasks = [task(1), task(2), task(3)];
    const s = sourceOf(tasks, { 1: 2, 2: 1, 3: 1 });
    expect(tasksOf(s).map((t) => t.root)).toEqual([null, null, null]);
  });

  it("主任務不在清單裡，仍算子任務", () => {
    expect(one(sourceOf([task(5)], { 5: 99 }), 5).root).toBe(99);
  });

  it("退回次數：有 summary 讀它，沒有就加總不在固定路上的邊；主任務加上子任務的", () => {
    const edges = {
      stations: [],
      edges: [
        { from: "實作", to: "審查", count: 5, required: true },
        { from: "審查", to: "實作", count: 2, required: false },
        { from: "驗證", to: "實作", count: 1, required: false },
      ],
    };
    const tasks = [task(1, { line: edges }), task(2, { line: back(4) }), task(3)];
    const s = sourceOf(tasks, { 2: 1 });
    expect(one(s, 2).back).toBe(4);
    expect(one(s, 1).back).toBe(7);
    expect(one(s, 3).back).toBe(0);
  });

  it("line 沒有帶邊的，退回算 0，不當掉", () => {
    const tasks = [task(1, { line: { stations: [] } as unknown as SourceTask["line"] })];
    expect(one(sourceOf(tasks), 1).back).toBe(0);
  });

  it("prs 只有已合併的", () => {
    const pulls = [
      { number: 7, state: "merged" as const },
      { number: 8, state: "closed" as const },
      { number: 9, state: "open" as const },
      { number: 10, state: "merged" as const },
    ];
    expect(one(sourceOf([task(1, { pulls })]), 1).prs).toEqual([7, 10]);
  });

  it("外迴圈任務只有等廠主時才列", () => {
    const outer = { waiting: null, count: 0 };
    const tasks = [task(1, { outer }), task(2)];
    expect(tasksOf(sourceOf(tasks)).map((t) => t.number)).toEqual([2]);
  });

  describe("關聯讀不到與讀取中", () => {
    const tasks = [task(1), task(2, { title: "x 子任務 1：子" }), task(3, { state: "open" })];

    it("no-credential：degraded，每一筆都當主任務，還沒讀完也一樣", () => {
      const s = toDoneTasks(tasks, { phase: "loaded", status: "no-credential", relations: {} }, false);
      expect(s).toMatchObject({ status: "degraded", reason: "no-credential", detail: null });
      expect(tasksOf(s).map((t) => t.root)).toEqual([null, null, null]);
      expect(one(s, 2).title).toBe("x 子任務 1：子");
    });

    it("unreadable：任何一筆已關任務讀不到就 degraded，帶原文", () => {
      const s = toDoneTasks(tasks, okFor(tasks, { 2: 1 }, { 1: rel({ status: "unreadable", reason: "502 壞了" }) }), true);
      expect(s).toMatchObject({ status: "degraded", reason: "unreadable", detail: "502 壞了" });
      expect(one(s, 2).root).toBeNull();
    });

    it("整個請求失敗：degraded", () => {
      expect(toDoneTasks(tasks, { phase: "failed", reason: "網路斷了" }, true)).toMatchObject({ status: "degraded", reason: "unreadable", detail: "網路斷了" });
    });

    it("開著的任務讀不到不影響", () => {
      expect(toDoneTasks(tasks, okFor(tasks, {}, { 3: rel({ status: "unreadable" }) }), true).status).toBe("ok");
    });

    it("讀取中：還沒 settled，或關聯整份還沒回來", () => {
      expect(toDoneTasks(tasks, okFor(tasks), false)).toEqual({ status: "loading" });
      expect(toDoneTasks(tasks, { phase: "loading" }, true)).toEqual({ status: "loading" });
    });

    it("讀完之後某一筆已關任務的關聯還在讀：那一筆先不算", () => {
      const s = toDoneTasks(tasks, okFor([task(1), task(3)]), true);
      expect(s.status).toBe("ok");
      expect(tasksOf(s).map((t) => t.number)).toEqual([1, 3]);
    });
  });
});

describe("intervalOf", () => {
  const earliest = ms("2025-12-31T23:00:00Z");
  const of = (range: Range, now = NOW) => intervalOf(range, null, now, earliest);
  const iv = (from: string, to: number = NOW, live = true) => ({ from: ms(from), to, live });

  it("八個時段的起訖", () => {
    expect(of("1h")).toEqual(iv("2026-03-18T11:34:00Z"));
    expect(of("3h")).toEqual(iv("2026-03-18T09:34:00Z"));
    expect(of("8h")).toEqual(iv("2026-03-18T04:34:00Z"));
    expect(of("today")).toEqual(iv("2026-03-18T00:00:00Z"));
    expect(of("yesterday")).toEqual(iv("2026-03-17T00:00:00Z", ms("2026-03-18T00:00:00Z"), false));
    expect(of("7d")).toEqual(iv("2026-03-12T00:00:00Z"));
    expect(of("30d")).toEqual(iv("2026-02-17T00:00:00Z"));
    expect(of("all")).toEqual(iv("2025-12-31T00:00:00Z"));
  });

  it("跨日：剛過午夜", () => {
    const now = ms("2026-03-01T00:20:00Z");
    expect(of("1h", now).from).toBe(ms("2026-02-28T23:20:00Z"));
    expect(of("today", now).from).toBe(ms("2026-03-01T00:00:00Z"));
    expect(of("yesterday", now)).toEqual(iv("2026-02-28T00:00:00Z", ms("2026-03-01T00:00:00Z"), false));
  });

  it("沒有任何已關任務時，全部從今天 0:00 起", () => {
    expect(intervalOf("all", null, NOW, null).from).toBe(ms("2026-03-18T00:00:00Z"));
  });

  it("縮小的範圍蓋過時段；右端到現在的才沒有上限", () => {
    const past = { from: ms("2026-03-18T01:00:00Z"), to: ms("2026-03-18T02:00:00Z") };
    expect(intervalOf("today", past, NOW, earliest)).toEqual({ ...past, live: false });
    const toNow = { from: ms("2026-03-18T12:00:00Z"), to: NOW };
    expect(intervalOf("today", toNow, NOW, earliest)).toEqual({ ...toNow, live: true });
  });

  describe("分日照本機時間", () => {
    const tz = process.env.TZ;
    afterEach(() => {
      process.env.TZ = tz;
    });
    it("換日光節約時間的那一天，昨天是 23 小時", () => {
      process.env.TZ = "America/New_York";
      const y = intervalOf("yesterday", null, ms("2026-03-09T16:00:00Z"), null);
      expect(y.from).toBe(ms("2026-03-08T05:00:00Z"));
      expect(y.to).toBe(ms("2026-03-09T04:00:00Z"));
    });
  });
});

describe("buildView：清單與數字", () => {
  it("預設今天、主任務：由新到舊，兩個數字不算不做的", () => {
    const v = buildView(sample(), query(), NOW, 32);
    expect(numbers(v)).toEqual([20, 10]);
    expect(v.counts).toEqual({ main: 2, sub: 2 });
  });

  it("子任務：清單含不做的", () => {
    const v = buildView(sample(), query({ mode: "sub" }), NOW, 32);
    expect(numbers(v)).toEqual([13, 11, 31]);
    expect(v.counts.sub).toBe(2);
  });

  it("起訖左閉右開；右端是現在的沒有上限", () => {
    const tasks = [
      task(1, { closed_at: "2026-03-17T00:00:00Z" }),
      task(2, { closed_at: "2026-03-18T00:00:00Z" }),
      task(3, { closed_at: "2026-03-18T12:34:05Z" }),
    ];
    const s = sourceOf(tasks);
    expect(numbers(buildView(s, query({ range: "yesterday" }), NOW, 32))).toEqual([1]);
    expect(numbers(buildView(s, query(), NOW, 32))).toEqual([3, 2]);
  });

  it("同一個時間關的，編號大的在前", () => {
    expect(numbers(buildView(sourceOf([task(1), task(2)]), query(), NOW, 32))).toEqual([2, 1]);
  });

  it("allTime：同條件不限時段，含不做的", () => {
    expect(buildView(sample(), query({ range: "1h" }), NOW, 32).allTime).toBe(3);
    expect(buildView(sample(), query({ range: "1h", mode: "sub" }), NOW, 32).allTime).toBe(4);
    expect(buildView(sample(), query({ kind: "fac-kind-bug" }), NOW, 32).allTime).toBe(1);
  });

  it("每一種條件組合下，清單筆數等於選中的數字加上不做的筆數，長條加起來等於清單", () => {
    const s = sample();
    let seen = 0;
    for (const range of RANGES)
      for (const mode of ["main", "sub"] as const)
        for (const text of ["", "export", "#11"])
          for (const kind of [null, "fac-kind-feature", "fac-kind-copy"])
            for (const severity of [null, "major", "normal"] as const)
              for (const backOnly of [false, true])
                for (const wontOnly of [false, true]) {
                  const v = buildView(s, query({ range, mode, text, kind, severity, backOnly, wontOnly }), NOW, 32);
                  const wont = v.rows.filter((r) => r.wontDo).length;
                  expect(v.rows.length).toBe(v.counts[mode] + wont);
                  expect(v.buckets.reduce((n, b) => n + b.count, 0)).toBe(v.rows.length);
                  expect(v.buckets.reduce((n, b) => n + b.wontDo, 0)).toBe(wont);
                  seen += v.rows.length;
                }
    expect(seen).toBeGreaterThan(0);
  });

  it("degraded：不分兩種，只有一個總筆數，列出全部已關的任務", () => {
    const s = toDoneTasks(SAMPLE, { phase: "failed", reason: "x" }, true);
    const v = buildView(s, query({ mode: "sub" }), NOW, 32);
    expect(numbers(v)).toEqual([20, 10, 13, 11, 31]);
    expect(v.counts).toEqual({ main: 4, sub: 0 });
  });

  it("還在讀：什麼都不算", () => {
    const v = buildView({ status: "loading" }, query(), NOW, 32);
    expect(v).toMatchObject({ counts: { main: 0, sub: 0 }, rows: [], allTime: 0 });
  });

  it("沒有任何已關任務：兩個數字是 0、清單與長條是空的、不丟錯", () => {
    for (const s of [sourceOf([]), sourceOf([task(1, { state: "open" })])])
      for (const range of RANGES) {
        const v = buildView(s, query({ range }), NOW, 32);
        expect(v).toMatchObject({ counts: { main: 0, sub: 0 }, rows: [], allTime: 0 });
        expect(v.buckets.every((b) => b.count === 0 && b.wontDo === 0)).toBe(true);
      }
  });
});

describe("buildView：搜尋與篩選", () => {
  const view = (o: Partial<Query>) => buildView(sample(), query({ range: "all", ...o }), NOW, 32);

  it("命中子任務：主任務清單列它的主任務", () => {
    expect(numbers(view({ text: "資料層" }))).toEqual([10]);
    expect(numbers(view({ text: "資料層", mode: "sub" }))).toEqual([11]);
    expect(view({ text: "資料層" }).counts).toEqual({ main: 1, sub: 1 });
  });

  it("命中主任務：子任務清單列它的子任務", () => {
    expect(numbers(view({ text: "匯出", mode: "sub" }))).toEqual([13, 11, 12]);
  });

  it("主任務還開著也搜得到它的子任務", () => {
    expect(numbers(view({ text: "大工程", mode: "sub" }))).toEqual([31]);
  });

  it("不分大小寫，比對編號，開頭的 # 不算", () => {
    expect(numbers(view({ text: "  REPORT " }))).toEqual([10]);
    expect(numbers(view({ text: "#20" }))).toEqual([20]);
  });

  it("類型比對自己的，子任務沒有類型的用主任務的", () => {
    expect(numbers(view({ kind: "fac-kind-feature", mode: "sub" }))).toEqual([13, 11]);
    expect(numbers(view({ kind: "fac-kind-copy", mode: "sub" }))).toEqual([12]);
    expect(numbers(view({ kind: "fac-kind-copy" }))).toEqual([]);
  });

  it("等級比對自己的", () => {
    expect(numbers(view({ severity: "major" }))).toEqual([10]);
    expect(numbers(view({ severity: "major", mode: "sub" }))).toEqual([]);
  });

  it("退回過：主任務含子任務的次數", () => {
    const v = view({ backOnly: true });
    expect(numbers(v)).toEqual([10]);
    expect(v.rows[0]?.back).toBe(2);
    expect(numbers(view({ backOnly: true, mode: "sub" }))).toEqual([11]);
  });

  it("不做：只留不做的，兩個數字是 0", () => {
    const v = view({ wontOnly: true });
    expect(numbers(v)).toEqual([21]);
    expect(v.counts).toEqual({ main: 0, sub: 0 });
  });
});

describe("buildView：長條", () => {
  // 每隔一段關一筆，往回鋪超過 224 天。
  const spread = sourceOf(
    Array.from({ length: 200 }, (_, i) => task(i + 1, { closed_at: new Date(NOW - i * 31 * H - i * 60_000).toISOString(), ...(i % 5 === 0 ? { wont_do: true as const } : {}) })),
  );
  const DAY = 24 * H;

  it.each([32, 16])("每個時段的根數不超過 %i，頭尾相接，總和等於清單筆數", (max) => {
    for (const range of RANGES) {
      const v = buildView(spread, query({ range }), NOW, max);
      expect(v.buckets.length).toBeGreaterThan(0);
      expect(v.buckets.length).toBeLessThanOrEqual(max);
      expect(v.buckets[0]?.from).toBe(v.interval.from);
      expect(v.buckets.at(-1)?.to).toBe(v.interval.to);
      v.buckets.slice(1).forEach((b, i) => expect(b.from).toBe(v.buckets[i]!.to));
      expect(v.buckets.reduce((n, b) => n + b.count, 0)).toBe(v.rows.length);
    }
  });

  it.each([
    ["1h", 32, 13, 5 * 60_000],
    ["today", 32, 26, 30 * 60_000],
    ["today", 16, 13, H],
    ["yesterday", 32, 24, H],
    ["7d", 32, 27, 6 * H],
    ["7d", 16, 14, 12 * H],
    ["30d", 32, 30, DAY],
  ] as const)("%s 最多 %i 根：%i 根", (range, max, length, step) => {
    const v = buildView(spread, query({ range }), NOW, max);
    expect(v.buckets).toHaveLength(length);
    expect(v.buckets[1]!.to - v.buckets[1]!.from).toBe(step);
    // 對齊本機 0:00
    expect(v.buckets[1]!.from % step).toBe(0);
  });

  it("7 天一根從星期一起算", () => {
    const v = buildView(spread, query({ range: "30d" }), NOW, 16);
    expect(v.buckets[1]!.to - v.buckets[1]!.from).toBe(7 * DAY);
    expect(new Date(v.buckets[1]!.from).getDay()).toBe(1);
  });

  it("超過 224 天：改用 14 天", () => {
    const v = buildView(spread, query({ range: "all" }), NOW, 32);
    expect(v.interval.to - v.interval.from).toBeGreaterThan(224 * DAY);
    expect(v.buckets[1]!.to - v.buckets[1]!.from).toBe(14 * DAY);
    expect(new Date(v.buckets[1]!.from).getDay()).toBe(1);
    expect(v.buckets.length).toBeLessThanOrEqual(32);
  });

  it("GitHub 的時鐘快幾秒，算在最後一根", () => {
    const v = buildView(sourceOf([task(1, { closed_at: "2026-03-18T12:34:05Z" })]), query(), NOW, 32);
    expect(v.buckets.at(-1)?.count).toBe(1);
  });
});

describe("spanText", () => {
  const span = (a: string, b: string) => spanText(ms(a), ms(b));

  it("整天只寫日期", () => {
    expect(span("2026-03-18T00:00:00Z", "2026-03-19T00:00:00Z")).toBe("3/18");
    expect(span("2026-03-12T00:00:00Z", "2026-03-18T00:00:00Z")).toBe("3/12 – 3/17");
  });

  it("同一天寫一次日期", () => {
    expect(span("2026-03-18T09:05:00Z", "2026-03-18T10:00:00Z")).toBe("3/18 9:05 – 10:00");
    expect(span("2026-03-17T22:00:00Z", "2026-03-18T00:00:00Z")).toBe("3/17 22:00 – 0:00");
  });

  it("跨日寫兩個日期", () => {
    expect(span("2026-03-17T23:20:00Z", "2026-03-18T00:20:00Z")).toBe("3/17 23:20 – 3/18 0:20");
  });
});
