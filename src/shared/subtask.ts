// 子任務在畫面上的標題與「of #N」。純函式，不碰 React。
// 規則見 specs/subtask-of-parent/design.md 6.1。

import type { RelationsInput } from "./waiting-on.ts";

export type SubtaskOf = { number: number; title: string | null };

export type SubtaskView =
  | { of: null; shown: string; full: string }
  | { of: SubtaskOf; shown: string; full: string };

// 編號對標題。清單沒換就不重建（SubtaskProvider 用 useMemo 建一次）。
export type TitleIndex = ReadonlyMap<number, string>;

interface Titled {
  number: number;
  title: string;
}

// 規格站開子任務的標題：<feature> 第 <K> 塊：<Boundary 名稱>。冒號全形半形都收。
// 新寫法是「<feature> 子任務 K：」，舊寫法「<feature> 第 K 塊：」照認。
const PREFIX = /^[A-Za-z][\w-]*\s+(?:子任務\s*(\d+)|第\s*(\d+)\s*塊)\s*[：:]\s*/;

// 拆出塊號與名稱。沒有前綴：block 是 null，name 是原標題。去掉前綴之後是空的：name 是原標題。
export function splitBlockTitle(title: string): { block: number | null; name: string } {
  const m = PREFIX.exec(title);
  if (m === null) return { block: null, name: title };
  const rest = title.slice(m[0].length);
  return { block: Number(m[1] ?? m[2]), name: rest.trim() === "" ? title : rest };
}

export function titleIndex(tasks: readonly Titled[]): TitleIndex {
  const m = new Map<number, string>();
  for (const t of tasks) m.set(t.number, t.title);
  return m;
}

// tasks 傳 Map 就查 Map；傳陣列就先建一次（單元測試、一次性使用）。
export function subtaskView(task: Titled, tasks: readonly Titled[] | TitleIndex, relations: RelationsInput): SubtaskView {
  const plain: SubtaskView = { of: null, shown: task.title, full: task.title };
  if (relations.phase !== "loaded" || relations.status !== "ok") return plain;
  const rel = relations.relations[task.number];
  if (rel === undefined || rel.status !== "ok" || rel.parent === null) return plain;
  const index = Array.isArray(tasks) ? titleIndex(tasks as readonly Titled[]) : (tasks as TitleIndex);
  const parentTitle = index.get(rel.parent);
  if (parentTitle === undefined) return plain;
  const of: SubtaskOf = { number: rel.parent, title: parentTitle === "" ? null : parentTitle };
  return { of, shown: splitBlockTitle(task.title).name, full: task.title };
}
