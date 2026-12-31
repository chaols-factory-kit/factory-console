import { dayAt, type Interval } from "./time.ts";

// 清單按週分頁。規則見 specs/lists-unified/design.md 6.2。週一開始，本機時間。

export interface Pager {
  // 這一週週一 0:00
  week: number;
  // 換頁上寫的起訖
  from: number;
  to: number;
  count: number;
  // 沒有是 null：那一顆不能按
  newer: number | null;
  older: number | null;
}

const WEEK = 7 * 86_400_000;

const weekOf = (ms: number): number => dayAt(ms, -((new Date(ms).getDay() + 6) % 7));

// 超過 7 天的時段才分週。讀取中要不要留換頁的位置也看它。
export const isLong = (interval: Interval): boolean => interval.to - interval.from > WEEK;

// rows 已經照時段篩過、由新到舊。week 是記住的那一週週一，null 是最新一週。
export function weekPages<T>(rows: T[], at: (row: T) => number, interval: Interval, week: number | null): { rows: T[]; pager: Pager | null } {
  if (!isLong(interval)) return { rows, pager: null };
  // 有資料的週，由新到舊。整週沒有的不在裡面。
  const weeks = [...new Set(rows.map((r) => weekOf(at(r))))].sort((a, b) => b - a);
  if (weeks.length < 2) return { rows, pager: null };

  // 記住的週不在清單裡：比它舊的最近一週，沒有就最舊的。
  const found = week === null ? 0 : weeks.findIndex((w) => w <= week);
  const i = found === -1 ? weeks.length - 1 : found;
  const start = weeks[i]!;
  const shown = rows.filter((r) => weekOf(at(r)) === start);
  // 時段的右端不含。資料比「現在」晚的，起訖跟到那一筆。
  const last = shown.reduce((max, r) => Math.max(max, at(r)), interval.to - 1);
  return {
    rows: shown,
    pager: {
      week: start,
      from: Math.max(start, interval.from),
      to: Math.min(last, dayAt(start, 7) - 1),
      count: shown.length,
      newer: weeks[i - 1] ?? null,
      older: weeks[i + 1] ?? null,
    },
  };
}
