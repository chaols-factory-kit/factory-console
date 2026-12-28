// 分批算法。純函式，不碰 React。規則見 specs/task-split-order/design.md 的 B2。

export interface WaveNode {
  key: string; // 穩定的鍵：任務編號或項目編號
  order: number | null; // K。沒有是 null
  name: string;
  after: string[]; // 同一個主任務裡要等的 key
  external: number[]; // 別的功能的任務編號
}

export type Waves =
  | { kind: "waves"; waves: { n: number; nodes: (WaveNode & { wait: string })[] }[] }
  | { kind: "cycle" };

// 畫不出圖時寫的兩句話。拆單與子任務寫同樣的字。
export const UNREADABLE_NOTE = "讀不到子任務的先後關係";
export const CYCLE_NOTE = "有幾筆互相等，排不出先後順序";

// order 由小到大，null 在最後，再依 key。key 是數字字串，照數字大小比。
function compare(a: WaveNode, b: WaveNode): number {
  if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
  if ((a.order === null) !== (b.order === null)) return a.order === null ? 1 : -1;
  return a.key.localeCompare(b.key, "en", { numeric: true });
}

function waitText(node: WaveNode, byKey: ReadonlyMap<string, WaveNode>): string {
  const inside = node.after.flatMap((k) => byKey.get(k) ?? []).sort(compare);
  const parts = [
    ...inside.map((n) => (n.order === null ? `#${n.key}` : String(n.order))),
    ...[...node.external].sort((a, b) => a - b).map((n) => `#${n}`),
  ];
  return parts.length === 0 ? "" : `等 ${parts.join("、")}`;
}

export function buildWaves(nodes: WaveNode[]): Waves {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const level = new Map<string, number>();
  const walking = new Set<string>();
  // 回 null 表示走回自己：有互相等。
  const levelOf = (node: WaveNode): number | null => {
    const known = level.get(node.key);
    if (known !== undefined) return known;
    if (walking.has(node.key)) return null;
    walking.add(node.key);
    let top = 0;
    for (const key of node.after) {
      const before = byKey.get(key);
      if (before === undefined) continue;
      const l = levelOf(before);
      if (l === null) return null;
      top = Math.max(top, l);
    }
    walking.delete(node.key);
    level.set(node.key, top + 1);
    return top + 1;
  };

  const waves: Extract<Waves, { kind: "waves" }>["waves"] = [];
  for (const node of [...nodes].sort(compare)) {
    const n = levelOf(node);
    if (n === null) return { kind: "cycle" };
    let wave = waves.find((w) => w.n === n);
    if (wave === undefined) {
      wave = { n, nodes: [] };
      waves.push(wave);
    }
    wave.nodes.push({ ...node, wait: waitText(node, byKey) });
  }
  waves.sort((a, b) => a.n - b.n);
  return { kind: "waves", waves };
}
