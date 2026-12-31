// 更新日誌等級圖的分格與統計。規則見 specs/update-log-levels/design.md 6.3。
// 全部是純函式。分格用瀏覽器的本機時間，用年月日組，日光節約時間那天不是 24 小時。
import { SEVERITY_LEVELS, type SeverityLevel } from "../../shared/severity.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { dateText, dayAt, type Interval } from "../lists/time.ts";

export type LevelStep = { minutes: number } | { days: number };

export interface LevelCell {
  from: number; // 這一格的起，被時段起點切過
  to: number; // 這一格的訖，被時段終點切過
  start: number; // 對齊的起，寫時間軸與說明用
  items: Record<SeverityLevel, UpdateLogItem[]>; // 保持輸入順序：由新到舊
}

export interface LevelChartData {
  step: LevelStep;
  cells: LevelCell[];
  totals: Record<SeverityLevel, number>;
  count: number; // 這一批全部的則數
  unrated: number; // 沒有等級的則數
}

const MINUTE_STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720];

// 不到一天：從當天 0:00 起算。回各格對齊的起；超過 max 格回 null。
function minuteStarts(i: Interval, minutes: number, max: number): number[] | null {
  const first = new Date(i.from);
  const out: number[] = [];
  for (let day = 0; ; day += 1) {
    for (let m = 0; m < 1440; m += minutes) {
      const t = new Date(first.getFullYear(), first.getMonth(), first.getDate() + day, 0, m).getTime();
      if (t <= i.from) {
        out[0] = t;
        continue;
      }
      if (t >= i.to) return out;
      if (t > (out[out.length - 1] as number)) out.push(t);
      if (out.length > max) return null;
    }
  }
}

// 一天以上：最後一格停在時段訖之後最近的 0:00，往前每 days 天一格，直到蓋住起。
function dayStarts(i: Interval, days: number, max: number): number[] | null {
  let t = dayAt(i.to, 0) === i.to ? i.to : dayAt(i.to, 1);
  const out: number[] = [];
  do {
    t = dayAt(t, -days);
    out.unshift(t);
    if (out.length > max) return null;
  } while (t > i.from);
  return out;
}

// 從短到長，取第一個放得下的。7 天之後是 7 的整數倍。
function divide(i: Interval, max: number): { step: LevelStep; starts: number[] } {
  for (const minutes of MINUTE_STEPS) {
    const starts = minuteStarts(i, minutes, max);
    if (starts !== null) return { step: { minutes }, starts };
  }
  for (let days = 1; ; days = days < 3 ? days + 1 : days === 3 ? 7 : days + 7) {
    const starts = dayStarts(i, days, max);
    if (starts !== null) return { step: { days }, starts };
  }
}

const perLevel = <T>(make: (level: SeverityLevel) => T): Record<SeverityLevel, T> =>
  Object.fromEntries(SEVERITY_LEVELS.map((l) => [l, make(l)])) as Record<SeverityLevel, T>;

// rows 是換頁之前、已照搜尋、篩選、時段篩過的那一批。
export function buildLevelChart(rows: UpdateLogItem[], interval: Interval, maxCells: number): LevelChartData {
  const { step, starts } = divide(interval, maxCells);
  const cells: LevelCell[] = starts.map((start, n) => ({
    start,
    from: Math.max(start, interval.from),
    to: starts[n + 1] ?? interval.to,
    items: perLevel(() => []),
  }));
  const totals = perLevel(() => 0);
  let unrated = 0;
  for (const item of rows) {
    const level = item.severity;
    // 展示版的舊快照沒有這一欄，跟 null 一樣算。
    if (level === null || level === undefined) {
      unrated += 1;
      continue;
    }
    const shipped = Date.parse(item.shipped_at);
    let n = cells.length - 1;
    while (n > 0 && (cells[n] as LevelCell).from > shipped) n -= 1;
    (cells[n] as LevelCell).items[level].push(item);
    totals[level] += 1;
  }
  return { step, cells, totals, count: rows.length, unrated };
}

export const clockText = (ms: number): string => `${new Date(ms).getHours()}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

// 一格的日期：讀給報讀軟體的字用。
export function cellName(cell: LevelCell, step: LevelStep): string {
  if ("minutes" in step) {
    const d = new Date(cell.start);
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes() + step.minutes).getTime();
    return `${dateText(cell.start)} ${clockText(cell.start)} – ${clockText(end)}`;
  }
  if (step.days === 1) return dateText(cell.start);
  return `${dateText(cell.from)} – ${dateText(Math.max(cell.from, cell.to - 1))}`;
}

// 時間軸每幾格寫一個。
export const axisEvery = (cells: number, mobile: boolean): number => Math.ceil(cells / (mobile ? 4 : 10));
