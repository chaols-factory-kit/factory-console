import type { PathEdge, PathNode } from "../../shared/model.ts";

// design B3「畫面上一定畫的路」。不管走沒走過都畫。
// 「退回」那一列是依狀態串動態出現的，不是固定的一條，所以不在這裡。
export const REQUIRED_EDGES: ReadonlyArray<readonly [PathNode, PathNode]> = [
  // 主線
  ["分辨", "規格"],
  ["規格", "實作"],
  ["實作", "審查"],
  ["審查", "驗證"],
  ["驗證", "上線"],
  ["上線", "監控"],
  // 跳過規格
  ["分辨", "實作"],
  // 停靠
  ["分辨", "fac-needs-info"],
  ["分辨", "fac-needs-decision"],
  ["分辨", "fac-wont-do"],
  // 回頭一
  ["fac-needs-info", "分辨"],
  // 回頭二
  ["審查", "實作"],
  ["驗證", "實作"],
  // 回頭三
  ["監控", "分辨"],
];

// 輸入是走過的節點依序排好。同一個節點連著出現不是一條路。
// 一定畫的路全部在輸出裡（次數可能是 0），表外的轉換另外附上，標 required: false。
export function buildEdges(walk: PathNode[]): PathEdge[] {
  const counts = new Map<string, number>();
  const key = (from: PathNode, to: PathNode) => `${from}\u0000${to}`;
  for (let i = 1; i < walk.length; i++) {
    const from = walk[i - 1] as PathNode;
    const to = walk[i] as PathNode;
    if (from === to) continue;
    counts.set(key(from, to), (counts.get(key(from, to)) ?? 0) + 1);
  }
  const edges: PathEdge[] = REQUIRED_EDGES.map(([from, to]) => ({
    from,
    to,
    count: counts.get(key(from, to)) ?? 0,
    required: true,
  }));
  const required = new Set(REQUIRED_EDGES.map(([f, t]) => key(f, t)));
  for (const [k, count] of counts) {
    if (required.has(k)) continue;
    const [from, to] = k.split("\u0000") as [PathNode, PathNode];
    edges.push({ from, to, count, required: false });
  }
  return edges;
}
