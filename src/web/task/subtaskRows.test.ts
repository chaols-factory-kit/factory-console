import { describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { sinceText, subtaskRows } from "./subtaskRows.ts";

const NOW = "2026-12-17T10:00:00Z";

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations> = {}): RelationsInput => ({ phase: "loaded", status: "ok", relations });

const open = (number: number, title: string, place: Partial<NonNullable<Task["place"]>> = {}): Task =>
  ({
    number,
    title,
    state: "open",
    place: { box: "實作", state: "running", since: "2026-12-17T09:30:00Z", ...place },
    line: { current: null },
  }) as unknown as Task;
const closed = (number: number, title: string, closed_at = "2026-12-16T00:00:00Z"): Task =>
  ({ number, title, state: "closed", place: null, closed_at, line: { current: null } }) as unknown as Task;

const rowsOf = (r: ReturnType<typeof subtaskRows>) => {
  if (r.kind !== "rows") throw new Error(`不是 rows：${r.kind}`);
  return r;
};

describe("subtaskRows：讀取狀態", () => {
  it("關係在讀：loading", () => {
    expect(subtaskRows([1], [open(1, "a")], { phase: "loading" }, NOW)).toEqual({ kind: "loading" });
  });
  it("讀取失敗：failed 帶原因", () => {
    expect(subtaskRows([1], [open(1, "a")], { phase: "failed", reason: "壞了" }, NOW)).toEqual({ kind: "failed", reason: "壞了" });
  });
  it("no-credential：failed 帶原因", () => {
    const r = subtaskRows([1], [open(1, "a")], { phase: "loaded", status: "no-credential", relations: {} }, NOW);
    expect(r.kind).toBe("failed");
    expect(r.kind === "failed" && r.reason.length > 0).toBe(true);
  });
  it("children 零筆：empty", () => {
    expect(subtaskRows([], [], loaded(), NOW)).toEqual({ kind: "empty" });
  });
});

describe("subtaskRows：排序", () => {
  it("塊號由小到大，沒有塊號排後面，missing 最後", () => {
    const tasks = [
      open(5, "foo 第 3 塊：丙"),
      open(6, "foo 第 1 塊：甲"),
      open(7, "沒有塊號 B"),
      open(4, "沒有塊號 A"),
      open(8, "foo 第 2 塊：乙"),
    ];
    const r = rowsOf(subtaskRows([99, 5, 6, 7, 4, 8, 50], tasks, loaded(), NOW));
    expect(r.rows.map((x) => x.number)).toEqual([6, 8, 5, 4, 7, 50, 99]);
    expect(r.rows.slice(-2).every((x) => x.missing)).toBe(true);
  });
  it("新舊寫法一起照 K 由小到大，沒有 K 的排後面各依編號", () => {
    const tasks = [
      open(5, "foo 子任務 3：丙"),
      open(6, "foo 第 1 塊：甲"),
      open(7, "沒有 K B"),
      open(4, "沒有 K A"),
      open(8, "foo 子任務 2：乙"),
    ];
    const r = rowsOf(subtaskRows([5, 6, 7, 4, 8], tasks, loaded(), NOW));
    expect(r.rows.map((x) => x.number)).toEqual([6, 8, 5, 4, 7]);
  });
  it("missing 只帶編號", () => {
    const r = rowsOf(subtaskRows([9], [], loaded(), NOW));
    expect(r.rows).toEqual([{ missing: true, number: 9 }]);
  });
});

describe("subtaskRows：名稱前的「A、」", () => {
  it("顯示的名稱去掉前面的「A、」「B、」；GitHub 標題不動", () => {
    const t = open(1, "foo 第 1 塊：A、畫面");
    const r = rowsOf(subtaskRows([1, 2], [t, open(2, "B、收尾")], loaded({ 1: rel(), 2: rel() }), NOW));
    expect(r.rows.map((x) => (x.missing ? null : x.name))).toEqual(["畫面", "收尾"]);
    expect(t.title).toBe("foo 第 1 塊：A、畫面");
  });
  it("去掉之後是空的就留原名", () => {
    const r = rowsOf(subtaskRows([1], [open(1, "A、")], loaded({ 1: rel() }), NOW));
    expect(r.rows.map((x) => (x.missing ? null : x.name))).toEqual(["A、"]);
  });
});

describe("subtaskRows：每一列", () => {
  it("在跑：at 帶站名、status、since；name 與 block 拆自標題", () => {
    const r = rowsOf(subtaskRows([1], [open(1, "foo 第 2 塊：畫面")], loaded({ 1: rel() }), NOW));
    expect(r.rows[0]).toEqual({
      missing: false,
      number: 1,
      name: "畫面",
      block: 2,
      where: { kind: "at", station: "實作" },
      status: "running",
      since: "2026-12-17T09:30:00Z",
    });
  });
  it("沒有 place 就用 line.current，再沒有寫「不明」", () => {
    const a = { ...open(1, "x"), place: null, line: { current: "審查" } } as unknown as Task;
    const b = { ...open(2, "y"), place: null, line: { current: null } } as unknown as Task;
    const r = rowsOf(subtaskRows([1, 2], [a, b], loaded(), NOW));
    expect(r.rows.map((x) => !x.missing && x.where)).toEqual([
      { kind: "at", station: "審查" },
      { kind: "at", station: "不明" },
    ]);
  });
  it("已關：shipped，since 是 closed_at，沒有 status", () => {
    const r = rowsOf(subtaskRows([1], [closed(1, "foo 第 1 塊：甲", "2026-12-15T01:02:03Z")], loaded({ 1: rel() }), NOW));
    const row = r.rows[0]!;
    expect(row.missing).toBe(false);
    if (row.missing) return;
    expect(row.where).toEqual({ kind: "shipped" });
    expect(row.since).toBe("2026-12-15T01:02:03Z");
    expect(row.status).toBeNull();
  });
  it("已關但沒有 closed_at：since 是 null", () => {
    const t = { ...closed(1, "a"), closed_at: undefined } as unknown as Task;
    const row = rowsOf(subtaskRows([1], [t], loaded(), NOW)).rows[0]!;
    expect(!row.missing && row.since).toBeNull();
  });
  it("place.since 是 null：since 是 null", () => {
    const row = rowsOf(subtaskRows([1], [open(1, "a", { since: null })], loaded(), NOW)).rows[0]!;
    expect(!row.missing && row.since).toBeNull();
  });
});

describe("subtaskRows：等前一塊", () => {
  const tasks = (blocker: Task): Task[] => [open(2, "foo 第 2 塊：乙", { state: "queued" }), blocker];
  it("擋住的那一筆開著：waiting-prev，不帶 since 與 status", () => {
    const row = rowsOf(subtaskRows([2], tasks(open(1, "foo 第 1 塊：甲")), loaded({ 2: rel({ blocked_by: [1] }) }), NOW)).rows[0]!;
    expect(!row.missing && row.where).toEqual({ kind: "waiting-prev" });
    expect(!row.missing && row.since).toBeNull();
    expect(!row.missing && row.status).toBeNull();
  });
  it("擋住的那一筆已關：不是 waiting-prev", () => {
    const row = rowsOf(subtaskRows([2], tasks(closed(1, "foo 第 1 塊：甲")), loaded({ 2: rel({ blocked_by: [1] }) }), NOW)).rows[0]!;
    expect(!row.missing && row.where).toEqual({ kind: "at", station: "實作" });
  });
  it("擋住的那一筆在 tasks 裡找不到：不是 waiting-prev", () => {
    const row = rowsOf(subtaskRows([2], [open(2, "a")], loaded({ 2: rel({ blocked_by: [1] }) }), NOW)).rows[0]!;
    expect(!row.missing && row.where.kind).toBe("at");
  });
  it("這個子任務的關係沒讀到：不寫 waiting-prev", () => {
    const row = rowsOf(subtaskRows([2], tasks(open(1, "x")), loaded({}), NOW)).rows[0]!;
    expect(!row.missing && row.where.kind).toBe("at");
  });
  it("這個子任務的關係 unreadable：不寫 waiting-prev", () => {
    const row = rowsOf(subtaskRows([2], tasks(open(1, "x")), loaded({ 2: rel({ status: "unreadable" }) }), NOW)).rows[0]!;
    expect(!row.missing && row.where.kind).toBe("at");
  });
  it("已關的子任務永遠是 shipped", () => {
    const row = rowsOf(subtaskRows([2], [closed(2, "a"), open(1, "b")], loaded({ 2: rel({ blocked_by: [1] }) }), NOW)).rows[0]!;
    expect(!row.missing && row.where.kind).toBe("shipped");
  });
});

describe("subtaskRows：shipped 與 total", () => {
  it("已關幾個、總共幾個；missing 不算已上線", () => {
    const r = rowsOf(subtaskRows([1, 2, 3, 4], [closed(1, "a"), closed(2, "b"), open(3, "c")], loaded(), NOW));
    expect(r.shipped).toBe(2);
    expect(r.total).toBe(4);
  });
});

describe("sinceText", () => {
  it("null 寫「時間不明」", () => expect(sinceText(null, NOW)).toBe("時間不明"));
  it("N 分鐘前，用 now 不用瀏覽器時鐘", () => expect(sinceText("2026-12-17T09:30:00Z", NOW)).toBe("30 分鐘前"));
  it("不到一分鐘寫 0 分鐘前，未來的時間不寫負數", () => {
    expect(sinceText("2026-12-17T09:59:59Z", NOW)).toBe("0 分鐘前");
    expect(sinceText("2026-12-17T10:05:00Z", NOW)).toBe("0 分鐘前");
  });
  it("解析不了：時間不明", () => expect(sinceText("亂寫", NOW)).toBe("時間不明"));
});
