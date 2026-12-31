import { describe, expect, it } from "vitest";
import type { EvidenceRef, UpdateLogItem } from "../../shared/update-log.ts";
import {
  EMPTY_FILTER,
  dayGroups,
  deskHref,
  filterItems,
  isFilterActive,
  parseFilter,
  pickThumbs,
  filterString,
  tagOf,
  tierOf,
} from "./model.ts";

function item(issue: number, shipped_at: string, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return { issue, title: `標題${issue}`, summary: `說明${issue}`, kind: "feature", tier: null, severity: null, shipped_at, spec: null, minor: false, missing: false, evidence: [], ...over };
}
const ev = (name: string, kind: "image" | "video" = "image"): EvidenceRef => ({ pull: 1, path: `abc1234/${name}`, kind, name });
const img = (n: string): EvidenceRef => ev(n, "image");
const vid = (n: string): EvidenceRef => ev(n, "video");

describe("filterItems", () => {
  const items = [
    item(1, "2026-12-16T05:00:00Z", { kind: "feature", evidence: [img("a.png")] }),
    item(2, "2026-12-16T04:00:00Z", { kind: "bug", evidence: [vid("a.webm")] }),
    item(3, "2026-12-16T03:00:00Z", { kind: "copy", evidence: [] }),
    item(4, "2026-12-16T02:00:00Z", { kind: "bug", evidence: [img("b.png"), vid("b.webm")] }),
  ];
  it("沒有條件就全部", () => {
    expect(filterItems(items, EMPTY_FILTER)).toHaveLength(4);
  });
  it("類型多選：任一符合。沒有 tier 的依對應落在改進或修正", () => {
    expect(filterItems(items, { ...EMPTY_FILTER, kinds: ["improved"] }).map((i) => i.issue)).toEqual([1, 3]);
    expect(filterItems(items, { ...EMPTY_FILTER, kinds: ["fixed"] }).map((i) => i.issue)).toEqual([2, 4]);
    expect(filterItems(items, { ...EMPTY_FILTER, kinds: ["improved", "fixed"] })).toHaveLength(4);
    expect(filterItems(items, { ...EMPTY_FILTER, kinds: ["added"] })).toEqual([]);
  });
  it("有 tier 的以 tier 為準，不看 kind", () => {
    const xs = [item(1, "2026-12-16T05:00:00Z", { kind: "bug", tier: "added" }), item(2, "2026-12-16T04:00:00Z", { kind: "feature", tier: "fixed" })];
    expect(filterItems(xs, { ...EMPTY_FILTER, kinds: ["added"] }).map((i) => i.issue)).toEqual([1]);
    expect(filterItems(xs, { ...EMPTY_FILTER, kinds: ["fixed"] }).map((i) => i.issue)).toEqual([2]);
    expect(filterItems(xs, { ...EMPTY_FILTER, kinds: ["improved"] })).toEqual([]);
  });
  it("證據多選：有截圖、有錄影、沒有證據", () => {
    expect(filterItems(items, { ...EMPTY_FILTER, evidence: ["image"] }).map((i) => i.issue)).toEqual([1, 4]);
    expect(filterItems(items, { ...EMPTY_FILTER, evidence: ["video"] }).map((i) => i.issue)).toEqual([2, 4]);
    expect(filterItems(items, { ...EMPTY_FILTER, evidence: ["none"] }).map((i) => i.issue)).toEqual([3]);
    expect(filterItems(items, { ...EMPTY_FILTER, evidence: ["video", "none"] }).map((i) => i.issue)).toEqual([2, 3, 4]);
  });
  it("類型與證據同時：兩邊都要符合", () => {
    expect(filterItems(items, { ...EMPTY_FILTER, kinds: ["fixed"], evidence: ["image"] }).map((i) => i.issue)).toEqual([4]);
  });
  const rated = [
    item(21, "2026-12-16T05:00:00Z", { severity: "major", title: "橫幅甲" }),
    item(22, "2026-12-16T04:00:00Z", { severity: "notice", kind: "bug", title: "橫幅乙" }),
    item(23, "2026-12-16T03:00:00Z", { severity: "normal" }),
    item(24, "2026-12-16T02:00:00Z", { severity: null, title: "橫幅丙" }),
  ];
  it("等級多選：任一符合；沒有等級的不列；沒勾就不篩", () => {
    expect(filterItems(rated, { ...EMPTY_FILTER, levels: ["major", "notice"] }).map((i) => i.issue)).toEqual([21, 22]);
    expect(filterItems(rated, { ...EMPTY_FILTER, levels: ["major", "important", "notice", "normal"] }).map((i) => i.issue)).toEqual([21, 22, 23]);
    expect(filterItems(rated, EMPTY_FILTER)).toHaveLength(4);
  });
  it("等級跟類型、搜尋同時：全部要符合", () => {
    expect(filterItems(rated, { ...EMPTY_FILTER, levels: ["major", "notice"], kinds: ["fixed"] }).map((i) => i.issue)).toEqual([22]);
    expect(filterItems(rated, { ...EMPTY_FILTER, levels: ["major", "normal"], q: "橫幅" }).map((i) => i.issue)).toEqual([21]);
  });
  it("只勾等級也算有條件", () => {
    expect(isFilterActive({ ...EMPTY_FILTER, levels: ["major"] })).toBe(true);
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
  });
  it("搜尋比對標題、說明、任務編號（可帶 #）", () => {
    const xs = [item(10, "2026-12-16T05:00:00Z", { title: "橫幅" }), item(11, "2026-12-16T04:00:00Z", { summary: "含橫幅" }), item(12, "2026-12-16T03:00:00Z")];
    expect(filterItems(xs, { ...EMPTY_FILTER, q: "橫幅" }).map((i) => i.issue)).toEqual([10, 11]);
    expect(filterItems(xs, { ...EMPTY_FILTER, q: "#12" }).map((i) => i.issue)).toEqual([12]);
    expect(filterItems(xs, { ...EMPTY_FILTER, q: "12" }).map((i) => i.issue)).toEqual([12]);
  });
  it("清除：回到空條件就是全部", () => {
    const f = { ...EMPTY_FILTER, kinds: ["fixed" as const], q: "x" };
    expect(filterItems(items, f).length).toBeLessThan(4);
    expect(filterItems(items, EMPTY_FILTER)).toHaveLength(4);
  });
});

describe("dayGroups", () => {
  const a = item(1, "2026-12-16T09:00:00Z");
  const b = item(2, "2026-12-16T08:00:00Z");
  const m1 = item(3, "2026-12-16T07:00:00Z", { minor: true });
  const m2 = item(4, "2026-12-15T07:00:00Z", { minor: true });
  const c = item(5, "2026-12-15T09:00:00Z");

  it("一天分一組，新的在前", () => {
    expect(dayGroups([a, b, m1, c, m2], false, "UTC").map((g) => g.day)).toEqual(["2026-12-16", "2026-12-15"]);
  });
  it("有重點也有小事：小事收在最後一則重點下方", () => {
    const g = dayGroups([a, b, m1], false, "UTC")[0]!;
    expect(g.lead.map((i) => i.issue)).toEqual([1, 2]);
    expect(g.minor.map((i) => i.issue)).toEqual([3]);
    expect(g.fold).toBe(true);
  });
  it("只有小事的一天：直接列，不收合", () => {
    const g = dayGroups([m2], false, "UTC")[0]!;
    expect(g.lead.map((i) => i.issue)).toEqual([4]);
    expect(g.minor).toEqual([]);
    expect(g.fold).toBe(false);
  });
  it("篩選或搜尋時：小事直接列", () => {
    const g = dayGroups([a, m1], true, "UTC")[0]!;
    expect(g.lead.map((i) => i.issue)).toEqual([1, 3]);
    expect(g.minor).toEqual([]);
    expect(g.fold).toBe(false);
  });
});

describe("tierOf 與 tagOf", () => {
  it("tier 優先；沒有 tier 功能與文案是改進、修錯是修正", () => {
    expect(tierOf(item(1, "2026-12-16T05:00:00Z", { kind: "bug", tier: "added" }))).toBe("added");
    expect(tierOf(item(1, "2026-12-16T05:00:00Z", { kind: "feature" }))).toBe("improved");
    expect(tierOf(item(1, "2026-12-16T05:00:00Z", { kind: "copy" }))).toBe("improved");
    expect(tierOf(item(1, "2026-12-16T05:00:00Z", { kind: "bug" }))).toBe("fixed");
  });
  it("標籤：有 tier 用新的；沒有 tier 有規格用舊的；沒有規格用對應過的新標籤", () => {
    const d = "2026-12-16T05:00:00Z";
    expect(tagOf(item(1, d, { tier: "added", spec: "s" }))).toEqual({ cls: "added", label: "新增" });
    expect(tagOf(item(1, d, { kind: "bug", spec: "s" }))).toEqual({ cls: "bug", label: "修錯" });
    expect(tagOf(item(1, d, { kind: "copy", spec: "s" }))).toEqual({ cls: "copy", label: "文案" });
    expect(tagOf(item(1, d, { kind: "feature", spec: "s" }))).toEqual({ cls: "feature", label: "功能" });
    expect(tagOf(item(1, d, { kind: "feature" }))).toEqual({ cls: "improved", label: "改進" });
    expect(tagOf(item(1, d, { kind: "bug" }))).toEqual({ cls: "fixed", label: "修正" });
  });
});

describe("dayGroups 依層排序", () => {
  const d = (h: number): string => `2026-12-16T${String(h).padStart(2, "0")}:00:00Z`;
  const order = (xs: UpdateLogItem[], filtering = false): number[] => dayGroups(xs, filtering, "UTC")[0]!.lead.map((i) => i.issue);

  it("三層齊：新增、改進、修正，同一層保持輸入順序", () => {
    const xs = [
      item(1, d(12), { tier: "fixed" }),
      item(2, d(11), { tier: "improved" }),
      item(3, d(10), { tier: "added" }),
      item(4, d(9), { tier: "fixed" }),
      item(5, d(8), { tier: "added" }),
    ];
    expect(order(xs)).toEqual([3, 5, 2, 1, 4]);
  });
  it("新舊混合：舊的依 kind 對應，穩定排序", () => {
    const xs = [
      item(1, d(12), { kind: "bug" }),
      item(2, d(11), { kind: "feature" }),
      item(3, d(10), { tier: "added" }),
      item(4, d(9), { tier: "fixed" }),
    ];
    expect(order(xs)).toEqual([3, 2, 1, 4]);
  });
  it("整天都沒有 tier：照輸入的順序", () => {
    const xs = [item(1, d(12), { kind: "bug" }), item(2, d(11), { kind: "feature" }), item(3, d(10), { kind: "copy" })];
    expect(order(xs)).toEqual([1, 2, 3]);
  });
  it("沒有規格的任務標籤是新的，但不算有 tier：一天只有它們時順序照舊", () => {
    const xs = [item(1, d(12), { kind: "bug", spec: null }), item(2, d(11), { kind: "feature", spec: null })];
    expect(order(xs)).toEqual([1, 2]);
  });
  it("小事在最後，不參與排序", () => {
    const xs = [item(1, d(12), { tier: "fixed" }), item(2, d(11), { tier: "added", minor: true }), item(3, d(10), { tier: "improved" })];
    const g = dayGroups(xs, false, "UTC")[0]!;
    expect(g.lead.map((i) => i.issue)).toEqual([3, 1]);
    expect(g.minor.map((i) => i.issue)).toEqual([2]);
  });
  it("篩選時全部直接列，小事也在最後", () => {
    const xs = [item(1, d(12), { tier: "fixed" }), item(2, d(11), { tier: "added", minor: true }), item(3, d(10), { tier: "improved" })];
    expect(order(xs, true)).toEqual([3, 1, 2]);
  });
  it("等級不影響順序", () => {
    const xs = [item(1, d(12), { tier: "improved", severity: "normal" }), item(2, d(11), { tier: "improved", severity: "major" })];
    expect(order(xs)).toEqual([1, 2]);
  });
  it("不同天各排各的", () => {
    const xs = [item(1, "2026-12-16T12:00:00Z", { tier: "fixed" }), item(2, "2026-12-16T11:00:00Z", { tier: "added" }), item(3, "2026-12-15T12:00:00Z", { kind: "bug" }), item(4, "2026-12-15T11:00:00Z", { kind: "feature" })];
    const gs = dayGroups(xs, false, "UTC");
    expect(gs.map((g) => g.lead.map((i) => i.issue))).toEqual([[2, 1], [3, 4]]);
  });
});

describe("pickThumbs", () => {
  const six = [img("1"), img("2"), img("3"), img("4"), img("5"), img("6")];
  it("放得下全部就全部，沒有 +N", () => {
    expect(pickThumbs(six.slice(0, 3), 4)).toEqual({ shown: [0, 1, 2], rest: 0, first: -1 });
  });
  it("放不下：留一格給 +N，數字是剩下的張數", () => {
    expect(pickThumbs(six, 4)).toEqual({ shown: [0, 1, 2], rest: 3, first: 3 });
    expect(pickThumbs(six, 3)).toEqual({ shown: [0, 1], rest: 4, first: 2 });
  });
  it("+N 的數字隨格數變", () => {
    expect(pickThumbs(six, 5).rest).toBe(2);
    expect(pickThumbs(six, 2).rest).toBe(5);
  });
  it("有錄影而排在後面：留一格給它", () => {
    const xs = [...six, vid("v")];
    const r = pickThumbs(xs, 4);
    expect(r.shown).toContain(6);
    expect(r.shown).toHaveLength(3);
    expect(r.rest).toBe(4);
    expect(r.first).toBe(2);
  });
  it("沒有證據：沒有格子", () => {
    expect(pickThumbs([], 4)).toEqual({ shown: [], rest: 0, first: -1 });
  });
  it("一格都放不下仍留一張", () => {
    expect(pickThumbs(six, 0).shown).toEqual([0]);
  });
});

describe("篩選網址", () => {
  it("多選與搜尋進網址，讀回來一樣", () => {
    const f = { kinds: ["added" as const, "fixed" as const], levels: ["major" as const, "notice" as const], evidence: ["image" as const, "none" as const], q: "字" };
    const s = filterString(f);
    expect(s).toBe("?kind=added%2Cfixed&sev=major%2Cnotice&ev=image%2Cnone&q=%E5%AD%97");
    expect(parseFilter(`#/update-log${s}`)).toEqual(f);
  });
  it("sev 認不得的值丟掉", () => {
    expect(parseFilter("#/update-log?sev=major,huge,,normal").levels).toEqual(["major", "normal"]);
    expect(parseFilter("#/update-log?sev=huge")).toEqual(EMPTY_FILTER);
  });
  it("沒有條件是空字串；壞的值丟掉", () => {
    expect(filterString(EMPTY_FILTER)).toBe("");
    expect(parseFilter("#/update-log?kind=x,fixed&ev=y")).toEqual({ ...EMPTY_FILTER, kinds: ["fixed"] });
    expect(parseFilter("#/update-log")).toEqual(EMPTY_FILTER);
  });
  it("舊網址的 feature、bug、copy 丟掉，不報錯", () => {
    expect(parseFilter("#/update-log?kind=feature")).toEqual(EMPTY_FILTER);
    expect(parseFilter("#/update-log?kind=bug,copy&q=a")).toEqual({ ...EMPTY_FILTER, q: "a" });
    expect(parseFilter("#/update-log?kind=feature,improved")).toEqual({ ...EMPTY_FILTER, kinds: ["improved"] });
  });
  it("連結帶著目前的條件", () => {
    expect(deskHref(5, { ...EMPTY_FILTER, kinds: ["fixed"] })).toBe("#/update-log/5?kind=fixed");
  });
});
