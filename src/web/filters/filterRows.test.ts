// 篩、數數量與站名歸類。規則照 specs/outer-loop-filters/design.md 第 6 節 B2 的兩張表。
import { describe, expect, it } from "vitest";
import { FILTER_OVER, filterRows, matches, type ChipRow, type FilterGroup, type FilterState } from "./filterRows.ts";
import { STATION_OPTIONS, stationsOf } from "./stations.ts";

interface Row {
  id: number;
  station: string | null;
  kind: string | null;
  title: string;
}

const row = (id: number, station: string | null, kind: string | null, title = `問題${id}`): Row => ({ id, station, kind, title });

const rows: Row[] = [
  row(1, "驗證", "失敗", "Seed 讀不到"),
  row(2, "驗證", "太久"),
  row(3, "實作", "失敗", "seed 太舊"),
  row(4, "實作", "失敗"),
  row(5, null, null),
];

const groups: FilterGroup<Row>[] = [
  { name: "哪一站", options: ["規格", "實作", "驗證"], valuesOf: (r) => (r.station === null ? [] : [r.station]) },
  { name: "種類", options: ["失敗", "太久", "太花 token"], valuesOf: (r) => (r.kind === null ? [] : [r.kind]) },
];

const textOf = (r: Row): string => r.title;
const state = (picked: Record<string, string> = {}, text = ""): FilterState => ({ picked, text });
const run = (s: FilterState = state(), list: readonly Row[] = rows) => filterRows(list, groups, s, textOf);
const ids = (s: FilterState, list: readonly Row[] = rows): number[] => run(s, list).rows.map((r) => r.id);
const rowNamed = (chips: ChipRow[], name: string) => chips.find((c) => c.name === name)!.chips;
const show = (chips: ChipRow[], name: string): string[] =>
  rowNamed(chips, name).map((c) => `${c.label} ${c.count}${c.pressed ? " 選中" : ""}${c.disabled ? " 不能按" : ""}`);

describe("篩與數數量", () => {
  it("超過 8 列才畫：門檻是 8", () => {
    expect(FILTER_OVER).toBe(8);
  });

  it("每一排第一顆是「全部」，value 是 null，沒選時選中它", () => {
    const { chips } = run();
    expect(chips.map((c) => c.name)).toEqual(["哪一站", "種類"]);
    for (const c of chips) expect(c.chips[0]).toMatchObject({ value: null, label: "全部", pressed: true });
    expect(rowNamed(chips, "哪一站").map((c) => c.value)).toEqual([null, "實作", "驗證"]);
  });

  it("選項照固定順序，不照資料出現的順序", () => {
    expect(rowNamed(run().chips, "哪一站").map((c) => c.label)).toEqual(["全部", "實作", "驗證"]);
    expect(rowNamed(run().chips, "種類").map((c) => c.label)).toEqual(["全部", "失敗", "太久"]);
  });

  it("不同排要同時符合", () => {
    expect(ids(state({ 哪一站: "驗證" }))).toEqual([1, 2]);
    expect(ids(state({ 哪一站: "驗證", 種類: "失敗" }))).toEqual([1]);
  });

  it("一顆的數量照其他排篩完再數，不照自己這一排", () => {
    const { chips } = run(state({ 哪一站: "實作" }));
    expect(show(chips, "哪一站")).toEqual(["全部 5", "實作 2 選中", "驗證 2"]);
    expect(show(chips, "種類")).toEqual(["全部 2 選中", "失敗 2", "太久 0 不能按"]);
  });

  it("一顆的數量也照搜尋篩完再數", () => {
    const { chips, rows: out } = run(state({}, "seed"));
    expect(out.map((r) => r.id)).toEqual([1, 3]);
    expect(show(chips, "哪一站")).toEqual(["全部 2 選中", "實作 1", "驗證 1"]);
    expect(show(chips, "種類")).toEqual(["全部 2 選中", "失敗 2", "太久 0 不能按"]);
  });

  it("「全部」以外的一顆選中而數量 0，仍然按得到", () => {
    const { chips } = run(state({ 哪一站: "實作", 種類: "太久" }));
    expect(rowNamed(chips, "種類").find((c) => c.value === "太久")).toMatchObject({ count: 0, pressed: true, disabled: false });
    expect(rowNamed(chips, "哪一站").find((c) => c.value === "實作")).toMatchObject({ count: 0, pressed: true, disabled: false });
  });

  it("「全部」數量 0 就不能按，選中它也一樣（原稿 empty.png）", () => {
    const { chips } = run(state({}, "找不到的字"));
    for (const c of chips) expect(c.chips[0]).toMatchObject({ count: 0, pressed: true, disabled: true });
  });

  it("整張表本來就沒有的選項不畫；篩完才變 0 的照畫", () => {
    expect(rowNamed(run().chips, "種類").map((c) => c.label)).not.toContain("太花 token");
    expect(rowNamed(run(state({ 哪一站: "實作" })).chips, "種類").map((c) => c.label)).toContain("太久");
  });

  it("選中的值已經不在整張表裡，當成「全部」", () => {
    const out = run(state({ 種類: "太花 token" }));
    expect(out.rows).toHaveLength(rows.length);
    expect(out.active).toBe(false);
    expect(rowNamed(out.chips, "種類")[0]!.pressed).toBe(true);
  });

  it("沒寫那一排值的列，只在「全部」裡", () => {
    expect(ids(state())).toContain(5);
    expect(run().chips[0]!.chips[0]!.count).toBe(5);
    for (const picked of ["實作", "驗證"]) expect(ids(state({ 哪一站: picked }))).not.toContain(5);
    for (const picked of ["失敗", "太久"]) expect(ids(state({ 種類: picked }))).not.toContain(5);
  });

  it("一列有好幾個值，每一個都找得到它", () => {
    const many: FilterGroup<Row>[] = [{ name: "哪一站", options: ["實作", "驗證"], valuesOf: () => ["實作", "驗證"] }];
    for (const picked of ["實作", "驗證"]) expect(filterRows(rows, many, state({ 哪一站: picked })).rows).toHaveLength(5);
  });

  it("搜尋：打的字去頭尾空白，兩邊轉小寫比", () => {
    expect(ids(state({}, "  SEED  "))).toEqual([1, 3]);
    expect(matches("Seed 讀不到", " sEED ")).toBe(true);
    expect(matches("Seed 讀不到", "沒有")).toBe(false);
    expect(matches("Seed 讀不到", "   ")).toBe(true);
  });

  it("active 是有任何一排選了值，或搜尋字不是空的", () => {
    expect(run().active).toBe(false);
    expect(run(state({}, "   ")).active).toBe(false);
    expect(run(state({}, "seed")).active).toBe(true);
    expect(run(state({ 哪一站: "驗證" })).active).toBe(true);
  });

  it("「驗證」加「失敗」剩 7", () => {
    // 18 列：驗證的失敗 7 個，另外混著別的站與別的種類。
    const list = [
      ...Array.from({ length: 7 }, (_, i) => row(i, "驗證", "失敗")),
      row(7, "驗證", "太花 token"),
      ...Array.from({ length: 6 }, (_, i) => row(8 + i, "實作", "失敗")),
      ...Array.from({ length: 4 }, (_, i) => row(14 + i, "規格", "太久")),
    ];
    const out = run(state({ 哪一站: "驗證", 種類: "失敗" }), list);
    expect(list).toHaveLength(18);
    expect(out.rows).toHaveLength(7);
    expect(show(out.chips, "哪一站")).toContain("驗證 7 選中");
    expect(show(out.chips, "種類")).toContain("失敗 7 選中");
  });
});

describe("站名歸類", () => {
  const seven = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"];

  it("選項的順序", () => {
    expect([...STATION_OPTIONS]).toEqual([...seven, "派工", "其他"]);
  });

  it("七個站名或「派工」歸它自己", () => {
    for (const name of [...seven, "派工"]) expect(stationsOf(name)).toEqual([name]);
  });

  it("「驗證站」與「驗證」是同一站", () => {
    expect(stationsOf("驗證站")).toEqual(["驗證"]);
    expect(stationsOf("驗證站、驗證")).toEqual(["驗證"]);
  });

  it("「七站」是分辨到監控七個", () => {
    expect(stationsOf("七站")).toEqual(seven);
  });

  it("「全部」是七站加派工", () => {
    expect(stationsOf("全部")).toEqual([...seven, "派工"]);
  });

  it("其他非空的字歸「其他」，只算一次", () => {
    expect(stationsOf("對話")).toEqual(["其他"]);
    expect(stationsOf("CI、外迴圈、沒有")).toEqual(["其他"]);
  });

  it("空字串或 null 沒有站", () => {
    expect(stationsOf("")).toEqual([]);
    expect(stationsOf("  ")).toEqual([]);
    expect(stationsOf(null)).toEqual([]);
  });

  it("用「、」「,」「，」切開，去頭尾空白，結果不重複", () => {
    expect(stationsOf(" 規格站 、實作,驗證，派工、規格")).toEqual(["規格", "實作", "驗證", "派工"]);
    expect(stationsOf("CI、實作站、派工、外迴圈")).toEqual(["其他", "實作", "派工"]);
  });
});
