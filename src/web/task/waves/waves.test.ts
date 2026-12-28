import { describe, expect, it } from "vitest";
import { buildWaves, type WaveNode, type Waves } from "./waves.ts";

const node = (order: number | null, over: Partial<WaveNode> = {}): WaveNode => ({
  key: order === null ? "n" : String(order),
  order,
  name: `第 ${order ?? "?"} 筆`,
  after: [],
  external: [],
  ...over,
});

const shape = (w: Waves): { n: number; keys: string[]; waits: string[] }[] => {
  if (w.kind !== "waves") throw new Error(`不是分批：${w.kind}`);
  return w.waves.map((v) => ({ n: v.n, keys: v.nodes.map((x) => x.key), waits: v.nodes.map((x) => x.wait) }));
};

describe("buildWaves（specs/task-split-order/design.md 的 B2）", () => {
  it("after 是空的排第 1 批，只有 external 也一樣", () => {
    expect(shape(buildWaves([node(1), node(2, { external: [2897] })]))).toEqual([
      { n: 1, keys: ["1", "2"], waits: ["", "等 #2897"] },
    ]);
  });

  it("after 不是空的：那幾筆裡最大的批次加 1", () => {
    const w = buildWaves([node(1), node(2, { after: ["1"] }), node(3, { after: ["1", "2"] })]);
    expect(shape(w).map((v) => [v.n, v.keys])).toEqual([
      [1, ["1"]],
      [2, ["2"]],
      [3, ["3"]],
    ]);
  });

  it("輸入的順序不影響批次", () => {
    const w = buildWaves([node(3, { after: ["2"] }), node(2, { after: ["1"] }), node(1)]);
    expect(shape(w).map((v) => v.keys)).toEqual([["1"], ["2"], ["3"]]);
  });

  it("互相等是 cycle", () => {
    expect(buildWaves([node(1, { after: ["2"] }), node(2, { after: ["1"] })])).toEqual({ kind: "cycle" });
  });

  it("自己等自己是 cycle", () => {
    expect(buildWaves([node(1, { after: ["1"] }), node(2)])).toEqual({ kind: "cycle" });
  });

  it("同一批：order 由小到大，null 在最後，再依 key", () => {
    const w = buildWaves([node(null, { key: "20" }), node(3), node(null, { key: "10" }), node(1)]);
    expect(shape(w)[0]!.keys).toEqual(["1", "3", "10", "20"]);
  });

  it("wait：同一個主任務寫 order，沒有 order 寫 #編號，別的功能寫 #編號", () => {
    const w = buildWaves([
      node(3),
      node(2),
      node(null, { key: "2840" }),
      node(4, { after: ["2840", "3", "2"], external: [2897] }),
    ]);
    expect(shape(w)[1]!.waits).toEqual(["等 2、3、#2840、#2897"]);
  });

  it("六筆分三批（#2806 的形狀）", () => {
    const w = buildWaves([
      node(1),
      node(2),
      node(3),
      node(4, { after: ["1", "2", "3"] }),
      node(5, { after: ["2", "3"] }),
      node(6, { after: ["4", "5"], external: [2897] }),
    ]);
    expect(shape(w)).toEqual([
      { n: 1, keys: ["1", "2", "3"], waits: ["", "", ""] },
      { n: 2, keys: ["4", "5"], waits: ["等 1、2、3", "等 2、3"] },
      { n: 3, keys: ["6"], waits: ["等 4、5、#2897"] },
    ]);
  });

  it("沒有任何一筆：沒有批，不丟例外", () => {
    expect(buildWaves([])).toEqual({ kind: "waves", waves: [] });
  });
});
