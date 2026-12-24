import type { EvidenceRef, UpdateLogItem, UpdateLogKind, UpdateLogTier } from "../../shared/update-log.ts";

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

export const TIERS: UpdateLogTier[] = ["added", "improved", "fixed"];
export const TIER_LABEL: Record<UpdateLogTier, string> = { added: "新增", improved: "改進", fixed: "修正" };

// 這一則落在哪一層。tier 優先；沒有 tier 時功能與文案是改進、修錯是修正。只用在排序、篩選與沒有規格的標籤。
export function tierOf(item: UpdateLogItem): UpdateLogTier {
  if (item.tier !== null) return item.tier;
  return item.kind === "bug" ? "fixed" : "improved";
}

// 左邊的標籤。有 tier 用新的；沒有 tier 而有規格維持舊的；沒有規格用對應過的新標籤。
export function tagOf(item: UpdateLogItem): { cls: string; label: string } {
  if (item.tier === null && item.spec !== null) return { cls: item.kind, label: KIND_LABEL[item.kind] };
  const t = tierOf(item);
  return { cls: t, label: TIER_LABEL[t] };
}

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

// ---- 桌面更新日誌（update-log-redesign 第 4 塊）。手機（第 8 塊）換過去之前還用上面那一組。 ----

export type EvidenceFilter = "image" | "video" | "none";
export interface Filter {
  kinds: UpdateLogTier[];
  evidence: EvidenceFilter[];
  q: string;
}
export const EMPTY_FILTER: Filter = { kinds: [], evidence: [], q: "" };

export const KINDS: UpdateLogTier[] = TIERS;
export const EVIDENCE_FILTERS: { key: EvidenceFilter; label: string }[] = [
  { key: "image", label: "有截圖" },
  { key: "video", label: "有錄影" },
  { key: "none", label: "沒有證據" },
];

export const isFilterActive = (f: Filter): boolean => f.kinds.length > 0 || f.evidence.length > 0 || f.q.trim() !== "";

// 一則落在哪幾個證據類別。沒有證據是 none。
export function evidenceKinds(item: UpdateLogItem): EvidenceFilter[] {
  if (item.evidence.length === 0) return ["none"];
  const out: EvidenceFilter[] = [];
  if (item.evidence.some((e) => e.kind === "image")) out.push("image");
  if (item.evidence.some((e) => e.kind === "video")) out.push("video");
  return out;
}

// 類型、證據各自多選（同一組內任一符合，兩組之間都要符合），再加搜尋。保留輸入的順序。
export function filterItems(items: UpdateLogItem[], f: Filter): UpdateLogItem[] {
  return items.filter(
    (i) =>
      (f.kinds.length === 0 || f.kinds.includes(tierOf(i))) &&
      (f.evidence.length === 0 || evidenceKinds(i).some((e) => f.evidence.includes(e))) &&
      matchesText(i, f.q),
  );
}

// 某個時區的日期，YYYY-MM-DD。tz 不給就是本機。時間壞掉回空字串。
export function dayIn(iso: string, tz?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (tz === undefined) return localDay(iso);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// 這一天所在那一週的週一。day 是 YYYY-MM-DD。
export function weekStart(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "";
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export interface Week {
  // 週一的日期
  start: string;
  items: UpdateLogItem[];
}

// 依時區分週，一週一頁，新的在前。沒有則的週不產生。輸入已依上線時間由新到舊。
export function weeksOf(items: UpdateLogItem[], tz?: string): Week[] {
  const weeks: Week[] = [];
  for (const item of items) {
    const start = weekStart(dayIn(item.shipped_at, tz));
    if (start === "") continue;
    let w = weeks.find((x) => x.start === start);
    if (w === undefined) {
      w = { start, items: [] };
      weeks.push(w);
    }
    w.items.push(item);
  }
  return weeks.sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
}

// 「12/14 – 12/20」。start 是週一。
export function weekLabel(start: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!m) return "日期不明";
  const a = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const b = new Date(a);
  b.setUTCDate(b.getUTCDate() + 6);
  return `${a.getUTCMonth() + 1}/${a.getUTCDate()} – ${b.getUTCMonth() + 1}/${b.getUTCDate()}`;
}

export interface DeskDay {
  day: string;
  // 直接列出來的則
  lead: UpdateLogItem[];
  // 收在最後一則重點下方的小事。fold 為假時是空的
  minor: UpdateLogItem[];
  fold: boolean;
}

// 一天的重點與小事。有重點也有小事：小事收在最後一則重點下方。
// 沒有重點，或正在篩選或搜尋：全部直接列。
export function dayGroups(items: UpdateLogItem[], filtering: boolean, tz?: string): DeskDay[] {
  const days: DeskDay[] = [];
  const all = new Map<string, UpdateLogItem[]>();
  for (const item of items) {
    const day = dayIn(item.shipped_at, tz);
    const list = all.get(day);
    if (list === undefined) all.set(day, [item]);
    else list.push(item);
  }
  for (const [day, list] of all) {
    // 一天裡有任何一則有 tier 才依層排（穩定排序，同一層保持輸入順序）；否則照輸入。小事不參與，在最後。
    const byTier = list.some((i) => i.tier !== null);
    const sorted = (xs: UpdateLogItem[]): UpdateLogItem[] => (byTier ? [...xs].sort((a, b) => TIERS.indexOf(tierOf(a)) - TIERS.indexOf(tierOf(b))) : xs);
    const regular = sorted(list.filter((i) => !i.minor));
    const minor = list.filter((i) => i.minor);
    if (filtering || regular.length === 0 || minor.length === 0) days.push({ day, lead: byTier ? [...regular, ...minor] : list, minor: [], fold: false });
    else days.push({ day, lead: regular, minor, fold: true });
  }
  return days;
}

export interface ThumbPick {
  // 要畫的縮圖，是 evidence 的索引
  shown: number[];
  // +N 的 N
  rest: number;
  // 點 +N 從哪一張開始。沒有 +N 是 -1
  first: number;
}

// slots：放得下幾格。放不下全部時留一格給 +N；有錄影就留一格給它。
export function pickThumbs(evidence: EvidenceRef[], slots: number): ThumbPick {
  const n = evidence.length;
  if (n === 0) return { shown: [], rest: 0, first: -1 };
  if (n <= slots) return { shown: evidence.map((_, i) => i), rest: 0, first: -1 };
  const count = Math.max(1, slots - 1);
  const shown = Array.from({ length: count }, (_, i) => i);
  const v = evidence.findIndex((e) => e.kind === "video");
  if (v >= count) shown[count - 1] = v;
  const rest = n - shown.length;
  const first = evidence.findIndex((_, i) => !shown.includes(i));
  return { shown, rest, first };
}

const split = (s: string | null): string[] => (s === null || s === "" ? [] : s.split(","));

// 篩選與搜尋放在 hash 的 ? 後面。壞的值丟掉。
export function parseFilter(hash: string): Filter {
  const i = hash.indexOf("?");
  if (i < 0) return EMPTY_FILTER;
  const p = new URLSearchParams(hash.slice(i + 1));
  // 只認三層。舊的 feature、bug、copy 與其他值丟掉。
  const kinds = split(p.get("kind")).filter((k): k is UpdateLogTier => (KINDS as string[]).includes(k));
  const evidence = split(p.get("ev")).filter((e): e is EvidenceFilter => e === "image" || e === "video" || e === "none");
  return { kinds, evidence, q: p.get("q") ?? "" };
}

export function filterString(f: Filter): string {
  const p = new URLSearchParams();
  if (f.kinds.length > 0) p.set("kind", f.kinds.join(","));
  if (f.evidence.length > 0) p.set("ev", f.evidence.join(","));
  if (f.q !== "") p.set("q", f.q);
  const s = p.toString();
  return s === "" ? "" : `?${s}`;
}

export const deskListHref = (f: Filter): string => `#/update-log${filterString(f)}`;
export const deskHref = (issue: number, f: Filter): string => `#/update-log/${issue}${filterString(f)}`;

// 手機的規格頁：用規格名稱。
export const mobileSpecHref = (spec: string): string => `#/m/specs/${encodeURIComponent(spec)}`;

export function evidenceSrc(e: EvidenceRef): string {
  return `/api/pulls/${e.pull}/evidence/${e.path.split("/").map(encodeURIComponent).join("/")}`;
}

// 光箱的項目：證據檔案，或文章裡的流程圖（淺色版 SVG 的網址）。
export interface ArticleDiagram {
  kind: "diagram";
  name: string;
  src: string;
}
export type LightboxItem = EvidenceRef | ArticleDiagram;

export function lightboxSrc(e: LightboxItem): string {
  return e.kind === "diagram" ? e.src : evidenceSrc(e);
}

export const listHref =(query: Query): string => `#/update-log${queryString(query)}`;
export const itemHref = (issue: number, query: Query): string => `#/update-log/${issue}${queryString(query)}`;
