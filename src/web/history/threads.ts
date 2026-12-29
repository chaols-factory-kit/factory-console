import type { Task } from "../../shared/model.ts";
import { listable } from "../../shared/outer-loop.ts";
import type { SeverityView } from "../../shared/severity.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";

// 已完成頁的脈絡推導。純函式：不讀狀態、不呼叫網路。
// 內文是資料：只取第一行比對出的一個數字，其餘不進結果。

export type SourceTask = Pick<Task, "number" | "title" | "body" | "state" | "kind_labels" | "closed_at" | "severity"> & {
  line?: Pick<Task["line"], "stations" | "edges" | "summary">;
  pulls?: Pick<Task["pulls"][number], "number">[];
} & Pick<Partial<Task>, "outer" | "place">;

export interface HistoryTask {
  number: number;
  title: string;
  kind_labels: string[];
  severity: SeverityView;
  closed_at: string | null;
  // 走過幾站。沒有路線資料是 null，不是 0。
  stations: number | null;
  // 表外的邊的次數合計（回頭）。沒有路線資料是 null。
  back: number | null;
  // 沒有 PR 資料是 null。
  prs: number[] | null;
  // 只有 filterThreads 的結果會填：這一張自己命中。沒填就是沒有搜尋。
  matched?: boolean;
}

// 一張主單。
export interface HistoryEntry {
  task: HistoryTask;
  children: HistoryTask[];
  derived_from: number | null;
  // 來源在這一頁
  derived_here: boolean;
  // 衍生的第幾層，起點是 0
  depth: number;
  // 衍生環在這裡斷開
  cut: boolean;
  // 起點的子單：它還開著的主單編號
  open_parent: number | null;
}

export interface Thread {
  id: number;
  entries: HistoryEntry[];
  masters: number;
  children_count: number;
  first: string | null;
  last: string | null;
}

export type HistoryView =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "threads"; threads: Thread[] }
  | { kind: "flat"; reason: "unreadable" | "no-credential"; tasks: HistoryTask[] };

const SOURCE_LINE = /^衍生自 #([1-9][0-9]{0,8})[ \t]*$/;

// 只讀第一行，去 BOM 與行尾的 \r。比不上就是沒有來源。
function sourceOf(body: string): number | null {
  const first = (body.split("\n")[0] ?? "").replace(/^﻿/, "").replace(/\r+$/, "");
  const m = SOURCE_LINE.exec(first);
  return m ? Number(m[1]) : null;
}

// 精簡版（stations 與 edges 是空的）有 summary 就讀它；其餘照舊從 stations／edges 算。
function fromSummary(line: NonNullable<SourceTask["line"]>): { visited: number; back: number } | undefined {
  return line.stations.length === 0 && line.edges.length === 0 ? line.summary : undefined;
}

function toHistoryTask(t: SourceTask): HistoryTask {
  return {
    number: t.number,
    title: t.title,
    kind_labels: [...t.kind_labels],
    severity: t.severity,
    closed_at: t.closed_at ?? null,
    stations: t.line === undefined ? null : (fromSummary(t.line)?.visited ?? t.line.stations.filter((s) => s.visited).length),
    back:
      t.line === undefined
        ? null
        : (fromSummary(t.line)?.back ?? t.line.edges.filter((e) => !e.required).reduce((n, e) => n + e.count, 0)),
    prs: t.pulls === undefined ? null : t.pulls.map((p) => p.number),
  };
}

// 沒有日期或讀不懂的日期當最舊。
function timeOf(closedAt: string | null): number {
  if (closedAt === null) return Number.NEGATIVE_INFINITY;
  const n = Date.parse(closedAt);
  return Number.isNaN(n) ? Number.NEGATIVE_INFINITY : n;
}

// 由新到舊，同時間編號大到小。
const newestFirst = (a: HistoryTask, b: HistoryTask) => timeOf(b.closed_at) - timeOf(a.closed_at) || b.number - a.number;

export function buildThreads(tasks: SourceTask[], relations: RelationsState): HistoryView {
  if (relations.phase === "loading") return { kind: "loading" };

  // 做完的外迴圈任務不進完成清單。
  const closed = tasks.filter((t) => t.state === "closed" && listable(t));
  const byNumber = new Map(tasks.map((t) => [t.number, t]));

  // 步驟 1：讀不到就不排脈絡。開著的任務讀不到不影響。
  let reason: "unreadable" | "no-credential" | null = null;
  if (relations.phase === "failed") reason = "unreadable";
  else if (relations.status === "no-credential") reason = "no-credential";
  else if (closed.some((t) => relationOf(relations, t.number).status !== "ok")) reason = "unreadable";
  if (reason !== null) {
    return { kind: "flat", reason, tasks: closed.map(toHistoryTask).sort(newestFirst) };
  }

  // 步驟 2
  if (closed.length === 0) return { kind: "empty" };

  const closedSet = new Set(closed.map((t) => t.number));
  const parentOf = (n: number): number | null => {
    const r = relationOf(relations, n);
    return r.status === "ok" ? r.parent : null;
  };

  // 步驟 3、5：每一張已關閉的任務找最上層的已關閉主單。成環就自己當主單。
  const masterOf = new Map<number, number>();
  for (const t of closed) {
    const seen = new Set([t.number]);
    let cur = t.number;
    let master = t.number;
    for (;;) {
      const p = parentOf(cur);
      if (p === null || !closedSet.has(p)) {
        master = cur;
        break;
      }
      if (seen.has(p)) {
        master = t.number;
        break;
      }
      seen.add(p);
      cur = p;
    }
    masterOf.set(t.number, master);
  }
  const masters = closed.filter((t) => masterOf.get(t.number) === t.number);

  // 步驟 4：父任務還開著的主單
  const openParentOf = (n: number): number | null => {
    const p = parentOf(n);
    return p !== null && byNumber.get(p)?.state === "open" ? p : null;
  };

  // 步驟 6、7：每張主單的來源。target 是它要接到的主單，null 是起點。
  const source = new Map<number, number | null>();
  const target = new Map<number, number | null>();
  const derivedHere = new Map<number, boolean>();
  for (const m of masters) {
    const s = sourceOf(m.body);
    source.set(m.number, s);
    if (s !== null && closedSet.has(s)) {
      derivedHere.set(m.number, true);
      target.set(m.number, masterOf.get(s) ?? null);
    } else {
      derivedHere.set(m.number, false);
      target.set(m.number, null);
    }
  }

  // 步驟 8：衍生環。從編號小的開始，沿著 target 往上走回自己，就在最後那條邊斷開。
  const cut = new Set<number>();
  for (const m of [...masters].sort((a, b) => a.number - b.number)) {
    const visited = new Set<number>([m.number]);
    let cur = m.number;
    for (;;) {
      const next = target.get(cur) ?? null;
      if (next === null) break;
      if (next === m.number) {
        target.set(cur, null);
        cut.add(cur);
        break;
      }
      if (visited.has(next)) break;
      visited.add(next);
      cur = next;
    }
  }

  // 步驟 11：子單依編號小到大
  const childrenOf = new Map<number, HistoryTask[]>();
  for (const t of [...closed].sort((a, b) => a.number - b.number)) {
    const m = masterOf.get(t.number)!;
    if (m === t.number) continue;
    const list = childrenOf.get(m) ?? [];
    list.push(toHistoryTask(t));
    childrenOf.set(m, list);
  }

  const entryOf = new Map<number, HistoryEntry>();
  for (const m of masters) {
    entryOf.set(m.number, {
      task: toHistoryTask(m),
      children: childrenOf.get(m.number) ?? [],
      derived_from: source.get(m.number) ?? null,
      derived_here: derivedHere.get(m.number) ?? false,
      depth: 0,
      cut: cut.has(m.number),
      open_parent: openParentOf(m.number),
    });
  }

  // 步驟 9：先序走訪。同一個來源的衍生舊到新，同時間編號小到大。
  const derivs = new Map<number, HistoryEntry[]>();
  const roots: HistoryEntry[] = [];
  for (const e of entryOf.values()) {
    const to = target.get(e.task.number) ?? null;
    if (to === null) roots.push(e);
    else derivs.set(to, [...(derivs.get(to) ?? []), e]);
  }
  // 兩個 -Infinity 相減是 NaN，NaN 是假值，||  會接到編號
  const cmp = (a: HistoryEntry, b: HistoryEntry) =>
    timeOf(a.task.closed_at) - timeOf(b.task.closed_at) || a.task.number - b.task.number;

  const walk = (e: HistoryEntry, depth: number, out: HistoryEntry[]) => {
    e.depth = depth;
    out.push(e);
    for (const d of (derivs.get(e.task.number) ?? []).sort(cmp)) walk(d, depth + 1, out);
  };

  const threads: Thread[] = roots.map((root) => {
    const entries: HistoryEntry[] = [];
    walk(root, 0, entries);
    const all = entries.flatMap((e) => [e.task, ...e.children]);
    const dated = all.filter((t) => t.closed_at !== null && !Number.isNaN(Date.parse(t.closed_at)));
    const sorted = [...dated].sort((a, b) => timeOf(a.closed_at) - timeOf(b.closed_at));
    return {
      id: root.task.number,
      entries,
      masters: entries.length,
      children_count: entries.reduce((n, e) => n + e.children.length, 0),
      first: sorted[0]?.closed_at ?? null,
      last: sorted[sorted.length - 1]?.closed_at ?? null,
    };
  });

  // 步驟 10：最晚關閉時間由新到舊，同時間起點編號大到小，沒有日期的排最後
  threads.sort((a, b) => timeOf(b.last) - timeOf(a.last) || b.id - a.id);
  return { kind: "threads", threads };
}
