// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildItems, type Entry, evidenceRefOf, orderEntries } from "./order.ts";

const img = (name: string) => ({ kind: "image" as const, ref: { pull: 7, path: name, kind: "image" as const, name } });
const entry = (id: string, el: HTMLElement, media: Entry["media"]): Entry => ({ id, el, media });

afterEach(() => {
  document.body.innerHTML = "";
});

describe("evidenceRefOf", () => {
  it("拆回 pull 與 path，名字是最後一段", () => {
    expect(evidenceRefOf("/api/pulls/7/evidence/a/b%20c.png", "image")).toEqual({ pull: 7, path: "a/b c.png", kind: "image", name: "b c.png" });
  });
  it("查詢字串不算檔名", () => {
    expect(evidenceRefOf("/api/pulls/7/evidence/x.png?v=1", "image")?.path).toBe("x.png");
  });
  it("不是證據位址回 null", () => {
    expect(evidenceRefOf("https://x/y.png", "image")).toBeNull();
  });
});

describe("orderEntries", () => {
  it("照 DOM 順序排，跟登記的先後無關", () => {
    document.body.innerHTML = '<span id="a"></span><span id="b"></span><span id="c"></span>';
    const [a, b, c] = ["a", "b", "c"].map((i) => document.getElementById(i) as HTMLElement) as [HTMLElement, HTMLElement, HTMLElement];
    const out = orderEntries([entry("3", c, img("c")), entry("1", a, img("a")), entry("2", b, img("b"))]);
    expect(out.map((e) => e.id)).toEqual(["1", "2", "3"]);
  });
  it("已經不在頁面上的丟掉", () => {
    document.body.innerHTML = '<span id="a"></span>';
    const gone = document.createElement("span");
    const out = orderEntries([entry("x", gone, img("x")), entry("a", document.getElementById("a") as HTMLElement, img("a"))]);
    expect(out.map((e) => e.id)).toEqual(["a"]);
  });
});

describe("buildItems", () => {
  const el = document.createElement("span");
  it("流程圖換成淺色版、依文章順序編號、start 是被點的那一個", async () => {
    const ordered = [
      entry("1", el, img("a")),
      entry("2", el, { kind: "diagram", source: "A" }),
      entry("3", el, { kind: "diagram", source: "B" }),
    ];
    const r = await buildItems(ordered, "3", async (s) => `blob:${s}`);
    expect(r?.start).toBe(2);
    expect(r?.items.map((i) => i.name)).toEqual(["a", "流程圖 1", "流程圖 2"]);
    expect(r?.urls).toEqual(["blob:A", "blob:B"]);
  });
  it("畫不出淺色版的丟掉，不進項目", async () => {
    const ordered = [entry("1", el, { kind: "diagram", source: "bad" }), entry("2", el, img("a"))];
    const r = await buildItems(ordered, "2", async () => null);
    expect(r?.items).toHaveLength(1);
    expect(r?.start).toBe(0);
  });
  it("被點的那一個自己畫不出來就不開，並收掉其他網址", async () => {
    const revoke = vi.fn();
    URL.revokeObjectURL = revoke;
    const ordered = [entry("1", el, { kind: "diagram", source: "ok" }), entry("2", el, { kind: "diagram", source: "bad" })];
    const r = await buildItems(ordered, "2", async (s) => (s === "ok" ? "blob:ok" : null));
    expect(r).toBeNull();
    expect(revoke).toHaveBeenCalledWith("blob:ok");
  });
});
