import { describe, expect, it } from "vitest";
import { remarkOwnerQuote } from "./remarkOwnerQuote.ts";

interface N {
  type: string;
  value?: string;
  children?: N[];
  data?: { hProperties?: Record<string, unknown> };
}

const t = (value: string): N => ({ type: "text", value });
const p = (...children: N[]): N => ({ type: "paragraph", children });
const bq = (...children: N[]): N => ({ type: "blockquote", children });
const root = (...children: N[]): N => ({ type: "root", children });
const run = (tree: N): N => {
  remarkOwnerQuote()(tree);
  return tree;
};
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const ownerOf = (n: N): unknown => n.data?.hProperties?.["data-owner"];

describe("remarkOwnerQuote", () => {
  it("命中：記號行在最後一個段落的最後一行，原話在前一個段落", () => {
    const tree = run(root(bq(p(t("選項怎麼長這樣?")), p(t("—— 廠主，2026-12-22 對話")))));
    const q = tree.children![0];
    expect(ownerOf(q)).toBe("2026-12-22 對話");
    expect(q.children).toEqual([p(t("選項怎麼長這樣?"))]);
  });

  it("命中：記號行與原話在同一段，只刪最後一行", () => {
    const tree = run(root(bq(p(t("第一行\n—— 廠主，對話")))));
    const q = tree.children![0];
    expect(ownerOf(q)).toBe("對話");
    expect(q.children).toEqual([p(t("第一行"))]);
  });

  it("命中：出處前後有空白，去掉", () => {
    const tree = run(root(bq(p(t("話")), p(t("—— 廠主，   GitHub 留言 12-22 14:05  ")))));
    expect(ownerOf(tree.children![0])).toBe("GitHub 留言 12-22 14:05");
  });

  it("記號行含行內元素時，出處取純文字", () => {
    const tree = run(
      root(bq(p(t("話")), p(t("—— 廠主，"), { type: "strong", children: [t("粗")] }, t("體 "), { type: "link", children: [t("連結")] }))),
    );
    expect(ownerOf(tree.children![0])).toBe("粗體 連結");
  });

  it("不命中：記號在中間", () => {
    const tree = root(bq(p(t("—— 廠主，對話")), p(t("後面還有"))));
    const before = clone(tree);
    expect(run(tree)).toEqual(before);
  });

  it("不命中：記號行不在最後一行", () => {
    const tree = root(bq(p(t("—— 廠主，對話\n後面還有"))));
    const before = clone(tree);
    expect(run(tree)).toEqual(before);
  });

  it("不命中：前面不是「—— 廠主，」或出處是空的", () => {
    for (const line of ["—— 別人，對話", "— 廠主，對話", "—— 廠主，", "—— 廠主，   ", "—— 廠主對話"]) {
      const tree = root(bq(p(t("話")), p(t(line))));
      const before = clone(tree);
      expect(run(tree), line).toEqual(before);
    }
  });

  it("只有記號行：不動", () => {
    const tree = root(bq(p(t("—— 廠主，對話"))));
    const before = clone(tree);
    expect(run(tree)).toEqual(before);
    expect(ownerOf(tree.children![0])).toBeUndefined();
  });

  it("沒有記號的引用與其他內文：樹完全不改", () => {
    const tree = root(p(t("你好")), bq(p(t("別人的引用"))), { type: "list", children: [] });
    const before = clone(tree);
    expect(run(tree)).toEqual(before);
  });

  it("巢狀引用：各自判斷，只看自己的最後一個段落", () => {
    const inner = bq(p(t("內層原話")), p(t("—— 廠主，內層出處")));
    const tree = run(root(bq(p(t("外層原話")), inner)));
    const outer = tree.children![0];
    // 外層最後一個子節點是引用，不是段落，所以外層不命中
    expect(ownerOf(outer)).toBeUndefined();
    expect(ownerOf(outer.children![1])).toBe("內層出處");
    expect(outer.children![1].children).toEqual([p(t("內層原話"))]);
  });

  it("巢狀引用：外層命中，內層沒有記號", () => {
    const tree = run(root(bq(bq(p(t("內層"))), p(t("外層話")), p(t("—— 廠主，外層出處")))));
    const outer = tree.children![0];
    expect(ownerOf(outer)).toBe("外層出處");
    expect(ownerOf(outer.children![0])).toBeUndefined();
  });

  it("保留引用原有的 hProperties", () => {
    const q = bq(p(t("話")), p(t("—— 廠主，對話")));
    q.data = { hProperties: { id: "x" } };
    run(root(q));
    expect(q.data?.hProperties).toEqual({ id: "x", "data-owner": "對話" });
  });
});
