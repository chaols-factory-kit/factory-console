import { describe, expect, it } from "vitest";
import { familyOf } from "./family.ts";
import type { Relations, Task } from "./model.ts";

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

// 算法只用編號。任務其他欄位不在這裡出現，也就沒有讀 body 的路。
const tasks = (...numbers: number[]): Task[] => numbers.map((number) => ({ number }) as Task);
const lookup =
  (relations: Record<number, Relations>) =>
  (n: number): Relations | undefined =>
    relations[n];
const entries = (m: Map<number, string> | null): [number, string][] | null =>
  m === null ? null : [...m.entries()].sort((a, b) => a[0] - b[0]);

describe("familyOf", () => {
  it("點主任務：其他都是子", () => {
    const r = { 1: rel({ children: [2, 3] }), 2: rel({ parent: 1 }), 3: rel({ parent: 1 }) };
    expect(entries(familyOf(1, tasks(1, 2, 3), lookup(r)))).toEqual([
      [2, "child"],
      [3, "child"],
    ]);
  });

  it("點子任務：主任務是父，同主任務的其他子任務是兄", () => {
    const r = { 1: rel({ children: [2, 3, 4] }), 2: rel({ parent: 1 }), 3: rel({ parent: 1 }), 4: rel({ parent: 1 }) };
    expect(entries(familyOf(2, tasks(1, 2, 3, 4), lookup(r)))).toEqual([
      [1, "parent"],
      [3, "sibling"],
      [4, "sibling"],
    ]);
  });

  it("子任務自己有子任務：它的子任務是子，不追孫", () => {
    const r = {
      1: rel({ children: [2] }),
      2: rel({ parent: 1, children: [3] }),
      3: rel({ parent: 2, children: [4] }),
      4: rel({ parent: 3 }),
    };
    expect(entries(familyOf(2, tasks(1, 2, 3, 4), lookup(r)))).toEqual([
      [1, "parent"],
      [3, "child"],
    ]);
  });

  it("主任務不在任務清單裡，兄弟仍從清單的 parent 推得出", () => {
    // 主任務 1 已關閉，清單沒有它，關係也沒讀到。
    const r = { 2: rel({ parent: 1 }), 3: rel({ parent: 1 }), 4: rel({ parent: 1 }) };
    expect(entries(familyOf(2, tasks(2, 3, 4), lookup(r)))).toEqual([
      [1, "parent"],
      [3, "sibling"],
      [4, "sibling"],
    ]);
  });

  it("點的那筆 Relations 不是 ok：回 null", () => {
    for (const status of ["unreadable", "no-credential"] as const) {
      const r = { 2: rel({ status, parent: 1, children: [3] }) };
      expect(familyOf(2, tasks(1, 2, 3), lookup(r))).toBeNull();
    }
  });

  it("點的那筆沒有 Relations：回 null", () => {
    expect(familyOf(2, tasks(2), lookup({}))).toBeNull();
  });

  it("沒有主任務也沒有子任務：回 null", () => {
    const r = { 5: rel(), 6: rel({ parent: 5 }) };
    expect(familyOf(7, tasks(5, 6, 7), lookup({ ...r, 7: rel() }))).toBeNull();
  });

  it("一個編號兩種身分：取父、子、兄的第一個", () => {
    // 3 既是 2 的子，也是同主任務下的兄 → 子。
    const r = { 1: rel({ children: [2, 3] }), 2: rel({ parent: 1, children: [3] }), 3: rel({ parent: 1 }) };
    expect(familyOf(2, tasks(1, 2, 3), lookup(r))?.get(3)).toBe("child");
    // 1 既是 2 的父，也在清單裡 parent 指向 2 → 父。
    const r2 = { 2: rel({ parent: 1, children: [1] }), 1: rel({ parent: 2 }) };
    expect(familyOf(2, tasks(1, 2), lookup(r2))?.get(1)).toBe("parent");
  });

  it("結果不含點的那一筆自己", () => {
    // 父任務的 children 裡有自己。
    const r = { 1: rel({ children: [2, 3] }), 2: rel({ parent: 1 }), 3: rel({ parent: 1 }) };
    const fam = familyOf(2, tasks(1, 2, 3), lookup(r));
    expect(fam?.has(2)).toBe(false);
    expect(familyOf(1, tasks(1, 2, 3), lookup(r))?.has(1)).toBe(false);
  });

  it("兄也含主任務 children 裡有、清單裡沒有的編號", () => {
    const r = { 1: rel({ children: [2, 9] }), 2: rel({ parent: 1 }) };
    expect(entries(familyOf(2, tasks(1, 2), lookup(r)))).toEqual([
      [1, "parent"],
      [9, "sibling"],
    ]);
  });
});
