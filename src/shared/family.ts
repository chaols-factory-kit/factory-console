import type { Relations, Task } from "./model.ts";

export type FamilyMark = "parent" | "child" | "sibling";

// 點一張卡，它的家族：父、子、兄。「父」「子」「兄」是相對於點的那一張。
// 只讀 Relations 的 status、parent、children，不讀 Task.body。
// 結果可能含不在圖上的編號；點的那一筆自己不在結果裡。
// 點的那筆關係不是 ok、或沒有主任務也沒有子任務，回 null。
export function familyOf(
  picked: number,
  tasks: readonly Task[],
  relationOf: (n: number) => Relations | undefined,
): Map<number, FamilyMark> | null {
  const mine = relationOf(picked);
  if (mine === undefined || mine.status !== "ok") return null;
  if (mine.parent === null && mine.children.length === 0) return null;

  const out = new Map<number, FamilyMark>();
  // 順序就是優先序：先放的先贏。
  const put = (n: number, mark: FamilyMark): void => {
    if (n !== picked && !out.has(n)) out.set(n, mark);
  };

  if (mine.parent !== null) put(mine.parent, "parent");

  for (const c of mine.children) put(c, "child");
  for (const t of tasks) if (relationOf(t.number)?.parent === picked) put(t.number, "child");

  if (mine.parent !== null) {
    // 兄弟不靠主任務自己的關係：主任務已關閉、關係沒讀到時，清單裡的 parent 照樣推得出。
    for (const t of tasks) if (relationOf(t.number)?.parent === mine.parent) put(t.number, "sibling");
    const up = relationOf(mine.parent);
    if (up !== undefined && up.status === "ok") for (const c of up.children) put(c, "sibling");
  }
  return out;
}
