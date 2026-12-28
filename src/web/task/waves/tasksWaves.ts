// 拆單那一邊的分批圖資料。純函式，不碰 React。
// 規則見 specs/task-split-order/design.md 的 B4 與 requirements.md 的 3.1。
import type { Task } from "../../../shared/model.ts";
import { splitBlockTitle } from "../../../shared/subtask.ts";
import { ITEM, type TaskRow } from "../../docs/parseTasks.ts";
import { relationOf, type RelationsState } from "../../relations/useRelations.ts";
import { buildWaves, CYCLE_NOTE, UNREADABLE_NOTE, type WaveNode, type Waves } from "./waves.ts";

export type TasksGraph =
  | { kind: "waves"; waves: Extract<Waves, { kind: "waves" }>["waves"] }
  | { kind: "none" } // 不畫，也不寫字
  | { kind: "note"; text: string }; // 不畫，寫一句

const NONE: TasksGraph = { kind: "none" };
const UNREADABLE: TasksGraph = { kind: "note", text: UNREADABLE_NOTE };

function toGraph(nodes: WaveNode[]): TasksGraph {
  const built = buildWaves(nodes);
  return built.kind === "cycle" ? { kind: "note", text: CYCLE_NOTE } : built;
}

export function tasksGraph({
  rows,
  source,
  phase,
  issue,
  tasks,
  relations,
}: {
  rows: TaskRow[];
  // tasks.md 原文。parseTasks 不收沒縮排的行，_Depends: 從這裡讀。
  source: string;
  phase: string | null;
  issue: number | null;
  tasks: readonly Task[];
  relations: RelationsState;
}): TasksGraph {
  if (rows.length < 2) return NONE;
  // 到了實作，子任務應該開了：讀不到不能退回去讀 _Depends:。
  const opened = phase === "implementing" || phase === "done";
  let children: readonly number[] = [];
  if (issue !== null) {
    const parent = relationOf(relations, issue);
    if (parent.status === "loading") return NONE;
    if (parent.status === "ok") children = parent.children;
    else if (opened) return UNREADABLE;
  }

  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  const byItem = new Map<number, number>(); // 項目編號 → 子任務編號
  for (const n of children) {
    const task = byNumber.get(n);
    const block = task === undefined ? null : splitBlockTitle(task.title).block;
    if (block !== null && !byItem.has(block)) byItem.set(block, n);
  }
  if (rows.every((r) => byItem.has(Number(r.id)))) return fromRelations(rows, byItem, children, relations);
  if (opened && children.some((n) => !byNumber.has(n))) return UNREADABLE;
  return fromDepends(rows, source);
}

// 子任務開齊了：等誰照 blocked-by。編號與名稱照 tasks.md。
function fromRelations(
  rows: TaskRow[],
  byItem: ReadonlyMap<number, number>,
  children: readonly number[],
  relations: RelationsState,
): TasksGraph {
  const views = children.map((n) => relationOf(relations, n));
  if (views.some((v) => v.status === "loading")) return NONE;
  if (views.some((v) => v.status !== "ok")) return UNREADABLE;

  const itemOf = new Map(rows.map((r) => [byItem.get(Number(r.id))!, r.id]));
  return toGraph(
    rows.map((row) => {
      const relation = relationOf(relations, byItem.get(Number(row.id))!);
      const waits = relation.status === "loading" ? [] : [...new Set([...relation.blocked_by, ...relation.blocked_by_unlisted])];
      return {
        key: row.id,
        order: Number(row.id),
        name: row.title,
        after: waits.flatMap((n) => itemOf.get(n) ?? []),
        external: waits.filter((n) => !itemOf.has(n)),
      };
    }),
  );
}

const DEPENDS = /^\s*(?:- )?_Depends:/;
const DEPENDS_VALUE = /^\s*(?:- )?_Depends:(.*)_\s*$/;
const TOKEN = /^(?:#\d+|\d+(?:\.\d+)*)$/;

// 一行 _Depends: 寫的那幾個。none 是空的；格式認不得回 null。
function readDepends(line: string): string[] | null {
  const value = DEPENDS_VALUE.exec(line)?.[1]?.trim();
  if (value === undefined) return null;
  if (value === "none") return [];
  const tokens = value.split(",").map((t) => t.trim());
  return tokens.every((t) => TOKEN.test(t)) ? tokens : null;
}

// 每一個頂層項目的範圍（到下一個頂層項目或下一個標題，子項目算在內）寫了哪些。
// 有任何一行認不得回 null：照認得的那幾行畫，會少畫一條先後。
function dependsByItem(source: string): Map<string, string[]> | null {
  const found = new Map<string, string[]>();
  let item: string | null = null;
  let fence = false;
  for (const line of source.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line)) {
      item = null;
      continue;
    }
    const id = ITEM.exec(line)?.[2]?.replace(/\.$/, "");
    if (id !== undefined) {
      if (!id.includes(".")) item = id;
      continue;
    }
    if (item === null || !DEPENDS.test(line)) continue;
    const tokens = readDepends(line);
    if (tokens === null) return null;
    found.set(item, [...(found.get(item) ?? []), ...tokens]);
  }
  return found;
}

// 子任務還沒開齊：等誰照 _Depends:。少寫一項、寫錯、指到沒有的項目，都不畫。
function fromDepends(rows: TaskRow[], source: string): TasksGraph {
  const depends = dependsByItem(source);
  if (depends === null) return NONE;
  const ids = new Set(rows.map((r) => r.id));
  const nodes: WaveNode[] = [];
  for (const row of rows) {
    const tokens = depends.get(row.id);
    if (tokens === undefined) return NONE;
    const unique = [...new Set(tokens)];
    const after = unique.filter((t) => !t.startsWith("#"));
    if (after.some((t) => !ids.has(t))) return NONE;
    const external = unique.filter((t) => t.startsWith("#")).map((t) => Number(t.slice(1)));
    nodes.push({ key: row.id, order: Number(row.id), name: row.title, after, external });
  }
  return toGraph(nodes);
}
