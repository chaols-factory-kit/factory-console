import type { PullRequest, Task } from "../../shared/model.ts";
import { listable } from "../../shared/outer-loop.ts";
import type { SeverityLevel, SeverityView } from "../../shared/severity.ts";
import { splitBlockTitle } from "../../shared/subtask.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";

// 已完成頁的資料與計算。規則見 specs/done-page/design.md 第 6 節 B1。
// 全部是純函式：不讀時鐘、不讀狀態、不呼叫網路。時間一律是毫秒，分日用瀏覽器的本機時間。

export type SourceTask = Pick<Task, "number" | "title" | "state" | "kind_labels" | "severity" | "closed_at" | "wont_do"> & {
  line?: Pick<Task["line"], "stations" | "edges" | "summary">;
  pulls?: Pick<PullRequest, "number" | "state">[];
} & Pick<Partial<Task>, "outer" | "place">;

export interface DoneTask {
  number: number;
  // 子任務已去掉「<feature> 子任務 K：」
  title: string;
  // 類型標籤。子任務自己沒有就是主任務的。
  kind: string[];
  severity: SeverityView;
  // 開著是 null
  closedAt: number | null;
  wontDo: boolean;
  // 退回次數。主任務含子任務的。
  back: number;
  // 已合併的 PR 編號
  prs: number[];
  // 最上層主任務的編號。主任務是 null。
  root: number | null;
}

export type DoneSource =
  | { status: "loading" }
  | { status: "ok"; tasks: DoneTask[] }
  | { status: "degraded"; tasks: DoneTask[]; reason: "unreadable" | "no-credential"; detail: string | null };

export type Range = "1h" | "3h" | "8h" | "today" | "yesterday" | "7d" | "30d" | "all";
export type Mode = "main" | "sub";
export type Zoom = { from: number; to: number };

export interface Query {
  range: Range;
  zoom: Zoom | null;
  mode: Mode;
  text: string;
  // 類型標籤，null 是全部
  kind: string | null;
  severity: SeverityLevel | null;
  backOnly: boolean;
  wontOnly: boolean;
}

// 左閉右開。live：右端是「現在」，沒有上限。
export interface Interval {
  from: number;
  to: number;
  live: boolean;
}

export interface Bucket {
  from: number;
  to: number;
  // 含不做的
  count: number;
  wontDo: number;
}

export interface DoneView {
  interval: Interval;
  // 不算不做的
  counts: { main: number; sub: number };
  // 選中那一種，由新到舊，含不做的
  rows: DoneTask[];
  buckets: Bucket[];
  // 同條件不限時段的筆數
  allTime: number;
}

// 表外的邊的次數合計。精簡版（stations 與 edges 是空的）讀 summary。
function backOf(line: SourceTask["line"]): number {
  if (line === undefined) return 0;
  const edges = line.edges ?? [];
  const summary = line.stations.length === 0 && edges.length === 0 ? line.summary : undefined;
  return summary?.back ?? edges.filter((e) => !e.required).reduce((n, e) => n + e.count, 0);
}

function toDoneTask(t: SourceTask, root: number | null, byNumber: ReadonlyMap<number, SourceTask>): DoneTask {
  const at = t.state === "closed" ? Date.parse(t.closed_at ?? "") : Number.NaN;
  const kind = t.kind_labels.length === 0 && root !== null ? (byNumber.get(root)?.kind_labels ?? []) : t.kind_labels;
  return {
    number: t.number,
    title: root === null ? t.title : splitBlockTitle(t.title).name,
    kind: [...kind],
    severity: t.severity,
    closedAt: Number.isNaN(at) ? null : at,
    wontDo: t.wont_do === true,
    back: backOf(t.line),
    prs: (t.pulls ?? []).filter((p) => p.state === "merged").map((p) => p.number),
    root,
  };
}

// 沿 parent 往上走到沒有父任務為止。成環就停在自己。
function rootOf(number: number, relations: RelationsState): number | null {
  const seen = new Set([number]);
  let cur = number;
  for (;;) {
    const r = relationOf(relations, cur);
    const parent = r.status === "ok" ? r.parent : null;
    if (parent === null) return cur === number ? null : cur;
    if (seen.has(parent)) return null;
    seen.add(parent);
    cur = parent;
  }
}

export function toDoneTasks(tasks: SourceTask[], relations: RelationsState, settled: boolean): DoneSource {
  const listed = tasks.filter(listable);
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  // 分不出主任務與子任務：每一筆都當主任務。
  const degraded = (reason: "unreadable" | "no-credential", detail: string | null): DoneSource => ({
    status: "degraded",
    reason,
    detail,
    tasks: listed.map((t) => toDoneTask(t, null, byNumber)),
  });

  if (relations.phase === "loaded" && relations.status === "no-credential") return degraded("no-credential", null);
  if (!settled || relations.phase === "loading") return { status: "loading" };
  if (relations.phase === "failed") return degraded("unreadable", relations.reason);

  // 開著的任務讀不到不影響。已關的還在讀（重讀剛帶回來的）先不算。
  const reading = new Set<number>();
  for (const t of listed) {
    if (t.state !== "closed") continue;
    const r = relationOf(relations, t.number);
    if (r.status === "loading") reading.add(t.number);
    else if (r.status !== "ok") return degraded(r.status, r.reason ?? null);
  }

  const done = listed.filter((t) => !reading.has(t.number)).map((t) => toDoneTask(t, rootOf(t.number, relations), byNumber));
  const mains = new Map(done.filter((t) => t.root === null).map((t) => [t.number, t]));
  for (const t of done) {
    const main = t.root === null ? undefined : mains.get(t.root);
    if (main !== undefined) main.back += t.back;
  }
  return { status: "ok", tasks: done };
}

// 這一天往前或往後幾天的 0:00。用年月日組，日光節約時間那天不是 24 小時。
function dayAt(ms: number, offset: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

const HOUR = 3_600_000;

function startOf(range: Range, now: number, earliest: number | null): number {
  switch (range) {
    case "1h":
      return now - HOUR;
    case "3h":
      return now - 3 * HOUR;
    case "8h":
      return now - 8 * HOUR;
    case "today":
      return dayAt(now, 0);
    case "yesterday":
      return dayAt(now, -1);
    case "7d":
      return dayAt(now, -6);
    case "30d":
      return dayAt(now, -29);
    case "all":
      return dayAt(Math.min(earliest ?? now, now), 0);
  }
}

export function intervalOf(range: Range, zoom: Zoom | null, now: number, earliest: number | null): Interval {
  if (zoom !== null) return { ...zoom, live: zoom.to >= now };
  const live = range !== "yesterday";
  return { from: startOf(range, now, earliest), to: live ? now : dayAt(now, 0), live };
}

// 一根長條多長：一天以下用分鐘，以上用天。
type Step = { minutes: number } | { days: number };
const STEPS: Step[] = [
  ...[5, 10, 15, 30, 60, 120, 180, 360, 720].map((minutes) => ({ minutes })),
  { days: 1 },
  { days: 7 },
];

// 這一刻所在那一根的左緣。一天以下對齊本機 0:00，7 天以上從星期一起算。
function alignTo(ms: number, step: Step): number {
  const d = new Date(ms);
  if ("days" in step) return step.days === 1 ? dayAt(ms, 0) : dayAt(ms, -((d.getDay() + 6) % 7));
  const minutes = Math.floor((d.getHours() * 60 + d.getMinutes()) / step.minutes) * step.minutes;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutes).getTime();
}

function nextEdge(edge: number, step: Step): number {
  if ("days" in step) return dayAt(edge, step.days);
  const d = new Date(edge);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, d.getHours() * 60 + d.getMinutes() + step.minutes).getTime();
  // 日光節約時間重複的那一小時，年月日組出來的會往回：照經過的時間往後。
  return next > edge ? next : edge + step.minutes * 60_000;
}

// 根數超過上限回 null。
function cut({ from, to }: Interval, step: Step, max: number): Bucket[] | null {
  const out: Bucket[] = [];
  let edge = alignTo(from, step);
  do {
    const next = nextEdge(edge, step);
    if (next > from) {
      if (out.length === max) return null;
      out.push({ from: Math.max(from, edge), to: Math.min(to, next), count: 0, wontDo: 0 });
    }
    edge = next;
  } while (edge < to);
  return out;
}

// 挑第一個對齊之後根數不超過上限的。7 天一根仍超過就改 14、21、28 天，以此類推。
function emptyBuckets(interval: Interval, max: number): Bucket[] {
  for (let i = 0; ; i++) {
    const out = cut(interval, STEPS[i] ?? { days: 7 * (i - STEPS.length + 2) }, max);
    if (out !== null) return out;
  }
}

// 這一筆自己的標題或編號有沒有命中。沒有搜尋字就是每一筆都命中。
export function textHit(text: string): (t: DoneTask) => boolean {
  const q = text.trim().toLowerCase().replace(/^#/, "");
  return (t) => t.title.toLowerCase().includes(q) || String(t.number).includes(q);
}

function matcher(tasks: DoneTask[], query: Query): (t: DoneTask) => boolean {
  const hit = textHit(query.text);
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  const childHit = new Set(tasks.flatMap((t) => (t.root !== null && hit(t) ? [t.root] : [])));
  // 主任務：自己或任一子任務命中。子任務：自己或它的主任務命中。
  const textOk = (t: DoneTask): boolean => {
    if (hit(t)) return true;
    if (t.root === null) return childHit.has(t.number);
    const main = byNumber.get(t.root);
    return main !== undefined && hit(main);
  };
  return (t) =>
    textOk(t) &&
    (query.kind === null || t.kind.includes(query.kind)) &&
    (query.severity === null || t.severity.level === query.severity) &&
    (!query.backOnly || t.back > 0) &&
    (!query.wontOnly || t.wontDo);
}

type Closed = DoneTask & { closedAt: number };
const isClosed = (t: DoneTask): t is Closed => t.closedAt !== null;

export function buildView(source: DoneSource, query: Query, now: number, maxBars: number): DoneView {
  const tasks = source.status === "loading" ? [] : source.tasks;
  // 分不出主任務與子任務時只有一種。
  const mode = source.status === "degraded" ? "main" : query.mode;
  const closed = tasks.filter(isClosed);
  const earliest = closed.reduce<number | null>((min, t) => (min === null || t.closedAt < min ? t.closedAt : min), null);
  const interval = intervalOf(query.range, query.zoom, now, earliest);
  const matched = closed.filter(matcher(tasks, query));
  const pools = { main: matched.filter((t) => t.root === null), sub: matched.filter((t) => t.root !== null) };
  const inside = (t: Closed): boolean => t.closedAt >= interval.from && (interval.live || t.closedAt < interval.to);
  const count = (pool: Closed[]): number => pool.filter((t) => inside(t) && !t.wontDo).length;
  const rows = pools[mode].filter(inside).sort((a, b) => b.closedAt - a.closedAt || b.number - a.number);
  const buckets = emptyBuckets(interval, maxBars);
  for (const row of rows) {
    // 右端沒有上限時，比「現在」晚的算在最後一根。
    const bucket = buckets.findLast((b) => b.from <= row.closedAt)!;
    bucket.count += 1;
    if (row.wontDo) bucket.wontDo += 1;
  }
  return { interval, counts: { main: count(pools.main), sub: count(pools.sub) }, rows, buckets, allTime: pools[mode].length };
}

export const dateText = (ms: number): string => `${new Date(ms).getMonth() + 1}/${new Date(ms).getDate()}`;
export const clockText = (ms: number): string => `${new Date(ms).getHours()}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

// 起訖的字。整天只寫日期。
export function spanText(from: number, to: number): string {
  const sameDay = dayAt(from, 0) === dayAt(to - 1, 0);
  if (dayAt(from, 0) === from && dayAt(to, 0) === to) return sameDay ? dateText(from) : `${dateText(from)} – ${dateText(to - 1)}`;
  const end = sameDay ? clockText(to) : `${dateText(to)} ${clockText(to)}`;
  return `${dateText(from)} ${clockText(from)} – ${end}`;
}
