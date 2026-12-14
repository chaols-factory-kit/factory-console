import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Box, Relations, StandingRuns, Station, Task, TaskState } from "../../shared/model.ts";
import { HIGH_FACTOR } from "../../shared/trace-rules.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { classifyQueued, countsOf } from "../map/classify.ts";
import { tasksInBox } from "../map/PipelineMap.tsx";
import { computeCards, shortSpan } from "./cells.ts";

const NOW = "2026-01-10T12:00:00Z";
const ago = (minutes: number): string => new Date(Date.parse(NOW) - minutes * 60_000).toISOString();

interface Extra {
  labels?: string[];
  pulls?: number;
  unknown?: string[];
  level?: "normal" | "notice" | "important" | "major" | null;
  closed?: boolean;
}

function task(number: number, box: Box, state: TaskState, since: string | null, extra: Extra = {}): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: extra.closed ? "closed" : "open",
    status_labels: extra.labels ?? [],
    kind_labels: [],
    line: { waiting: [], unknown_labels: extra.unknown ?? [] },
    label_events: [],
    place: extra.closed ? null : { box, state, since },
    pulls: Array.from({ length: extra.pulls ?? 0 }, (_, i) => ({ number: 900 + i })),
    severity: { level: extra.level ?? null, labels: [], conflict: false },
  } as unknown as Task;
}

const MIN = 60_000;
const at = (ms: number): string => new Date(Date.parse(NOW) - ms).toISOString();
function runsOf(
  list: { task: number; station?: Station; ms: number }[],
  typical: StandingRuns["typical"] = {},
): StandingRuns {
  return { ok: true, runs: list.map((r) => ({ task: r.task, station: r.station ?? "實作", started_at: at(r.ms) })), typical };
}
const NONE: StandingRuns = { ok: true, runs: [], typical: {} };

describe("shortSpan", () => {
  it("邊界：只寫一個單位，無條件捨去，負數當 0", () => {
    expect(shortSpan(59_000)).toBe("0分");
    expect(shortSpan(60_000)).toBe("1分");
    expect(shortSpan(59 * MIN + 59_000)).toBe("59分");
    expect(shortSpan(60 * MIN)).toBe("1時");
    expect(shortSpan(23 * 60 * MIN + 59 * MIN)).toBe("23時");
    expect(shortSpan(24 * 60 * MIN)).toBe("1天");
    expect(shortSpan(-5 * MIN)).toBe("0分");
  });
});

describe("computeCards", () => {
  const card = (tasks: Task[], key: string, runs: StandingRuns | null = NONE, relations?: RelationsInput) => {
    const c = computeCards(tasks, NOW, runs, relations).find((x) => x.key === key);
    if (!c) throw new Error(`沒有 ${key}`);
    return c;
  };
  const nums = (c: { items: { number: number }[] }): number[] => c.items.map((i) => i.number);

  it("五張卡順序固定、標籤照寫、0 筆 items 為空、failed 只有進行中可能是 true", () => {
    const cards = computeCards([], NOW, null);
    expect(cards.map((c) => c.key)).toEqual(["waiting", "major", "running", "queued", "anomaly"]);
    expect(cards.map((c) => c.label)).toEqual(["待決定", "重大與重要", "進行中", "待派工與等待中", "異常"]);
    for (const c of cards) {
      expect(c.count).toBe(0);
      expect(c.items).toEqual([]);
    }
    expect(cards.map((c) => c.failed)).toEqual([false, false, true, false, false]);
  });

  it("各張卡的 count：異常框的任務也算待決定，進行中與待派工不含；一筆多原因只算一次", () => {
    const tasks = [
      task(1, "異常", "waiting", null, { labels: ["a", "b"], pulls: 2 }),
      task(2, "入口", "waiting", ago(30)),
      task(3, "實作", "running", ago(5)),
      task(4, "實作", "queued", ago(10)),
      task(5, "異常", "waiting", null, { labels: ["a", "b"], closed: true }),
    ];
    const cards = computeCards(tasks, NOW, NONE);
    const count = (k: string): number => cards.find((c) => c.key === k)!.count;
    expect(count("waiting")).toBe(2);
    expect(count("running")).toBe(1);
    expect(count("queued")).toBe(1);
    expect(count("anomaly")).toBe(tasksInBox(tasks, "異常").length);
    expect(count("anomaly")).toBe(1);
  });

  it("待決定與待派工：等得久的在前、沒有時間的在後、相同編號小的在前；膠囊是 shortSpan", () => {
    const w = card(
      [
        task(1, "入口", "waiting", null),
        task(9, "入口", "waiting", ago(60)),
        task(4, "入口", "waiting", ago(60)),
        task(7, "入口", "waiting", ago(120)),
        task(2, "入口", "waiting", "亂寫"),
      ],
      "waiting",
    );
    expect(nums(w)).toEqual([7, 4, 9, 1, 2]);
    expect(w.items.map((i) => i.pill)).toEqual(["2時", "1時", "1時", "", ""]);
    const q = card([task(3, "實作", "queued", ago(5)), task(2, "實作", "queued", ago(45)), task(1, "實作", "queued", null)], "queued");
    expect(nums(q)).toEqual([2, 3, 1]);
  });

  it("href：待決定是決定頁，其他是任務頁", () => {
    const tasks = [
      task(1, "入口", "waiting", ago(5), { level: "major" }),
      task(2, "實作", "running", ago(60)),
      task(3, "實作", "queued", ago(5)),
      task(4, "異常", "waiting", null, { labels: ["a", "b"] }),
    ];
    const runs = runsOf([{ task: 2, ms: 5 * MIN }]);
    const cards = computeCards(tasks, NOW, runs);
    const hrefs = (k: string): string[] => cards.find((c) => c.key === k)!.items.map((i) => i.href);
    expect(hrefs("waiting")).toEqual(["#/decide/1", "#/decide/4"]);
    expect(hrefs("major")).toEqual(["#/task/1"]);
    expect(hrefs("running")).toEqual(["#/task/2"]);
    expect(hrefs("queued")).toEqual(["#/task/3"]);
    expect(hrefs("anomaly")).toEqual(["#/task/4"]);
  });

  it("重大：待決定在前，膠囊是框名或「決定」，place 為 null 寫「—」，已關掉的與沒標等級的不收", () => {
    const tasks = [
      task(1, "實作", "running", ago(5), { level: "major" }),
      task(2, "入口", "waiting", ago(5), { level: "major" }),
      task(3, "入口", "waiting", null, { level: "major", closed: true }),
      { ...task(4, "入口", "waiting", null, { level: "major" }), place: null } as Task,
      task(5, "入口", "waiting", ago(5), { level: "important" }),
      task(6, "入口", "waiting", ago(5), { level: null }),
    ];
    const c = card(tasks, "major");
    expect(c.count).toBe(4);
    expect(nums(c)).toEqual([2, 1, 4, 5]);
    expect(c.items.map((i) => i.pill)).toEqual(["決定", "實作", "—", "決定"]);
  });

  it("重大：mark 在某一站是 box、待決定是 decide、沒位置是 null；其他四張卡的項目沒有 mark", () => {
    const tasks = [
      task(1, "實作", "running", ago(5), { level: "major" }),
      task(2, "入口", "waiting", ago(5), { level: "major" }),
      { ...task(4, "入口", "waiting", null, { level: "major" }), place: null } as Task,
      task(7, "實作", "running", ago(900)),
      task(8, "實作", "queued", ago(5)),
      task(9, "異常", "waiting", null, { labels: ["a", "b"] }),
    ];
    const c = card(tasks, "major", runsOf([{ task: 7, ms: 5 * MIN }]));
    expect(c.items.map((i) => i.mark)).toEqual([{ kind: "decide" }, { kind: "box", box: "實作" }, null]);
    expect(c.items.map((i) => i.pill)).toEqual(["決定", "實作", "—"]);
    for (const key of ["waiting", "running", "queued", "anomaly"]) {
      const items = card(tasks, key, runsOf([{ task: 7, ms: 5 * MIN }])).items;
      expect(items.length, key).toBeGreaterThan(0);
      for (const i of items) expect("mark" in i, key).toBe(false);
    }
  });

  describe("進行中", () => {
    const typical = 10 * MIN;
    const one = (ms: number, tp: StandingRuns["typical"]) =>
      card([task(5, "實作", "running", ago(900))], "running", runsOf([{ task: 5, ms }], tp));
    it("只收有開始時間的，站內時間長的在前；count 照算；failed 為 false", () => {
      const tasks = [
        task(1, "實作", "running", ago(900)),
        task(2, "實作", "running", ago(900)),
        task(3, "實作", "running", ago(900)),
      ];
      const c = card(tasks, "running", runsOf([{ task: 2, ms: 10 * MIN }, { task: 3, ms: 30 * MIN }]));
      expect(c.count).toBe(3);
      expect(nums(c)).toEqual([3, 2]);
      expect(c.items.map((i) => i.pill)).toEqual(["30分", "10分"]);
      expect(c.failed).toBe(false);
    });
    it("站內時間相同編號小的在前", () => {
      const tasks = [task(8, "實作", "running", ago(900)), task(7, "實作", "running", ago(900))];
      const c = card(tasks, "running", runsOf([{ task: 8, ms: 20 * MIN }, { task: 7, ms: 20 * MIN }]));
      expect(nums(c)).toEqual([7, 8]);
    });
    it("剛好等於 typical × HIGH_FACTOR 是警示，少一毫秒不是", () => {
      expect(one(typical * HIGH_FACTOR, { 實作: typical }).items[0]).toMatchObject({ pill: "⚠ 20分", alert: true });
      expect(one(typical * HIGH_FACTOR - 1, { 實作: typical }).items[0]).toMatchObject({ pill: "19分", alert: false });
    });
    it("該站沒有 typical 不警示", () => {
      expect(one(800 * MIN, { 審查: typical }).items[0]?.alert).toBe(false);
    });
    it("開始時間早於 place.since 的不收；剛好等於 since 的收", () => {
      const since = ago(60);
      const c = card([task(1, "實作", "running", since)], "running", runsOf([{ task: 1, ms: 61 * MIN }]));
      expect(c.items).toEqual([]);
      expect(c.count).toBe(1);
      expect(card([task(2, "實作", "running", since)], "running", runsOf([{ task: 2, ms: 60 * MIN }])).items).toHaveLength(1);
    });
    it("place.since 是 null 或只有別站的 log：不收", () => {
      expect(card([task(1, "實作", "running", null)], "running", runsOf([{ task: 1, ms: 5 * MIN }])).items).toEqual([]);
      const other = card([task(1, "實作", "running", ago(900))], "running", runsOf([{ task: 1, station: "審查", ms: 5 * MIN }]));
      expect(other.items).toEqual([]);
    });
    it("runs 為 null 或 ok:false：items 空、count 照算、failed 為 true", () => {
      for (const r of [null, { ok: false, runs: [], typical: {} } as StandingRuns]) {
        const c = card([task(1, "實作", "running", ago(900))], "running", r);
        expect(c).toMatchObject({ count: 1, items: [], failed: true });
      }
    });
    it("有 count 但沒有任何開始時間：failed 為 false", () => {
      const c = card([task(1, "實作", "running", ago(5))], "running");
      expect(c).toMatchObject({ count: 1, items: [], failed: false });
    });
  });

  describe("待派工不含等待中（blocked-by-who 4.1）", () => {
    function queued(number: number, minutesAgo: number | null, station = true): Task {
      const t = task(number, "實作", "queued", minutesAgo === null ? null : ago(minutesAgo));
      (t.place as { blocker_station: boolean }).blocker_station = station;
      return t;
    }
    const rel = (blocked_by: number[]): Relations => ({
      status: "ok",
      parent: null,
      children: [],
      blocked_by,
      blocked_by_unlisted: [],
      blocks: [],
      mentioned_by: [],
    });
    const loaded = (relations: Record<number, Relations>): RelationsInput => ({ phase: "loaded", status: "ok", relations });

    it("5 筆排隊、2 筆在等：count 是 5、queuedFree 是 3、blocked 是 2，清單只有那 3 筆待派工", () => {
      const tasks = [queued(1, 10), queued(2, 20), queued(3, 30), queued(4, 90), queued(5, 80), task(8, "實作", "running", ago(1))];
      const c = card(tasks, "queued", NONE, loaded({ 1: rel([]), 2: rel([]), 3: rel([]), 4: rel([8]), 5: rel([8]) }));
      expect(c).toMatchObject({ count: 5, queuedFree: 3, blocked: 2 });
      expect(nums(c)).toEqual([3, 2, 1]);
    });
    it("沒有待派工、有在等：count 是 1、queuedFree 是 0、清單是空的", () => {
      const c = card([queued(4, 600)], "queued", NONE, loaded({ 4: rel([8]) }));
      expect(c).toMatchObject({ count: 1, queuedFree: 0, blocked: 1, items: [] });
    });
    it("關係還沒讀：要等的站不算待派工；站不因擋住者而停的照算", () => {
      const tasks = [queued(1, 10), queued(2, 20, false)];
      expect(card(tasks, "queued", NONE, { phase: "loading" }).count).toBe(1);
    });
    it("讀不到與沒有憑證：關聯未知的不算待派工", () => {
      const tasks = [queued(1, 10), queued(2, 20)];
      expect(card(tasks, "queued", NONE, { phase: "failed", reason: "x" }).count).toBe(0);
      expect(card(tasks, "queued", NONE, { phase: "loaded", status: "no-credential", relations: {} }).count).toBe(0);
    });
    it("沒給關係時與還沒讀相同", () => {
      expect(card([queued(1, 10)], "queued").count).toBe(0);
    });
    it("跟產線圖是同一份分類：queuedFree 等於 classifyQueued 的 free 筆數", () => {
      const tasks = [queued(1, 10), queued(2, 20), queued(4, 600), queued(5, 5, false)];
      const rels = loaded({ 1: rel([]), 2: rel([]), 4: rel([2]), 5: rel([2]) });
      const free = [...classifyQueued(tasks, rels).values()].filter((v) => v.kind === "free").length;
      expect(card(tasks, "queued", NONE, rels).queuedFree).toBe(free);
    });
    it("關係還沒讀：count 等於 free，不含等待中", () => {
      const tasks = [queued(1, 10), queued(2, 20, false)];
      expect(card(tasks, "queued", NONE, { phase: "loading" })).toMatchObject({ count: 1, queuedFree: 1, blockedPending: true });
    });
    it("沒有任何排隊任務：count 與 queuedFree 都是 0", () => {
      expect(card([], "queued", NONE, loaded({}))).toMatchObject({ count: 0, queuedFree: 0 });
    });
    it("其他四張卡的 queuedFree 是 0", () => {
      const cards = computeCards([queued(1, 10)], NOW, NONE, loaded({ 1: rel([]) }));
      for (const k of cards.filter((x) => x.key !== "queued")) expect(k.queuedFree).toBe(0);
    });

    describe("在等筆數（queued-card-blocked 6.1）", () => {
      it("blocked 等於產線圖的 waiting；count 是 free 加在等，不含關聯未知", () => {
        const tasks = [queued(1, 10), queued(4, 90), queued(5, 80), task(8, "實作", "running", ago(1))];
        const rels = loaded({ 1: rel([]), 4: rel([8]), 5: rel([8]) });
        const c = card(tasks, "queued", NONE, rels);
        expect(c.blocked).toBe(2);
        expect(c.blocked).toBe(countsOf(classifyQueued(tasks, rels)).waiting);
        expect(c.count).toBe(3);
        expect(c.blockedPending).toBe(false);
      });
      it("關聯未知不進 blocked", () => {
        const tasks = [queued(1, 10), queued(2, 20)];
        const c = card(tasks, "queued", NONE, { phase: "failed", reason: "x" });
        expect(c).toMatchObject({ blocked: 0, count: 0, blockedPending: false });
      });
      it("relations 還沒讀：blockedPending 是 true", () => {
        const c = card([queued(1, 10)], "queued", NONE, { phase: "loading" });
        expect(c.blockedPending).toBe(true);
      });
      it("沒有排隊的任務：blocked 0、blockedPending false", () => {
        const c = card([task(8, "實作", "running", ago(1))], "queued", NONE, loaded({}));
        expect(c).toMatchObject({ blocked: 0, blockedPending: false });
      });
      it("其他四張卡固定給 0 與 false", () => {
        const tasks = [queued(4, 90), task(8, "實作", "running", ago(1))];
        const cards = computeCards(tasks, NOW, NONE, loaded({ 4: rel([8]) }));
        for (const k of cards.filter((x) => x.key !== "queued")) expect(k).toMatchObject({ blocked: 0, blockedPending: false });
      });
    });
  });

  it("異常：重大在前，其次編號小；膠囊依序是多狀態、多PR、例外；已關掉的不收", () => {
    const tasks = [
      task(10, "異常", "waiting", null, { labels: ["a", "b"] }),
      task(11, "異常", "waiting", null, { pulls: 2, level: "major" }),
      task(12, "異常", "waiting", null, { labels: ["a", "b"], pulls: 2 }),
      task(13, "異常", "waiting", null, { unknown: ["fac-x"] }),
      task(14, "異常", "waiting", null),
      task(15, "異常", "waiting", null, { labels: ["a", "b"], closed: true }),
      task(16, "實作", "running", ago(5), { labels: ["a", "b"] }),
    ];
    const c = card(tasks, "anomaly");
    expect(c.count).toBe(5);
    expect(nums(c)).toEqual([11, 10, 12, 13, 14]);
    expect(c.items.map((i) => i.pill)).toEqual(["多PR", "多狀態", "多狀態、多PR", "例外", "例外"]);
  });

  describe("補充行的數字（status-card-lines 6.1）", () => {
    it("重大與重要：重大加重要等於 count，其他等級不收", () => {
      const tasks = [
        task(1, "實作", "queued", ago(5), { level: "major" }),
        task(2, "實作", "queued", ago(5), { level: "important" }),
        task(3, "實作", "queued", ago(5), { level: "important" }),
        task(4, "實作", "queued", ago(5), { level: "normal" }),
        task(5, "實作", "queued", ago(5), { level: "important", closed: true }),
      ];
      const c = card(tasks, "major");
      expect(c.severity).toEqual({ major: 1, important: 2 });
      expect(c.severity!.major + c.severity!.important).toBe(c.count);
    });
    it("重大與重要沒有任務：兩個都是 0", () => {
      expect(card([], "major").severity).toEqual({ major: 0, important: 0 });
    });

    describe("進行中 slow", () => {
      const typical = 10 * MIN;
      const two = (a: number, b: number) => [task(1, "實作", "running", ago(900)), task(2, "實作", "running", ago(900))].map((t, i) => ({ t, ms: i === 0 ? a : b }));
      it("與下段警示同一個來源：警示的筆數", () => {
        const rows = two(20 * MIN, 5 * MIN);
        const c = card(rows.map((r) => r.t), "running", runsOf([{ task: 1, ms: 20 * MIN }, { task: 2, ms: 5 * MIN }], { 實作: typical }));
        expect(c.slow).toBe(1);
        expect(c.slow).toBe(c.items.filter((i) => i.alert).length);
      });
      it("沒有任務：0", () => {
        expect(card([], "running", NONE).slow).toBe(0);
      });
      it("讀取失敗：null，不是 0", () => {
        const t = [task(1, "實作", "running", ago(900))];
        expect(card(t, "running", null).slow).toBeNull();
        expect(card(t, "running", { ok: false, runs: [], typical: {} }).slow).toBeNull();
      });
    });

    it("待派工 blockedUnknown 等於 countsOf 的 unknown", () => {
      const q = (n: number): Task => {
        const t = task(n, "實作", "queued", ago(10));
        (t.place as { blocker_station: boolean }).blocker_station = true;
        return t;
      };
      const tasks = [q(1), q(2)];
      const rels: RelationsInput = { phase: "failed", reason: "x" };
      const c = card(tasks, "queued", NONE, rels);
      expect(c.blockedUnknown).toBe(countsOf(classifyQueued(tasks, rels)).unknown);
      expect(c.blockedUnknown).toBe(2);
      expect(card([], "queued", NONE, { phase: "loaded", status: "ok", relations: {} }).blockedUnknown).toBe(0);
    });

    it("異常：一筆有兩個原因時兩個都計，總和大於 count", () => {
      const tasks = [
        task(10, "異常", "waiting", null, { labels: ["a", "b"] }),
        task(12, "異常", "waiting", null, { labels: ["a", "b"], pulls: 2 }),
        task(13, "異常", "waiting", null, { unknown: ["fac-x"] }),
        task(14, "異常", "waiting", null),
      ];
      const c = card(tasks, "anomaly");
      expect(c.anomalyReasons).toEqual({ multi: 2, pr: 1, off: 2 });
      const r = c.anomalyReasons!;
      expect(r.multi + r.pr + r.off).toBeGreaterThan(c.count);
    });
    it("異常：判法與下段的字同一份", () => {
      const tasks = [task(12, "異常", "waiting", null, { labels: ["a", "b"], pulls: 2, unknown: ["x"] })];
      const c = card(tasks, "anomaly");
      expect(c.items[0]?.pill).toBe("多狀態、多PR、例外");
      expect(c.anomalyReasons).toEqual({ multi: 1, pr: 1, off: 1 });
    });
  });

  it("標題空字串是 null，有字就照給", () => {
    const empty = { ...task(1, "入口", "waiting", ago(5)), title: "" } as Task;
    expect(card([empty], "waiting").items[0]?.title).toBeNull();
    expect(card([task(2, "入口", "waiting", ago(5))], "waiting").items[0]?.title).toBe("任務 2");
  });

  it("原始碼的字串只在 cells.ts 出現「多狀態」「多PR」「例外」，也找不到「副標」與舊的 computeCells", () => {
    const src = readFileSync(join(import.meta.dirname, "cells.ts"), "utf8");
    for (const w of ["多狀態", "多PR", "例外"]) expect(src, w).toContain(w);
    for (const w of ["副標", "computeCells", "SubPart", "StatusCell"]) expect(src, w).not.toContain(w);
    for (const f of ["StatusRow.tsx", "StatusCard.tsx"]) {
      const other = readFileSync(join(import.meta.dirname, f), "utf8");
      for (const w of ["多狀態", "多PR", "例外", "副標"]) expect(other, `${f} ${w}`).not.toContain(w);
    }
  });
});
