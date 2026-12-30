// 已完成頁與更新日誌共用的時段計算。規則見 specs/lists-unified/design.md 6.1。
// 全部是純函式：不讀時鐘、不讀狀態。時間一律是毫秒，分日用瀏覽器的本機時間。

export type Preset = "1h" | "3h" | "8h" | "24h" | "48h" | "7d" | "30d" | "all";

// to 是 null：到現在
export interface Span {
  from: number;
  to: number | null;
}

export interface TimeSelection {
  preset: Preset;
  custom: Span | null;
  zoom: Span | null;
}

// 左閉右開。live：右端是「現在」，沒有上限。
export interface Interval {
  from: number;
  to: number;
  live: boolean;
}

const HOUR = 3_600_000;

const HOURS: Record<Exclude<Preset, "all">, number> = { "1h": 1, "3h": 3, "8h": 8, "24h": 24, "48h": 48, "7d": 168, "30d": 720 };

// 這一天往前或往後幾天的 0:00。用年月日組，日光節約時間那天不是 24 小時。
export function dayAt(ms: number, offset: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

// 哪一段生效：拖出來的，沒有就自訂的，再沒有就按鈕的。
export function intervalOf(sel: TimeSelection, now: number, earliest: number | null): Interval {
  const span = sel.zoom ?? sel.custom;
  if (span !== null) {
    return span.to === null ? { from: span.from, to: now, live: true } : { from: span.from, to: span.to, live: false };
  }
  const from = sel.preset === "all" ? dayAt(Math.min(earliest ?? now, now), 0) : now - HOURS[sel.preset] * HOUR;
  return { from, to: now, live: true };
}

export function inInterval(at: number, i: Interval): boolean {
  return at >= i.from && (i.live || at < i.to);
}

export const dateText = (ms: number): string => `${new Date(ms).getMonth() + 1}/${new Date(ms).getDate()}`;
const clockText = (ms: number): string => `${new Date(ms).getHours()}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

// 起訖鈕上的兩端。中間的箭頭是圖示，由畫面畫（TimeBar.tsx 的 RangeText）。
export function rangeText(i: Interval): { from: string; to: string } {
  const from = `${dateText(i.from)} ${clockText(i.from)}`;
  if (i.live) return { from, to: "現在" };
  const sameDay = dayAt(i.from, 0) === dayAt(i.to, 0);
  return { from, to: sameDay ? clockText(i.to) : `${dateText(i.to)} ${clockText(i.to)}` };
}

const PHRASES: Record<Preset, string> = {
  "1h": "最近 1 小時",
  "3h": "最近 3 小時",
  "8h": "最近 8 小時",
  "24h": "最近 24 小時",
  "48h": "最近 48 小時",
  "7d": "最近 7 天",
  "30d": "最近 30 天",
  all: "全部時間",
};

export function presetPhrase(p: Preset): string {
  return PHRASES[p];
}

// 「現在」只到分鐘。讀不懂的字串回空字串。
export function toMinute(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
}
