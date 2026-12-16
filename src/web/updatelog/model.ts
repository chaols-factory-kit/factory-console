import type { UpdateLogItem, UpdateLogKind } from "../../shared/update-log.ts";

// 更新日誌頁的純邏輯：分日、篩選、搜尋。手機（第 3 塊）用同一份。

export type KindFilter = "all" | UpdateLogKind;
export interface Query {
  kind: KindFilter;
  q: string;
}

export const KIND_FILTERS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "feature", label: "功能" },
  { key: "bug", label: "修錯" },
  { key: "copy", label: "文案" },
];

export const KIND_LABEL: Record<UpdateLogKind, string> = { feature: "功能", bug: "修錯", copy: "文案" };

// 每天一般的則先顯示幾則。
export const DAY_LIMIT = 8;

export const EMPTY_QUERY: Query = { kind: "all", q: "" };

const pad = (n: number): string => String(n).padStart(2, "0");

// 廠主本機時區的日期，YYYY-MM-DD。時間壞掉回空字串。
export function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

// 「12 月 16 日（三）」。day 是 localDay 的輸出。
export function dayLabel(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "日期不明";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）`;
}

// 搜尋比對標題、說明、編號。大小寫不分。編號可以帶 #。
export function matchesText(item: UpdateLogItem, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (needle === "") return true;
  const bare = needle.startsWith("#") ? needle.slice(1) : needle;
  return (
    item.title.toLowerCase().includes(needle) ||
    item.summary.toLowerCase().includes(needle) ||
    (bare !== "" && String(item.issue).includes(bare))
  );
}

export function matches(item: UpdateLogItem, query: Query): boolean {
  return (query.kind === "all" || item.kind === query.kind) && matchesText(item, query.q);
}

export interface DayGroup {
  day: string;
  regular: UpdateLogItem[];
  minor: UpdateLogItem[];
}

// 篩選與搜尋同時作用在一般的則與小事；沒有符合的那天不出現。輸入已依上線時間由新到舊。
export function buildDays(items: UpdateLogItem[], query: Query): DayGroup[] {
  const days: DayGroup[] = [];
  for (const item of items) {
    if (!matches(item, query)) continue;
    const day = localDay(item.shipped_at);
    let g = days.find((x) => x.day === day);
    if (g === undefined) {
      g = { day, regular: [], minor: [] };
      days.push(g);
    }
    (item.minor ? g.minor : g.regular).push(item);
  }
  return days;
}

// 有字（搜尋或篩選不是全部）時，小事自動展開。
export function isFiltering(query: Query): boolean {
  return query.q.trim() !== "" || query.kind !== "all";
}

// 查詢參數與網址。篩選與搜尋放在 hash 的 ? 後面，內頁返回時帶回去。
export function parseQuery(hash: string): Query {
  const i = hash.indexOf("?");
  if (i < 0) return EMPTY_QUERY;
  const p = new URLSearchParams(hash.slice(i + 1));
  const k = p.get("kind");
  const kind: KindFilter = k === "feature" || k === "bug" || k === "copy" ? k : "all";
  return { kind, q: p.get("q") ?? "" };
}

export function queryString(query: Query): string {
  const p = new URLSearchParams();
  if (query.kind !== "all") p.set("kind", query.kind);
  if (query.q !== "") p.set("q", query.q);
  const s = p.toString();
  return s === "" ? "" : `?${s}`;
}

export const listHref = (query: Query): string => `#/update-log${queryString(query)}`;
export const itemHref = (issue: number, query: Query): string => `#/update-log/${issue}${queryString(query)}`;
